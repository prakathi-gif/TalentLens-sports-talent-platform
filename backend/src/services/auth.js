// Passwords (bcrypt) and login tokens (JWT).
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const config = require("../config");

// bcrypt adds a random "salt" and is slow on purpose, so stolen hashes are very
// hard to turn back into passwords. We only ever store the hash.
function hashPassword(password) {
  return bcrypt.hash(password, config.auth.bcryptRounds);
}

function checkPassword(password, hash) {
  return bcrypt.compare(password, hash);
}

// A JWT is a signed note: "user <id> with role <role>, valid until <date>".
// Anyone can read it, but only the server (which knows JWT_SECRET) can create a
// valid one, so the server can trust it without a database lookup.
function createToken(user) {
  return jwt.sign({ sub: user.id, role: user.role }, config.auth.jwtSecret, { expiresIn: config.auth.jwtExpiresIn });
}

// Returns the token's data, or throws if it's fake, changed or expired.
function verifyToken(token) {
  return jwt.verify(token, config.auth.jwtSecret);
}

// A coach's verification status ("unsubmitted" if they never sent their ID).
function coachStatus(user) {
  return user.role === "coach" ? user.coachVerification?.status || "unsubmitted" : null;
}

// The user fields that are safe to send to the browser (never the password hash).
function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    athleteId: user.athleteId || null,
    coachStatus: coachStatus(user), // coaches: unsubmitted / pending / verified / rejected
  };
}

module.exports = { hashPassword, checkPassword, createToken, verifyToken, publicUser };
