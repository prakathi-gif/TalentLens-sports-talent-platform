// Starts the API: connects to MongoDB + Redis, starts the HTTP server + Socket.io,
// and (unless RUN_WORKER_IN_API=false) a queue worker in the same process.
const http = require("http");
const config = require("./config");
const app = require("./app");
const db = require("./data");
const logger = require("./utils/logger");
const { redis } = require("./redis");
const { connectServices, handleShutdown } = require("./lifecycle");
const { initSocket, emitJobUpdate } = require("./socket");
const { queue, addJob, watchQueueEvents } = require("./queue/jobQueue");
const { startWorker } = require("./queue/worker");

// Jobs stay in Redis across restarts, so normally there is nothing to do here.
// This only matters if Redis lost its data: then MongoDB still knows about
// unfinished jobs and we put them back. (Adding a job that already exists does nothing.)
async function requeueUnfinishedJobs() {
  const jobs = await db.listUnfinishedJobs();
  for (const job of jobs) await addJob(job.id);
  if (jobs.length) logger.info("Checked unfinished jobs are in the queue", { count: jobs.length });
}

async function start() {
  if (!config.auth.jwtSecret) {
    logger.error("JWT_SECRET is not set. Copy backend\\.env.example to backend\\.env and set it (see the comment there).");
    process.exit(1);
  }
  await connectServices();

  const server = http.createServer(app);
  const io = initSocket(server);
  const worker = config.queue.runWorkerInApi ? startWorker() : null;

  // Whenever any worker changes a job, send the new status to the browser.
  const queueEvents = watchQueueEvents((jobId) =>
    emitJobUpdate(jobId).catch((err) => logger.error("Could not send job update", { jobId, err }))
  );

  server.listen(config.port, async () => {
    logger.info(`TalentLens backend running on http://localhost:${config.port}`);
    logger.info(`CV service expected at ${config.cvServiceUrl}`);
    if (!worker) logger.info("No worker in this process (RUN_WORKER_IN_API=false): run `npm run worker` too.");
    await requeueUnfinishedJobs();
  });

  handleShutdown(async () => {
    await new Promise((resolve) => io.close(() => resolve())); // closes Socket.io AND the HTTP server
    if (worker) await worker.close(); // waits for the current job to finish
    await queueEvents.close();
    await queue.close();
    await db.disconnect();
    redis.disconnect();
    logger.info("Stopped cleanly");
  });
}

start();
