// Coach verification. Ways to become a verified coach:
//   1. official email (sports-only like @lnipe.edu.in, or government like @gov.in):
//      click the link the app emails -> verified at once
//   2. any other email: send an ID photo -> the admin checks it (scripts/coaches.js)
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const config = require("../config");
const db = require("../data");
const { sendMail } = require("./mailer");
const storage = require("./storage");

const DECISIONS = { approve: "verified", reject: "rejected" };

// "official" (sports-only), "government" or null. ("gov.in" also matches "tn.gov.in".)
function emailLevel(email) {
  const domain = String(email).split("@").pop().toLowerCase();
  const matches = (list) => list.some((d) => domain === d || domain.endsWith("." + d));
  if (matches(config.coachVerification.officialEmailDomains)) return "official";
  if (matches(config.coachVerification.governmentEmailDomains)) return "government";
  return null;
}

// Only a hash of the link code is saved, so even someone reading the database can't use it.
const hashToken = (token) => crypto.createHash("sha256").update(String(token)).digest("hex");

// Email a one-time link to workEmail (sent FROM the app's own email account, see mailer.js).
// Used by the verify page and automatically at sign-up when the login email is official.
async function sendEmailLink(user, workEmail) {
  const rules = config.coachVerification;
  const token = crypto.randomBytes(32).toString("hex");     // secret, only in the email
  const link = {
    workEmail,
    emailTokenHash: hashToken(token),
    emailTokenExpires: new Date(Date.now() + rules.emailLinkMinutes * 60 * 1000),
  };
  // Old accounts may have no verification details yet: then create them.
  const changes = user.coachVerification
    ? Object.fromEntries(Object.entries(link).map(([k, v]) => [`coachVerification.${k}`, v]))
    : { coachVerification: { status: "unsubmitted", ...link } };
  const updated = await db.updateUser(user.id, changes);

  await sendMail({
    to: workEmail,
    subject: "TalentLens: confirm you are a coach",
    text:
      `Hello ${user.name},\n\nClick this link to verify your TalentLens coach account:\n` +
      `${config.appUrl}/coach/verify-email?token=${token}\n\n` +
      `It works once, for ${rules.emailLinkMinutes} minutes. If you didn't ask for this, ignore this email.`,
  });
  return updated;
}

// Where the admin can open a coach's ID: a file on this computer, or (online) a private
// Cloudinary link that works for 1 hour.
function documentPath(user) {
  return storage.coachDocumentLink(user.coachVerification?.documentFile);
}

// decision: "approve" or "reject". note: the reason, shown to the coach.
async function decideCoach(email, decision, note = "") {
  const status = DECISIONS[decision];
  if (!status) throw new Error('decision must be "approve" or "reject"');

  const user = await db.getUserByEmail(email);
  if (!user || user.role !== "coach") throw new Error(`No coach account with the email ${email}`);
  if (decision === "approve" && user.coachVerification?.status !== "pending" && user.coachVerification?.status !== "rejected") {
    throw new Error(`${email} has not sent their ID or confirmed an email yet (status: ${user.coachVerification?.status || "unsubmitted"})`);
  }
  const v = user.coachVerification;
  const method = !v.documentFile && v.emailConfirmedAt ? "government_email" : "id_document";

  // A rejected coach can send a new ID. "reject" on a verified coach switches them off again.
  return db.updateUser(user.id, {
    "coachVerification.status": status,
    ...(decision === "approve" ? { "coachVerification.method": method } : {}),
    "coachVerification.reviewedAt": new Date(),
    "coachVerification.note": String(note).slice(0, 500),
  });
}

// A file is only accepted if its first bytes really look like an image / PDF
// (a renamed .exe called "id.jpg" is refused).
function looksLikeDocument(filePath) {
  const head = Buffer.alloc(12);
  const fd = fs.openSync(filePath, "r");
  fs.readSync(fd, head, 0, 12, 0);
  fs.closeSync(fd);
  const hex = head.toString("hex");
  return (
    hex.startsWith("ffd8ff") ||                                   // JPEG
    hex.startsWith("89504e47") ||                                 // PNG
    head.toString("latin1", 0, 4) === "%PDF" ||                   // PDF
    (head.toString("latin1", 0, 4) === "RIFF" && head.toString("latin1", 8, 12) === "WEBP")
  );
}

module.exports = { decideCoach, documentPath, looksLikeDocument, emailLevel, hashToken, sendEmailLink };
