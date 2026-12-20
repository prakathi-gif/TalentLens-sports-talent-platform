// Coach verification. Two ways to become a verified coach:
//   1. automatic: click a link sent to an official email (a domain in config.js)
//   2. by hand:   send an ID photo, the admin checks it (scripts/coaches.js)
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const config = require("../config");
const db = require("../data");

const DECISIONS = { approve: "verified", reject: "rejected" };

// Is this email at one of the official organisations? ("sai.gov.in" also allows "x.sai.gov.in")
function isOfficialEmail(email) {
  const domain = String(email).split("@").pop().toLowerCase();
  return config.coachVerification.officialEmailDomains.some((d) => domain === d || domain.endsWith("." + d));
}

// Only a hash of the link code is saved, so even someone reading the database can't use it.
const hashToken = (token) => crypto.createHash("sha256").update(String(token)).digest("hex");

// The full path of a coach's ID file on this computer (for the admin to open).
function documentPath(user) {
  const file = user.coachVerification?.documentFile;
  return file ? path.join(config.coachIdsDir, file) : null;
}

// decision: "approve" or "reject". note: the reason, shown to the coach.
async function decideCoach(email, decision, note = "") {
  const status = DECISIONS[decision];
  if (!status) throw new Error('decision must be "approve" or "reject"');

  const user = await db.getUserByEmail(email);
  if (!user || user.role !== "coach") throw new Error(`No coach account with the email ${email}`);
  if (decision === "approve" && user.coachVerification?.status !== "pending" && user.coachVerification?.status !== "rejected") {
    throw new Error(`${email} has not sent their ID yet (status: ${user.coachVerification?.status || "unsubmitted"})`);
  }

  // A rejected coach can send a new ID. "reject" on a verified coach switches them off again.
  return db.updateUser(user.id, {
    "coachVerification.status": status,
    ...(decision === "approve" ? { "coachVerification.method": "id_document" } : {}),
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

module.exports = { decideCoach, documentPath, looksLikeDocument, isOfficialEmail, hashToken };
