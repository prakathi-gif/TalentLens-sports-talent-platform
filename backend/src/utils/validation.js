// Small hand-written input checks (no extra library needed).
const config = require("../config");
const AppError = require("./AppError");

const TEST_IDS = config.tests.map((t) => t.id);

function isNonEmptyString(value, maxLength) {
  return typeof value === "string" && value.trim().length > 0 && value.trim().length <= maxLength;
}

// Check athlete profile fields. With partial=true (for updates) missing fields are allowed.
// Returns the cleaned values, or throws a 400 AppError listing every problem.
function validateAthlete(body, { partial = false } = {}) {
  const rules = config.athlete;
  const errors = [];
  const value = {};
  const has = (field) => body[field] !== undefined;

  if (!partial || has("name")) {
    if (!isNonEmptyString(body.name, 100)) errors.push("name is required (max 100 characters).");
    else value.name = body.name.trim();
  }

  if (!partial || has("age")) {
    const age = Number(body.age);
    if (!Number.isInteger(age) || age < rules.minAge || age > rules.maxAge) {
      errors.push(`age must be a whole number between ${rules.minAge} and ${rules.maxAge}.`);
    } else value.age = age;
  }

  if (!partial || has("gender")) {
    const gender = String(body.gender || "").toLowerCase();
    if (!rules.genders.includes(gender)) errors.push(`gender must be one of: ${rules.genders.join(", ")}.`);
    else value.gender = gender;
  }

  if (!partial || has("region")) {
    if (!isNonEmptyString(body.region, 100)) errors.push("region is required (max 100 characters).");
    else value.region = body.region.trim();
  }

  if (!partial || has("heightCm")) {
    const height = Number(body.heightCm);
    if (!Number.isFinite(height) || height < rules.minHeightCm || height > rules.maxHeightCm) {
      errors.push(`heightCm must be a number between ${rules.minHeightCm} and ${rules.maxHeightCm}.`);
    } else value.heightCm = height;
  }

  if (errors.length) throw new AppError(400, "validation_error", "Invalid athlete details.", errors);
  return value;
}

function validateTestType(testType) {
  if (!TEST_IDS.includes(testType)) {
    throw new AppError(400, "invalid_test_type", `testType must be one of: ${TEST_IDS.join(", ")}.`);
  }
  return testType;
}

// Simple email check: something@something.something (no spaces).
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Sign-up form: { name, email, password, role, inviteCode? }
function validateRegistration(body) {
  const errors = [];
  const { minPasswordLength } = config.auth;

  if (!isNonEmptyString(body.name, 100)) errors.push("name is required (max 100 characters).");
  if (typeof body.email !== "string" || !EMAIL_PATTERN.test(body.email.trim()) || body.email.length > 200) {
    errors.push("email must be a valid email address.");
  }
  // Max 72 characters: bcrypt ignores anything longer.
  if (typeof body.password !== "string" || body.password.length < minPasswordLength || body.password.length > 72) {
    errors.push(`password must be ${minPasswordLength} to 72 characters long.`);
  }
  if (!["athlete", "coach"].includes(body.role)) errors.push("role must be athlete or coach.");

  if (errors.length) throw new AppError(400, "validation_error", "Invalid sign-up details.", errors);
  return {
    name: body.name.trim(),
    email: body.email.trim().toLowerCase(),
    password: body.password,
    role: body.role,
    inviteCode: typeof body.inviteCode === "string" ? body.inviteCode.trim() : "",
  };
}

function validateLogin(body) {
  if (typeof body.email !== "string" || typeof body.password !== "string" || !body.email || !body.password) {
    throw new AppError(400, "validation_error", "Please enter your email and password.");
  }
  return { email: body.email.trim().toLowerCase(), password: body.password };
}

module.exports = { validateAthlete, validateTestType, validateRegistration, validateLogin };
