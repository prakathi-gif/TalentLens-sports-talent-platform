// The Express app: middleware + routes. (server.js starts it; tests can import it directly.)
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const config = require("./config");
const cvClient = require("./services/cvClient");
const { queueSize } = require("./queue/jobQueue");
const db = require("./data");
const authRouter = require("./routes/auth");
const athletesRouter = require("./routes/athletes");
const uploadsRouter = require("./routes/uploads");
const { jobsRouter, resultsRouter } = require("./routes/jobsAndResults");
const { leaderboardRouter, shortlistRouter, analyticsRouter } = require("./routes/coach");
const reviewsRouter = require("./routes/reviews");
const coachVerificationRouter = require("./routes/coachVerification");
const challengesRouter = require("./routes/challenges");
const benchmarks = require("./data/benchmarks.json");
const { errorHandler, notFound } = require("./middleware/errorHandler");
const { requestLogger } = require("./middleware/requestLogger");
const { apiLimiter } = require("./middleware/rateLimits");
const { isRedisReady } = require("./redis");

const app = express();
app.set("trust proxy", config.trustProxy); // so req.ip is the visitor, not the proxy (see config)

app.use(requestLogger); // first, so every request (even failed ones) is logged with an id
// Stage 11: safe HTTP headers (no MIME sniffing, no framing, HSTS...). This server only
// sends JSON and videos, so the "cross-origin" rule is relaxed for the videos: the
// website (another address) must be allowed to play them.
app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
app.use(cors({ origin: config.corsOrigin, exposedHeaders: ["X-Request-Id", "RateLimit", "RateLimit-Policy"] }));
app.use(express.json({ limit: "100kb" }));
app.use("/api", apiLimiter);

// Annotated videos, e.g. /media/annotated/<jobId>.mp4. (Original uploads are NOT served.)
// A <video> tag can't send a login token, so these are public to anyone who knows the
// random file name. Online (CLOUDINARY_URL set) they are Cloudinary links instead.
app.use("/media/annotated", express.static(config.annotatedDir));

app.get("/api/health", async (req, res) => {
  const redisOk = isRedisReady();
  res.json({
    status: "ok",
    database: db.isConnected() ? "connected" : "disconnected",
    redis: redisOk ? "connected" : "disconnected",
    queueSize: redisOk ? await queueSize() : null,
    cvService: await cvClient.checkHealth(),
  });
});

app.get("/api/tests", (req, res) => res.json(config.tests));
app.get("/api/age-groups", (req, res) => res.json(benchmarks.ageGroups));

app.use("/api/auth", authRouter);
app.use("/api/athletes", athletesRouter);
app.use("/api/uploads", uploadsRouter);
app.use("/api/jobs", jobsRouter);
app.use("/api/results", resultsRouter);
app.use("/api/leaderboard", leaderboardRouter);
app.use("/api/shortlist", shortlistRouter);
app.use("/api/analytics", analyticsRouter);
app.use("/api/reviews", reviewsRouter);
app.use("/api/coach/verification", coachVerificationRouter);
app.use("/api/challenges", challengesRouter);

app.use(notFound);
app.use(errorHandler);

module.exports = app;
