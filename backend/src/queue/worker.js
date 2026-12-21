// The worker: takes jobs from the BullMQ queue and processes them:
// send the video to the CV service, save the result, update the job in MongoDB.
// It can run inside the API server or as its own process (src/worker.js).
//
// Live updates: the worker only updates MongoDB. The API server hears BullMQ's
// queue events (see watchQueueEvents) and sends the new job status to the browser.
const fs = require("fs");
const path = require("path");
const { Worker, UnrecoverableError } = require("bullmq");
const config = require("../config");
const storage = require("../services/storage");
const db = require("../data");
const logger = require("../utils/logger");
const { bullConnection } = require("../redis");
const cvClient = require("../services/cvClient");
const { getAgeGroup, calculatePercentile } = require("../services/scoring");
const { buildReview } = require("../services/review");

// The CV service's snake_case answer -> our camelCase result field.
function toExerciseCheck(check) {
  if (!check) return null;
  return {
    predicted: check.predicted,          // null = the model isn't sure
    bestGuess: check.best_guess,
    confidence: check.confidence,
    matchesSelected: check.matches_selected,
    probabilities: check.probabilities,
    modelTrainedAt: check.model_trained_at,
  };
}

async function analyse(job, athlete) {
  // 1. Send the video to the CV service
  const videoPath = path.join(config.uploadsDir, job.videoFile);
  if (!fs.existsSync(videoPath)) {
    throw Object.assign(new Error("The uploaded video file is missing."), { retryable: false });
  }
  const cv = await cvClient.analyzeVideo(videoPath, job.testType, athlete.heightCm, job.challenge);

  // 2. Copy the annotated video from the CV service into our own storage
  //    (this computer, or Cloudinary online - see services/storage.js)
  let annotatedVideoUrl = null;
  if (cv.annotated_video_url) {
    const fileName = `${job.id}.mp4`;
    const localPath = path.join(config.annotatedDir, fileName);
    await cvClient.downloadFile(cv.annotated_video_url, localPath);
    annotatedVideoUrl = await storage.saveResultVideo(localPath, fileName);
  }

  // 3. Score it (only if the video passed the quality check)
  //    Jump: the best jump height in cm (0 if no jump was found). Other tests: reps.
  const scored = cv.status === "ok";
  const isJump = job.testType === "jump";
  const scoreMetric = isJump ? "bestJumpCm" : config.scoreMetric;
  let score = null;
  if (scored) {
    if (isJump) score = cv.best_jump_cm ?? 0;
    else score = scoreMetric === "totalReps" ? cv.rep_count : cv.good_rep_count;
  }
  const ageGroup = getAgeGroup(athlete.age);
  const percentile = scored ? calculatePercentile(job.testType, athlete.gender, ageGroup, score) : null;

  // 4. Cheat checks (Stage 10): the CV service's reasons + our own (duplicate video, unusual score).
  const review = await buildReview({ cv, job, athlete, ageGroup, score });

  // 5. Save the result. Age, gender and region are copied in, so the
  //    leaderboard shows the athlete's details at the time of the test.
  const result = await db.createResult({
    jobId: job.id,
    athleteId: athlete.id,
    testType: job.testType,
    status: cv.status,                                 // "ok" or "rejected"
    message: scored ? null : cv.quality.message,       // "Please re-record because ..."
    repCount: cv.rep_count,
    goodRepCount: cv.good_rep_count,
    score,
    scoreMetric,
    percentile,
    age: athlete.age,
    ageGroup,
    gender: athlete.gender,
    region: athlete.region,
    reps: cv.reps.map((r) => ({
      rep: r.rep,
      startTimeS: r.start_time_s,
      endTimeS: r.end_time_s,
      minAngle: r.min_angle,
      goodForm: r.good_form,
      feedback: r.feedback,
      flightTimeS: r.flight_time_s,       // jump only (undefined otherwise)
      heightCm: r.height_cm,
      heightByBodyCm: r.height_by_body_cm ?? undefined,
    })),
    summaryFeedback: cv.summary_feedback.map((f) => ({ message: f.message, repsAffected: f.reps_affected })),
    quality: { passed: cv.quality.passed, reasons: cv.quality.reasons, stats: cv.quality.stats },
    exerciseCheck: toExerciseCheck(cv.exercise_check),
    review,
    official: Boolean(job.official),
    liveCheck: cv.live_check || null,         // { action, asked, seen, passed, seen_all, signal_seconds } or null
    originalVideoUrl: `/media/uploads/${job.videoFile}`,
    annotatedVideoUrl,
  });
  // Online the server disk is temporary: the original upload isn't needed any more.
  if (storage.usingCloud()) fs.rm(videoPath, { force: true }, () => {});
  return result;
}

// BullMQ calls this for every job. Throwing an error = "this try failed".
async function processJob(bullJob) {
  const { jobId } = bullJob.data;
  const attempt = bullJob.attemptsMade + 1; // 1, 2 or 3
  const job = await db.getJob(jobId);
  if (!job) return; // deleted in the meantime

  try {
    await db.updateJob(jobId, { status: "processing", attempts: attempt, startedAt: new Date() });
    await bullJob.updateProgress(0); // tells the API server -> Socket.io "job:processing"
    logger.info("Job processing", { jobId, testType: job.testType, attempt });

    const athlete = await db.getAthlete(job.athleteId);
    if (!athlete) throw Object.assign(new Error("The athlete for this job no longer exists."), { retryable: false });

    const result = await analyse(job, athlete);
    await db.updateJob(jobId, { status: "done", resultId: result.id, lastError: null, finishedAt: new Date() });
    logger.info("Job done", { jobId, result: result.status, score: result.score, percentile: result.percentile, review: result.review.status });
  } catch (err) {
    // Some problems won't go away by trying again (e.g. a broken video): stop at once.
    const permanent = err.retryable === false;
    const willRetry = !permanent && attempt < bullJob.opts.attempts;

    if (willRetry) {
      await db.updateJob(jobId, { status: "queued", lastError: err.message });
      logger.warn("Job failed, will retry", { jobId, attempt, error: err.message });
    } else {
      await db.updateJob(jobId, { status: "failed", error: err.message, lastError: err.message, finishedAt: new Date() });
      logger.error("Job failed", { jobId, attempt, error: err.message });
    }
    // UnrecoverableError tells BullMQ not to retry.
    throw permanent ? new UnrecoverableError(err.message) : err;
  }
}

function startWorker() {
  const worker = new Worker(config.queue.name, processJob, {
    connection: bullConnection,
    concurrency: config.queue.concurrency,
  });
  worker.on("error", (err) => logger.error("Worker error", { err }));
  logger.info("Worker started", { queue: config.queue.name, concurrency: config.queue.concurrency });
  return worker;
}

module.exports = { startWorker, processJob };
