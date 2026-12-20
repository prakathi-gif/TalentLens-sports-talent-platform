// POST /api/challenges  body: { testType }  - start an OFFICIAL test (athletes only).
// Returns a one-time start code with ONE random command, e.g. "Clap your hands 2 times".
// The app asks for it just before recording, shows/speaks the signal, and sends the
// code with the upload. The CV service then checks the signal was really done.
const crypto = require("crypto");
const express = require("express");
const config = require("../config");
const db = require("../data");
const AppError = require("../utils/AppError");
const { requireAuth, requireRole } = require("../middleware/auth");
const { validateTestType } = require("../utils/validation");

// "Clap your hands 2 times" / "Raise one hand above your head 1 time"
function instruction({ action, count }) {
  return `${config.liveTest.actions[action]} ${count} ${count === 1 ? "time" : "times"}`;
}

const router = express.Router();
router.use(requireAuth, requireRole("athlete"));

router.post("/", async (req, res) => {
  const testType = validateTestType(req.body?.testType);
  if (!req.user.athleteId) throw new AppError(400, "profile_required", "Please create your athlete profile first.");

  const { actions, minCount, maxCount, signalSeconds, expiresMinutes } = config.liveTest;
  const names = Object.keys(actions);
  const challenge = await db.createChallenge({
    athleteId: req.user.athleteId,
    testType,
    action: names[crypto.randomInt(names.length)],     // secure random choice, can't be guessed
    count: crypto.randomInt(minCount, maxCount + 1),
    signalSeconds,
    expiresAt: new Date(Date.now() + expiresMinutes * 60 * 1000),
  });
  res.status(201).json({
    challengeId: challenge.id,
    testType,
    action: challenge.action,
    count: challenge.count,
    instruction: instruction(challenge),
    signalSeconds: challenge.signalSeconds,
    expiresAt: challenge.expiresAt,
  });
});

module.exports = router;
