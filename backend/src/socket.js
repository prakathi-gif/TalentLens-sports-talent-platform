// Socket.io: sends live job updates to the browser.
//
// The browser subscribes to one job:     socket.emit("job:subscribe", jobId)
// and then receives these events:         job:queued, job:processing, job:done, job:failed
// Each event's data: { jobId, status, position?, resultId?, error? }
const { Server } = require("socket.io");
const config = require("./config");
const db = require("./data");

let io = null;

function jobRoom(jobId) {
  return `job:${jobId}`;
}

// The data sent with every job event.
function jobEventData(job, extra = {}) {
  return { jobId: job.id, status: job.status, resultId: job.resultId || null, error: job.error || null, ...extra };
}

function initSocket(httpServer) {
  io = new Server(httpServer, { cors: { origin: config.corsOrigin } });

  io.on("connection", (socket) => {
    socket.on("job:subscribe", async (jobId) => {
      if (typeof jobId !== "string") return;
      socket.join(jobRoom(jobId));
      // Send the current status straight away, in case the job changed
      // before the browser subscribed (e.g. it's already done).
      const job = await db.getJob(jobId);
      if (job) socket.emit(`job:${job.status}`, jobEventData(job));
    });

    socket.on("job:unsubscribe", (jobId) => socket.leave(jobRoom(jobId)));
  });

  return io;
}

// Send an event to everyone watching this job.
function emitJobEvent(job, extra) {
  if (io) io.to(jobRoom(job.id)).emit(`job:${job.status}`, jobEventData(job, extra));
}

module.exports = { initSocket, emitJobEvent };
