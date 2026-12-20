// /api/athletes - athlete profiles, test history and badges. Login required.
//   Athletes: create / view / edit their OWN profile.  Verified coaches: view every athlete.
const express = require("express");
const db = require("../data");
const AppError = require("../utils/AppError");
const { requireAuth, requireRole, requireVerifiedCoach, assertCanViewAthlete } = require("../middleware/auth");
const { validateAthlete, validateTestType } = require("../utils/validation");
const { getBadges } = require("../services/badges");

const router = express.Router();
router.use(requireAuth); // every route below needs a logged-in user

async function getAthleteOr404(id) {
  const athlete = await db.getAthlete(id);
  if (!athlete) throw new AppError(404, "athlete_not_found", "No athlete with that id.");
  return athlete;
}

// Create MY profile (athletes only, once). Body: { name, age, gender, region, heightCm }
router.post("/", requireRole("athlete"), async (req, res) => {
  if (req.user.athleteId) throw new AppError(409, "profile_exists", "You already have an athlete profile.");
  const data = validateAthlete(req.body || {});
  const athlete = await db.createAthlete({ ...data, userId: req.user.id });
  await db.updateUser(req.user.id, { athleteId: athlete.id });
  res.status(201).json(athlete);
});

// List all athletes (verified coaches only)
router.get("/", requireVerifiedCoach, async (req, res) => {
  res.json(await db.listAthletes());
});

// Get one athlete
router.get("/:id", async (req, res) => {
  assertCanViewAthlete(req.user, req.params.id);
  res.json(await getAthleteOr404(req.params.id));
});

// Update some or all of MY profile fields
router.put("/:id", async (req, res) => {
  if (req.user.athleteId !== req.params.id) throw new AppError(403, "forbidden", "You can only edit your own profile.");
  await getAthleteOr404(req.params.id);
  const changes = validateAthlete(req.body || {}, { partial: true });
  res.json(await db.updateAthlete(req.params.id, changes));
});

// Test history, newest first. Optional: ?testType=situp
router.get("/:id/results", async (req, res) => {
  assertCanViewAthlete(req.user, req.params.id);
  await getAthleteOr404(req.params.id);
  const testType = req.query.testType ? validateTestType(req.query.testType) : undefined;
  res.json(await db.listResultsByAthlete(req.params.id, testType));
});

// Badges (earned and locked)
router.get("/:id/badges", async (req, res) => {
  assertCanViewAthlete(req.user, req.params.id);
  await getAthleteOr404(req.params.id);
  res.json(getBadges(await db.listResultsByAthlete(req.params.id)));
});

module.exports = router;
