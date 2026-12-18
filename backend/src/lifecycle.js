// Startup checks and clean shutdown, shared by server.js (API) and worker.js (worker only).
const config = require("./config");
const db = require("./data");
const logger = require("./utils/logger");
const { checkRedis, safeRedisUrl } = require("./redis");

// Connect to MongoDB and Redis. If either is missing, stop with a clear message
// instead of starting half-working.
async function connectServices() {
  try {
    await db.connect();
  } catch (err) {
    // Hide the password if the address has one (Atlas: mongodb+srv://user:password@...)
    const safeUri = config.mongoUri.replace(/\/\/[^@/]+@/, "//***@");
    logger.error(`Cannot connect to MongoDB at ${safeUri}. Is MongoDB running?`, { error: err.message });
    process.exit(1);
  }
  logger.info("Connected to MongoDB");

  try {
    await checkRedis();
  } catch (err) {
    logger.error(`Cannot connect to Redis at ${safeRedisUrl}. Is it running? (docker start talentlens-redis)`, { error: err.message });
    process.exit(1);
  }
  logger.info("Connected to Redis");
}

// On Ctrl+C or `docker stop` (SIGINT / SIGTERM): stop taking new work, let the
// current work finish, close connections, then exit. A job that is cut off is
// picked up again by BullMQ, so nothing is lost.
function handleShutdown(cleanup) {
  let stopping = false;
  async function shutdown(signal) {
    if (stopping) return;
    stopping = true;
    logger.info(`${signal} received, shutting down...`);
    // If something hangs, exit anyway after 10 s.
    setTimeout(() => process.exit(1), 10000).unref();
    try {
      await cleanup();
      process.exit(0);
    } catch (err) {
      logger.error("Error while shutting down", { err });
      process.exit(1);
    }
  }
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));

  // A promise error nobody caught, or an exception outside a route, is a bug.
  // Log it and exit; Docker (restart: unless-stopped) or `node --watch` starts us again
  // in a clean state, which is safer than running on in an unknown state.
  process.on("unhandledRejection", (err) => {
    logger.error("Unhandled promise rejection", { err });
    process.exit(1);
  });
  process.on("uncaughtException", (err) => {
    logger.error("Uncaught exception", { err });
    process.exit(1);
  });
}

module.exports = { connectServices, handleShutdown };
