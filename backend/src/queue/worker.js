// Processes one job: send the video to the CV service, save the result, notify the browser.
const path = require("path");
const config = require("../config");
const db = require("../data");
const { emitJobEvent } = require("../socket");
const cvClient = require("../services/cvClient");
const { getAgeGroup, calculatePercentile } = require("../services/scoring");

async function processJob(jobId) {
  let job = await db.getJob(jobId);
  if (!job) return;

  try {
    // 1. Mark as processing
    job = await db.updateJob(jobId, { status: "processing", startedAt: new Date().toISOString() });
    emitJobEvent(job);
    console.log(`[worker] job ${jobId}: processing ${job.testType}`);

    // 2. Send the video to the CV service
    const athlete = await db.getAthlete(job.athleteId);
    if (!athlete) throw new Error("The athlete for this job no longer exists.");
    const videoPath = path.join(config.uploadsDir, job.videoFile);
    const cv = await cvClient.analyzeVideo(videoPath, job.testType);

    // 3. Copy the annotated video from the CV service into our own storage
    let annotatedVideoUrl = null;
    if (cv.annotated_video_url) {
      const fileName = `${job.id}.mp4`;
      await cvClient.downloadFile(cv.annotated_video_url, path.join(config.annotatedDir, fileName));
      annotatedVideoUrl = `/media/annotated/${fileName}`;
    }

    // 4. Score it (only if the video passed the quality check)
    const scored = cv.status === "ok";
    const score = scored ? (config.scoreMetric === "totalReps" ? cv.rep_count : cv.good_rep_count) : null;
    const ageGroup = getAgeGroup(athlete.age);
    const percentile = scored ? calculatePercentile(job.testType, athlete.gender, ageGroup, score) : null;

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
      scoreMetric: config.scoreMetric,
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
      })),
      summaryFeedback: cv.summary_feedback.map((f) => ({ message: f.message, repsAffected: f.reps_affected })),
      quality: { passed: cv.quality.passed, reasons: cv.quality.reasons, stats: cv.quality.stats },
      originalVideoUrl: `/media/uploads/${job.videoFile}`,
      annotatedVideoUrl,
    });

    // 6. Mark the job as done and tell the browser
    job = await db.updateJob(jobId, { status: "done", resultId: result.id, finishedAt: new Date().toISOString() });
    emitJobEvent(job, { resultStatus: result.status });
    console.log(`[worker] job ${jobId}: done (${result.status}, score ${score}, percentile ${percentile})`);
  } catch (err) {
    job = await db.updateJob(jobId, { status: "failed", error: err.message, finishedAt: new Date().toISOString() });
    emitJobEvent(job);
    console.error(`[worker] job ${jobId}: failed - ${err.message}`);
  }
}

module.exports = { processJob };
