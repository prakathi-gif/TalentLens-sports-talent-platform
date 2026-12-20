// /api/auth - sign up, log in, and "who am I?"
//   POST /api/auth/register  body: { name, email, password, role }  -> { token, user }
//   (A new coach sees no athlete data until verified: routes/coachVerification.js. If a coach signs
//    up WITH an official email, e.g. ravi@gov.in, the verification link is emailed to it at once.)
//   POST /api/auth/login     body: { email, password }                            -> { token, user }
//   GET  /api/auth/me        header: Authorization: Bearer <token>                -> { user }
const express = require("express");
const db = require("../data");
const AppError = require("../utils/AppError");
const { requireAuth } = require("../middleware/auth");
const { authLimiter } = require("../middleware/rateLimits");
const { validateRegistration, validateLogin } = require("../utils/validation");
const { hashPassword, checkPassword, createToken, publicUser } = require("../services/auth");
const { emailLevel, sendEmailLink } = require("../services/coachVerification");
const logger = require("../utils/logger");

const router = express.Router();

// authLimiter: too many FAILED attempts -> 429 for 15 minutes.
router.post("/register", authLimiter, async (req, res) => {
  const { name, email, password, role } = validateRegistration(req.body || {});

  if (await db.getUserByEmail(email)) {
    throw new AppError(409, "email_taken", "An account with this email already exists. Please log in.");
  }

  const user = await db.createUser({
    name, email, role,
    passwordHash: await hashPassword(password),
    coachVerification: role === "coach" ? { status: "unsubmitted" } : null,
  });

  // A coach who signed up with an official email: send the verification link to it now.
  // (If sending fails, they can still press "Send link" on the verify page.)
  let emailLinkSentTo = null;
  if (role === "coach" && emailLevel(email) && !(await db.isWorkEmailTaken(email, user.id))) {
    try {
      await sendEmailLink(user, email);
      emailLinkSentTo = email;
    } catch (err) {
      logger.error("Could not send the coach email link", { email, err });
    }
  }
  res.status(201).json({ token: createToken(user), user: publicUser(user), emailLinkSentTo });
});

router.post("/login", authLimiter, async (req, res) => {
  const { email, password } = validateLogin(req.body || {});
  const user = await db.getUserByEmail(email);

  // Same message for "no such email" and "wrong password", so nobody can use
  // the login form to find out which emails have accounts.
  if (!user || !(await checkPassword(password, user.passwordHash))) {
    throw new AppError(401, "invalid_credentials", "Email or password is wrong.");
  }
  res.json({ token: createToken(user), user: publicUser(user) });
});

router.get("/me", requireAuth, (req, res) => {
  res.json({ user: req.user });
});

module.exports = router;
