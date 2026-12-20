// POST /api/challenges  body: { testType }  - start an OFFICIAL test (athletes only).
// Returns a one-time start code with a random signal, e.g. "raise both hands 3 times".
// The app asks for it just before recording, shows/speaks the signal, and sends the
// code with the upload. The CV service then checks the signal was really done.
const crypto = require("crypto");
const express = require("express");
const config = require("../config");
const db = require("../data");
const AppError = require("../utils/AppError");
const { requireAuth, requireRole } = require("../middleware/auth");
const { validateTestType } = require("../utils/validation");

const router = express.Router();
router.use(requireAuth, requireRole("athlete"));

router.post("/", async (req, res) => {
  const testType = validateTestType(req.body?.testType);
  if (!req.user.athleteId) throw new AppError(400, "profile_required", "Please create your athlete profile first.");

  const { minRaises, maxRaises, signalSeconds, expiresMinutes } = config.liveTest;
  const challenge = await db.createChallenge({
    athleteId: req.user.athleteId,
    testType,
    raises: crypto.randomInt(minRaises, maxRaises + 1), // secure random number, can't be guessed
    signalSeconds,
    expiresAt: new Date(Date.now() + expiresMinutes * 60 * 1000),
  });
  res.status(201).json({
    challengeId: challenge.id,
    testType,
    raises: challenge.raises,
    signalSeconds: challenge.signalSeconds,
    expiresAt: challenge.expiresAt,
  });
});

module.exports = router;
