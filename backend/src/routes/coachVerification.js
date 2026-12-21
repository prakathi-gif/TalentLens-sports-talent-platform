// /api/coach/verification - a coach proves they are a real coach.
//   GET  - my verification status
//   POST - send my details + a photo/scan of my coach ID (form fields:
//          organisation, position, idNumber, document)
//          The admin then approves or rejects with:  npm run coaches  (scripts/coaches.js)
//   POST /email          { workEmail }  - email check: send a one-time link to a sports-only
//                                          or government address (domains in config.js)
//   POST /email/confirm  { token }      - the link was clicked: verified at once
// Until approved, the coach sees NO athlete data (middleware/auth.js requireVerifiedCoach).
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const express = require("express");
const multer = require("multer");
const config = require("../config");
const db = require("../data");
const storage = require("../services/storage");
const AppError = require("../utils/AppError");
const { requireAuth, requireRole } = require("../middleware/auth");
const { uploadLimiter } = require("../middleware/rateLimits");
const { looksLikeDocument, emailLevel, hashToken, sendEmailLink } = require("../services/coachVerification");
const { EMAIL_PATTERN } = require("../utils/validation");

const rules = config.coachVerification;
fs.mkdirSync(config.coachIdsDir, { recursive: true });

// ID files get a random name and are saved in a folder that is never served to the web.
const uploadDocument = multer({
  storage: multer.diskStorage({
    destination: config.coachIdsDir,
    filename: (req, file, cb) => cb(null, crypto.randomUUID() + path.extname(file.originalname).toLowerCase()),
  }),
  fileFilter: (req, file, cb) => {
    if (!rules.allowedDocumentExtensions.includes(path.extname(file.originalname).toLowerCase())) {
      return cb(new AppError(400, "invalid_file_type", `The ID must be a photo or PDF (${rules.allowedDocumentExtensions.join(", ")}).`));
    }
    cb(null, true);
  },
  limits: { fileSize: rules.maxDocumentMb * 1024 * 1024, files: 1 },
}).single("document");

const router = express.Router();

// The link in the email. No login needed: the secret code in the link is the proof
// (it may be opened on another device). It works once, and only until it expires.
router.post("/email/confirm", async (req, res) => {
  const token = typeof req.body?.token === "string" ? req.body.token : "";
  const user = token && (await db.getCoachByEmailToken(hashToken(token)));
  if (!user) throw new AppError(400, "invalid_link", "This link is wrong, already used or expired. Please ask for a new one.");
  const workEmail = user.coachVerification.workEmail;
  if (await db.isWorkEmailTaken(workEmail, user.id)) {
    throw new AppError(409, "email_in_use", "This official email is already used by another coach account.");
  }

  // Clicking the link proves they own the official email -> verified at once (no admin step).
  const level = emailLevel(workEmail);
  await db.updateUser(user.id, {
    "coachVerification.status": "verified",
    "coachVerification.method": level === "official" ? "official_email" : "government_email",
    "coachVerification.emailConfirmedAt": new Date(),
    "coachVerification.reviewedAt": new Date(),
    "coachVerification.note": "",
    "coachVerification.emailTokenHash": null,
    "coachVerification.emailTokenExpires": null,
  });
  res.json({ status: "verified", workEmail, level });
});

router.use(requireAuth, requireRole("coach"));

// Only what the coach needs to see (not the file's location on the server).
function statusView(user) {
  const v = user.coachVerification || {};
  return {
    status: v.status || "unsubmitted",
    organisation: v.organisation || null,
    position: v.position || null,
    idNumber: v.idNumber || null,
    documentName: v.documentName || null,
    submittedAt: v.submittedAt || null,
    reviewedAt: v.reviewedAt || null,
    note: v.note || "",
    method: v.method || null,
    // Automatic check: the official email a link was sent to (while the link still works).
    emailLinkSentTo: v.emailTokenExpires && new Date(v.emailTokenExpires) > new Date() ? v.workEmail : null,
    confirmedEmail: v.emailConfirmedAt ? v.workEmail || null : null, // they clicked the link
    officialDomains: config.coachVerification.officialEmailDomains,
    governmentDomains: config.coachVerification.governmentEmailDomains,
  };
}

function text(value, label, min, max, errors) {
  const v = typeof value === "string" ? value.trim() : "";
  if (v.length < min || v.length > max) errors.push(`${label} must be ${min} to ${max} characters.`);
  return v;
}

router.get("/", async (req, res) => {
  res.json(statusView(await db.getUser(req.user.id)));
});

router.post("/", uploadLimiter, uploadDocument, async (req, res) => {
  const removeUpload = () => req.file && fs.rm(req.file.path, { force: true }, () => {});
  try {
    const user = await db.getUser(req.user.id);
    if (user.coachVerification?.status === "verified") {
      throw new AppError(409, "already_verified", "Your coach account is already verified.");
    }

    const errors = [];
    const organisation = text(req.body.organisation, "organisation", 2, 150, errors);
    const position = text(req.body.position, "position", 2, 100, errors);
    const idNumber = text(req.body.idNumber, "idNumber", 3, 50, errors);
    if (!req.file) errors.push("document (a photo or PDF of your coach ID) is required.");
    else if (!looksLikeDocument(req.file.path)) errors.push("document must be a real JPG, PNG, WEBP or PDF file.");
    if (errors.length) throw new AppError(400, "validation_error", "Please check your verification details.", errors);

    // Keep the file (on this computer, or privately in Cloudinary online).
    const documentFile = await storage.saveCoachDocument(req.file.path, req.file.filename);
    // Sending again (e.g. after a rejection) replaces the old ID file.
    const oldFile = user.coachVerification?.documentFile;
    const updated = await db.updateUser(user.id, {
      coachVerification: {
        status: "pending",
        organisation, position, idNumber,
        documentFile,
        documentName: req.file.originalname.slice(0, 200),
        submittedAt: new Date(),
        reviewedAt: null,
        note: "",
        // keep a government email they already confirmed (the admin sees both)
        workEmail: user.coachVerification?.emailConfirmedAt ? user.coachVerification.workEmail : undefined,
        emailConfirmedAt: user.coachVerification?.emailConfirmedAt || undefined,
      },
    });
    if (oldFile) storage.removeCoachDocument(oldFile);
    res.json(statusView(updated));
  } catch (err) {
    removeUpload();
    throw err;
  }
});

// AUTOMATIC check, step 1: send a one-time link to the coach's official email.
router.post("/email", uploadLimiter, async (req, res) => {
  const workEmail = typeof req.body?.workEmail === "string" ? req.body.workEmail.trim().toLowerCase() : "";
  if (!EMAIL_PATTERN.test(workEmail) || workEmail.length > 200) {
    throw new AppError(400, "validation_error", "Please enter a valid email address.");
  }
  if (!emailLevel(workEmail)) {
    const endings = [...rules.officialEmailDomains, ...rules.governmentEmailDomains].map((d) => "@" + d).join(", ");
    throw new AppError(400, "not_official_email",
      `Only official emails (${endings}) can be checked by email. Please send your ID below instead.`);
  }
  const user = await db.getUser(req.user.id);
  if (user.coachVerification?.status === "verified") {
    throw new AppError(409, "already_verified", "Your coach account is already verified.");
  }
  if (await db.isWorkEmailTaken(workEmail, user.id)) {
    throw new AppError(409, "email_in_use", "This official email is already used by another coach account.");
  }

  const updated = await sendEmailLink(user, workEmail);
  res.json(statusView(updated));
});

module.exports = router;
