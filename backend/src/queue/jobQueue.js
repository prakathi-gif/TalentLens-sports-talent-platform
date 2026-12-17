// Simple in-memory job queue: videos are processed ONE AT A TIME, in order.
// (Stage 8 replaces this with BullMQ + Redis, which survives restarts and can retry.)
const { processJob } = require("./worker");

const waiting = []; // job ids waiting their turn
let busy = false;   // is a job being processed right now?

// Add a job id to the end of the queue. Returns its position (1 = next up).
function addJob(jobId) {
  waiting.push(jobId);
  const position = waiting.length + (busy ? 1 : 0);
  // Start processing on the next tick, so the caller can reply to the user first.
  setImmediate(processNext);
  return position;
}

async function processNext() {
  if (busy || waiting.length === 0) return;
  busy = true;
  const jobId = waiting.shift();
  try {
    await processJob(jobId); // processJob handles its own errors
  } catch (err) {
    console.error(`[queue] unexpected error in job ${jobId}:`, err);
  } finally {
    busy = false;
    processNext(); // move on to the next job
  }
}

function queueSize() {
  return waiting.length + (busy ? 1 : 0);
}

module.exports = { addJob, queueSize };
