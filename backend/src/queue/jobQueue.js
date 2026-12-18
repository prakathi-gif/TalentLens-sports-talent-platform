// The video-analysis job queue (BullMQ + Redis, Stage 8). Replaces the in-memory queue.
//
// Why BullMQ instead of an array in memory?
// - Jobs are stored in Redis, so they survive a backend restart or crash.
// - Failed jobs are retried automatically (3 tries, waiting longer each time).
// - Workers can run as separate processes, even on other machines, and share the work.
// - If a worker crashes mid-job, BullMQ notices ("stalled job") and gives it to another worker.
const { Queue, QueueEvents } = require("bullmq");
const config = require("../config");
const { bullConnection } = require("../redis");

const queue = new Queue(config.queue.name, {
  connection: bullConnection,
  defaultJobOptions: {
    attempts: config.queue.attempts,
    backoff: { type: "exponential", delay: config.queue.backoffMs },
    // Keep a short history in Redis; the real record of each job is in MongoDB.
    removeOnComplete: { count: 1000 },
    removeOnFail: { count: 1000 },
  },
});

// Add a job. We use OUR job id as BullMQ's job id, so adding the same job twice
// does nothing. Returns its place in the line (1 = being processed / next up).
async function addJob(jobId) {
  await queue.add("analyze", { jobId }, { jobId });
  return queueSize();
}

// Jobs waiting, being processed, or waiting to be retried.
async function queueSize() {
  const counts = await queue.getJobCounts("waiting", "active", "delayed", "prioritized");
  return counts.waiting + counts.active + counts.delayed + counts.prioritized;
}

// Calls onChange(jobId) whenever a job moves on, from ANY worker process.
// The API server uses this to send live Socket.io updates to the browser.
// (Workers publish these events through Redis, so this works across processes.)
function watchQueueEvents(onChange) {
  const events = new QueueEvents(config.queue.name, { connection: bullConnection });
  for (const name of ["progress", "completed", "failed", "delayed"]) {
    events.on(name, ({ jobId }) => onChange(jobId));
  }
  return events;
}

module.exports = { queue, addJob, queueSize, watchQueueEvents };
