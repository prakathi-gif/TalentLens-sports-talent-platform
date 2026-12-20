// Coach features (logged-in, VERIFIED coaches only):
//   GET    /api/leaderboard?testType=situp&ageGroup=14-17&gender=female&region=Kerala&official=true&limit=20
//   GET    /api/shortlist             - MY shortlist
//   POST   /api/shortlist             body: { athleteId, note? }
//   DELETE /api/shortlist/:id
//   GET    /api/analytics?testType=situp&ageGroup=14-17&gender=female
// The coach is always the logged-in user (req.user.id), never a value from the browser.
const express = require("express");
const config = require("../config");
const db = require("../data");
const AppError = require("../utils/AppError");
const { AGE_GROUP_IDS } = require("../services/scoring");
const { validateTestType } = require("../utils/validation");
const { requireAuth, requireVerifiedCoach } = require("../middleware/auth");
const { getAnalytics } = require("../services/analytics");

const leaderboardRouter = express.Router();
const shortlistRouter = express.Router();
const analyticsRouter = express.Router();
for (const router of [leaderboardRouter, shortlistRouter, analyticsRouter]) {
  router.use(requireAuth, requireVerifiedCoach);
}

// Shared checks for the optional ageGroup / gender filters.
function validateGroupFilters({ ageGroup, gender }) {
  if (ageGroup && !AGE_GROUP_IDS.includes(ageGroup)) {
    throw new AppError(400, "invalid_age_group", `ageGroup must be one of: ${AGE_GROUP_IDS.join(", ")}.`);
  }
  if (gender && !config.athlete.genders.includes(gender)) {
    throw new AppError(400, "invalid_gender", `gender must be one of: ${config.athlete.genders.join(", ")}.`);
  }
}

leaderboardRouter.get("/", async (req, res) => {
  const { ageGroup, gender, region } = req.query;
  const testType = validateTestType(req.query.testType);
  validateGroupFilters(req.query);
  const limit = req.query.limit === undefined ? 50 : Number(req.query.limit);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new AppError(400, "invalid_limit", "limit must be a whole number from 1 to 100.");
  }

  const officialOnly = req.query.official === "true"; // only live-recorded official tests
  const entries = await db.getLeaderboard({ testType, ageGroup, gender, region, officialOnly, limit });
  res.json({
    filters: { testType, ageGroup: ageGroup || null, gender: gender || null, region: region || null, official: officialOnly },
    entries,
  });
});

shortlistRouter.get("/", async (req, res) => {
  res.json(await db.listShortlist(req.user.id));
});

shortlistRouter.post("/", async (req, res) => {
  const body = req.body || {};
  const coachId = req.user.id;
  const athlete = await db.getAthlete(body.athleteId);
  if (!athlete) throw new AppError(404, "athlete_not_found", "No athlete with that id.");
  if (await db.findShortlistEntry(coachId, athlete.id)) {
    throw new AppError(409, "already_shortlisted", "This athlete is already on your shortlist.");
  }
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 500) : "";
  const entry = await db.addToShortlist({ coachId, athleteId: athlete.id, note });
  res.status(201).json(entry);
});

shortlistRouter.delete("/:id", async (req, res) => {
  const removed = await db.removeFromShortlist(req.params.id, req.user.id);
  if (!removed) throw new AppError(404, "shortlist_entry_not_found", "No shortlist entry with that id.");
  res.status(204).end();
});

analyticsRouter.get("/", async (req, res) => {
  const testType = validateTestType(req.query.testType);
  validateGroupFilters(req.query);
  res.json(await getAnalytics({ testType, ageGroup: req.query.ageGroup, gender: req.query.gender }));
});

module.exports = { leaderboardRouter, shortlistRouter, analyticsRouter };
