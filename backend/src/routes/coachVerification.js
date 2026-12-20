// /api/coach/verification - a coach proves they are a real coach.
//   GET  - my verification status
//   POST - send my details + a photo/scan of my coach ID (form fields:
//          organisation, position, idNumber, document)
// The admin then approves or rejects with:  npm run coaches  (scripts/coaches.js)
// Until approved, the coach sees NO athlete data (middleware/auth.js requireVerifiedCoach).
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const express = require("express");
const multer = require("multer");
const config = require("../config");
const db = require("../data");
const AppError = require("../utils/AppError");
const { requireAuth, requireRole } = require("../middleware/auth");
const { uploadLimiter } = require("../middleware/rateLimits");
const { looksLikeDocument } = require("../services/coachVerification");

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

    // Sending again (e.g. after a rejection) replaces the old ID file.
    const oldFile = user.coachVerification?.documentFile;
    const updated = await db.updateUser(user.id, {
      coachVerification: {
        status: "pending",
        organisation, position, idNumber,
        documentFile: req.file.filename,
        documentName: req.file.originalname.slice(0, 200),
        submittedAt: new Date(),
        reviewedAt: null,
        note: "",
      },
    });
    if (oldFile) fs.rm(path.join(config.coachIdsDir, oldFile), { force: true }, () => {});
    res.json(statusView(updated));
  } catch (err) {
    removeUpload();
    throw err;
  }
});

module.exports = router;
