// Sends emails (only used for the coach "official email" check at the moment).
//   SMTP_HOST set (online)  -> really sends it, through any SMTP email service
//   SMTP_HOST not set (my PC) -> saves the email as a text file in storage/dev-outbox
//                                and prints where, so the link can still be opened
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

async function sendMail({ to, subject, text }) {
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
