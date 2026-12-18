// POST /api/uploads - upload a test video. Saves the file, creates a job and queues it.
// Athletes only. Form fields: video (file), testType. The athlete comes from the login token.
const fs = require("fs");
const express = require("express");
const db = require("../data");
const AppError = require("../utils/AppError");
const { uploadVideo } = require("../middleware/upload");
const { validateTestType } = require("../utils/validation");
const { requireAuth, requireRole } = require("../middleware/auth");
const { addJob } = require("../queue/jobQueue");
const { emitJobEvent } = require("../socket");

const router = express.Router();

// Check the login BEFORE multer saves the file, so strangers can't fill the disk.
router.post("/", requireAuth, requireRole("athlete"), uploadVideo, async (req, res) => {
  try {
    if (!req.file) throw new AppError(400, "missing_video", "Please attach a video in the 'video' field.");
    if (req.file.size === 0) throw new AppError(400, "empty_file", "The uploaded video is empty.");

    const testType = validateTestType(req.body.testType);
    const athlete = req.user.athleteId && (await db.getAthlete(req.user.athleteId));
    if (!athlete) throw new AppError(400, "profile_required", "Please create your athlete profile first.");

    const job = await db.createJob({
      athleteId: athlete.id,
      testType,
      videoFile: req.file.filename,
      originalName: req.file.originalname,
      sizeBytes: req.file.size,
      status: "queued",
      resultId: null,
      error: null,
    });

    const position = addJob(job.id);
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
