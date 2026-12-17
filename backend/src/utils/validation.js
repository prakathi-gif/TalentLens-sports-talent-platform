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

function validateCoachId(coachId) {
  if (!isNonEmptyString(coachId, 50)) {
    throw new AppError(400, "validation_error", "coachId is required (max 50 characters).");
  }
  return coachId.trim();
}

module.exports = { validateAthlete, validateTestType, validateCoachId };
