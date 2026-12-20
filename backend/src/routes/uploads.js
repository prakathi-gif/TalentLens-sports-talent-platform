// POST /api/uploads - upload a test video. Saves the file, creates a job and queues it.
// Athletes only. Form fields: video (file), testType, challengeId (official tests only).
// The athlete comes from the login token.
const fs = require("fs");
const express = require("express");
const db = require("../data");
const AppError = require("../utils/AppError");
const { uploadVideo, hashFile } = require("../middleware/upload");
const { validateTestType } = require("../utils/validation");
const { requireAuth, requireRole } = require("../middleware/auth");
const { uploadLimiter } = require("../middleware/rateLimits");
const { addJob } = require("../queue/jobQueue");
const { emitJobEvent } = require("../socket");

const router = express.Router();

// Check the login BEFORE multer saves the file, so strangers can't fill the disk.
router.post("/", requireAuth, requireRole("athlete"), uploadLimiter, uploadVideo, async (req, res) => {
  try {
    if (!req.file) throw new AppError(400, "missing_video", "Please attach a video in the 'video' field.");
    if (req.file.size === 0) throw new AppError(400, "empty_file", "The uploaded video is empty.");

    const testType = validateTestType(req.body.testType);
    const athlete = req.user.athleteId && (await db.getAthlete(req.user.athleteId));
    if (!athlete) throw new AppError(400, "profile_required", "Please create your athlete profile first.");

    // Official test: the one-time start code from POST /api/challenges (used up here).
    let challenge = null;
    if (req.body.challengeId) {
      challenge = await db.useChallenge(String(req.body.challengeId), athlete.id, testType);
      if (!challenge) {
        throw new AppError(400, "invalid_challenge",
          "This official test start code is wrong, expired or already used. Please record the test again.");
      }
    }

    const job = await db.createJob({
      athleteId: athlete.id,
      testType,
      videoFile: req.file.filename,
      originalName: req.file.originalname,
      sizeBytes: req.file.size,
      videoHash: await hashFile(req.file.path),
      official: Boolean(challenge),
      challenge: challenge
        ? { action: challenge.action, count: challenge.count, signalSeconds: challenge.signalSeconds }
        : null,
      status: "queued",
      resultId: null,
      error: null,
    });

    let position;
    try {
      position = await addJob(job.id);
    } catch {
      // Redis (the queue) is down: don't leave a job that can never run.
      await db.updateJob(job.id, { status: "failed", error: "The job queue is not available." });
      throw new AppError(503, "queue_unavailable", "The server is busy right now. Please try again in a minute.");
    }
    emitJobEvent(job, { position });

    // 202 Accepted = "got it, processing in the background"
    res.status(202).json({ jobId: job.id, status: job.status, position });
  } catch (err) {
    // Don't keep the file if the request was invalid.
    if (req.file) fs.rm(req.file.path, { force: true }, () => {});
    throw err;
  }
});

module.exports = router;
