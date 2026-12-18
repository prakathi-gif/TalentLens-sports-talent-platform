// The Express app: middleware + routes. (server.js starts it; tests can import it directly.)
const express = require("express");
const cors = require("cors");
const config = require("./config");
const cvClient = require("./services/cvClient");
const { queueSize } = require("./queue/jobQueue");
const db = require("./data");
const authRouter = require("./routes/auth");
const athletesRouter = require("./routes/athletes");
const uploadsRouter = require("./routes/uploads");
const { jobsRouter, resultsRouter } = require("./routes/jobsAndResults");
const { leaderboardRouter, shortlistRouter, analyticsRouter } = require("./routes/coach");
const benchmarks = require("./data/benchmarks.json");
const { errorHandler, notFound } = require("./middleware/errorHandler");

const app = express();

app.use(cors({ origin: config.corsOrigin }));
app.use(express.json({ limit: "100kb" }));

// Simple request log: "POST /api/uploads 202 35ms"
app.use((req, res, next) => {
  const start = Date.now();
  res.on("finish", () => console.log(`${req.method} ${req.originalUrl} ${res.statusCode} ${Date.now() - start}ms`));
  next();
});

// Annotated videos, e.g. /media/annotated/<jobId>.mp4. (Original uploads are NOT served.)
// A <video> tag can't send a login token, so these are public to anyone who knows the
// random file name. Stage 11 moves videos to cloud storage.
app.use("/media/annotated", express.static(config.annotatedDir));

app.get("/api/health", async (req, res) => {
  res.json({ status: "ok", database: db.isConnected() ? "connected" : "disconnected", queueSize: queueSize(), cvService: await cvClient.checkHealth() });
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

app.use(notFound);
app.use(errorHandler);

module.exports = app;
