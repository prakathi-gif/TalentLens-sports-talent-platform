// Redis connections (Stage 8).
//
// Redis is a very fast in-memory database. We use it for two things:
//   1. the BullMQ job queue (jobs survive a backend restart, and several workers can share them)
//   2. rate-limit counters (shared by every backend instance)
const { Redis } = require("ioredis");
const config = require("./config");
const logger = require("./utils/logger");

// Hide the password if the address has one (e.g. Upstash: rediss://default:password@...)
const safeRedisUrl = config.redisUrl.replace(/\/\/[^@/]+@/, "//***@");

// BullMQ makes its own connections from these options.
// maxRetriesPerRequest: null = wait for Redis to come back instead of failing (BullMQ needs this).
const bullConnection = { url: config.redisUrl, maxRetriesPerRequest: null };

// One shared connection for everything else (rate limits, health check).
// lazyConnect: don't connect until it's first used, so scripts that never use Redis don't need it.
const redis = new Redis(config.redisUrl, { maxRetriesPerRequest: null, lazyConnect: true });

// ioredis keeps retrying while Redis is down; log that at most every 30 s.
let lastErrorLog = 0;
redis.on("error", (err) => {
  if (Date.now() - lastErrorLog < 30000) return;
  lastErrorLog = Date.now();
  logger.warn("Redis connection problem", { redis: safeRedisUrl, error: err.message });
});

// Used at startup: fail fast with a clear message if Redis isn't running.
async function checkRedis(timeoutMs = 5000) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`no answer within ${timeoutMs / 1000} s`)), timeoutMs);
  });
  try {
    return await Promise.race([redis.ping(), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

function isRedisReady() {
  return redis.status === "ready";
}

module.exports = { redis, bullConnection, checkRedis, isRedisReady, safeRedisUrl };
