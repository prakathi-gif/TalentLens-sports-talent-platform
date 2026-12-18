// Rate limiting (Stage 8): stop one user or computer from sending too many requests.
// Protects against password guessing, spam uploads and accidental request loops.
//
// The counters are kept in Redis, so the limits still hold when several backend
// instances run at the same time (each instance sees the same counts).
// Over the limit -> HTTP 429 "Too Many Requests" + a RateLimit header that says when to try again.
const { rateLimit, ipKeyGenerator, MINUTE, HOUR } = require("express-rate-limit");
const { RedisStore } = require("rate-limit-redis");
const config = require("../config");
const AppError = require("../utils/AppError");
const { redis } = require("../redis");

function makeLimiter(name, { message, ...options }) {
  return rateLimit({
    standardHeaders: "draft-8", // send "RateLimit" + "RateLimit-Policy" headers
    legacyHeaders: false,
    store: new RedisStore({
      prefix: `rate-limit:${name}:`,
      sendCommand: (command, ...args) => redis.call(command, ...args),
    }),
    // Use our normal { error, message } JSON response.
    handler: (req, res, next) => next(new AppError(429, "too_many_requests", message)),
    ...options,
  });
}

// Every /api request, per IP address. Docker's health checks don't count.
const apiLimiter = makeLimiter("api", {
  windowMs: 15 * MINUTE,
  limit: config.rateLimits.apiPer15Min,
  skip: (req) => req.path === "/health",
  message: "Too many requests. Please wait a few minutes and try again.",
});

// Log-in and sign-up: only FAILED attempts count, per IP address + email.
// 10 wrong passwords for one account -> wait 15 minutes (stops password guessing).
const authLimiter = makeLimiter("auth", {
  windowMs: 15 * MINUTE,
  limit: config.rateLimits.failedLoginsPer15Min,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `${ipKeyGenerator(req.ip)}:${String(req.body?.email || "").trim().toLowerCase()}`,
  message: "Too many failed attempts. Please wait 15 minutes and try again.",
});

// Video uploads, per athlete (needs requireAuth before it, for req.user).
const uploadLimiter = makeLimiter("upload", {
  windowMs: HOUR,
  limit: config.rateLimits.uploadsPerHour,
  keyGenerator: (req) => req.user.id,
  message: `You can upload up to ${config.rateLimits.uploadsPerHour} videos per hour. Please try again later.`,
});

module.exports = { apiLimiter, authLimiter, uploadLimiter };
