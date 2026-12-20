// Socket.io: sends live job updates to the browser.
//
// The browser subscribes to one job:     socket.emit("job:subscribe", jobId)
// and then receives these events:         job:queued, job:processing, job:done, job:failed
// Each event's data: { jobId, status, position?, resultId?, error?, attempts, lastError }
//
// Login: the browser connects with  io(url, { auth: { token } }).  Athletes can only
// watch their own jobs; verified coaches can watch any job.
const { Server } = require("socket.io");
const config = require("./config");
const db = require("./data");
const { verifyToken } = require("./services/auth");
const logger = require("./utils/logger");

let io = null;

function jobRoom(jobId) {
  return `job:${jobId}`;
}

// The data sent with every job event.
function jobEventData(job, extra = {}) {
  return {
    jobId: job.id,
    status: job.status,
    resultId: job.resultId || null,
    error: job.error || null,
    attempts: job.attempts || 0,          // > 1 means the job is being retried
    lastError: job.lastError || null,
    ...extra,
  };
}

function initSocket(httpServer) {
  io = new Server(httpServer, { cors: { origin: config.corsOrigin } });

  // Runs once per connection: refuse connections without a valid token.
  io.use((socket, next) => {
    try {
      socket.data.userId = verifyToken(socket.handshake.auth?.token).sub;
      next();
    } catch {
      next(new Error("not_logged_in"));
    }
  });

  io.on("connection", (socket) => {
    socket.on("job:subscribe", async (jobId) => {
      if (typeof jobId !== "string") return;
      try {
        const [job, user] = await Promise.all([db.getJob(jobId), db.getUser(socket.data.userId)]);
        if (!job || !user) return;
        const verifiedCoach = user.role === "coach" && user.coachVerification?.status === "verified";
        if (!verifiedCoach && user.athleteId !== job.athleteId) return; // not your job

        socket.join(jobRoom(jobId));
        // Send the current status straight away, in case the job changed
        // before the browser subscribed (e.g. it's already done).
        socket.emit(`job:${job.status}`, jobEventData(job));
      } catch (err) {
        logger.error("job:subscribe failed", { jobId, err });
      }
    });

    socket.on("job:unsubscribe", (jobId) => socket.leave(jobRoom(jobId)));
  });

  return io;
}

// Send an event to everyone watching this job.
function emitJobEvent(job, extra) {
  if (io) io.to(jobRoom(job.id)).emit(`job:${job.status}`, jobEventData(job, extra));
}

// A worker changed this job (we heard it through the queue events): read the
// latest version from MongoDB and send it.
async function emitJobUpdate(jobId) {
  const job = await db.getJob(jobId);
  if (job) emitJobEvent(job);
}

module.exports = { initSocket, emitJobEvent, emitJobUpdate };
