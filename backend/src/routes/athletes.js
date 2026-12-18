// /api/athletes - create, read and update athlete profiles, plus test history.
const express = require("express");
const db = require("../data");
const AppError = require("../utils/AppError");
const { validateAthlete, validateTestType } = require("../utils/validation");
const { getBadges } = require("../services/badges");

const router = express.Router();

async function getAthleteOr404(id) {
  const athlete = await db.getAthlete(id);
  if (!athlete) throw new AppError(404, "athlete_not_found", "No athlete with that id.");
  return athlete;
}

// Create a profile. Body: { name, age, gender, region, heightCm }
router.post("/", async (req, res) => {
  const data = validateAthlete(req.body || {});
  const athlete = await db.createAthlete(data);
  res.status(201).json(athlete);
});

// List all athletes
router.get("/", async (req, res) => {
  res.json(await db.listAthletes());
});

// Get one athlete
router.get("/:id", async (req, res) => {
  res.json(await getAthleteOr404(req.params.id));
});

// Update some or all profile fields
router.put("/:id", async (req, res) => {
  await getAthleteOr404(req.params.id);
  const changes = validateAthlete(req.body || {}, { partial: true });
  res.json(await db.updateAthlete(req.params.id, changes));
});

// Test history, newest first. Optional: ?testType=situp
router.get("/:id/results", async (req, res) => {
  await getAthleteOr404(req.params.id);
  const testType = req.query.testType ? validateTestType(req.query.testType) : undefined;
  res.json(await db.listResultsByAthlete(req.params.id, testType));
});

// Badges (earned and locked)
router.get("/:id/badges", async (req, res) => {
  await getAthleteOr404(req.params.id);
  res.json(getBadges(await db.listResultsByAthlete(req.params.id)));
});

module.exports = router;
