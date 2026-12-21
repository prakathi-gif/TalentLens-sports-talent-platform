// Sends emails (only used for the coach "official email" check at the moment).
//   BREVO_API_KEY set -> sends through Brevo's web API (https). Used online, because
//                        Render's free plan blocks the SMTP email ports.
//   SMTP_HOST set     -> sends through any SMTP service, e.g. Gmail (my PC)
//   neither           -> saves the email as a text file in storage/dev-outbox
const fs = require("fs");
const path = require("path");
const nodemailer = require("nodemailer");
const config = require("../config");
const logger = require("../utils/logger");

let transport = null;
function getTransport() {
  if (!transport) {
    transport = nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.port === 465,
      auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
    });
  }
  return transport;
}

// "TalentLens <a@b.com>" -> { name: "TalentLens", email: "a@b.com" }
function parseFrom(from) {
  const match = /^\s*(.*?)\s*<([^>]+)>\s*$/.exec(from);
  return match ? { name: match[1] || undefined, email: match[2] } : { email: from.trim() };
}

async function sendWithBrevo({ to, subject, text }) {
  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": config.brevoApiKey, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ sender: parseFrom(config.smtp.from), to: [{ email: to }], subject, textContent: text }),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`Brevo could not send the email (HTTP ${response.status}): ${await response.text()}`);
}

async function sendMail({ to, subject, text }) {
  if (config.brevoApiKey) {
    await sendWithBrevo({ to, subject, text });
    logger.info("Email sent (Brevo)", { to, subject });
    return { sent: true };
  }
  if (config.smtp.host) {
    await getTransport().sendMail({ from: config.smtp.from, to, subject, text });
    logger.info("Email sent", { to, subject });
    return { sent: true };
  }

  // No email service set up: write it to a file instead.
  fs.mkdirSync(config.devOutboxDir, { recursive: true });
  const file = path.join(config.devOutboxDir, `${Date.now()}-${to.replace(/[^a-z0-9@.]/gi, "_")}.txt`);
  fs.writeFileSync(file, `To: ${to}\nSubject: ${subject}\n\n${text}\n`);
  logger.info("No SMTP_HOST set - email saved to a file instead of sent", { to, file });
  return { sent: false, file };
}

module.exports = { sendMail };
