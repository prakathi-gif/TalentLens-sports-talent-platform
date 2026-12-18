// Runs ONLY a queue worker (no web server):  npm run worker
//
// Used when the API runs with RUN_WORKER_IN_API=false (Docker Compose does this).
// Splitting them means slow video analysis never slows down the API, and you can
// start more workers to process more videos at the same time.
const db = require("./data");
const logger = require("./utils/logger");
const { redis } = require("./redis");
const { connectServices, handleShutdown } = require("./lifecycle");
const { startWorker } = require("./queue/worker");

async function start() {
  await connectServices();
  const worker = startWorker();

  handleShutdown(async () => {
    await worker.close(); // waits for the current job to finish
    await db.disconnect();
    redis.disconnect();
    logger.info("Worker stopped cleanly");
  });
}

start();
