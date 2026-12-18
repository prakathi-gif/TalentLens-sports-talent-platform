// Connects to MongoDB, starts the HTTP server + Socket.io, and re-queues any jobs left unfinished last time.
const http = require("http");
const config = require("./config");
const app = require("./app");
const db = require("./data");
const { initSocket } = require("./socket");
const { addJob } = require("./queue/jobQueue");

const server = http.createServer(app);
initSocket(server);

async function requeueUnfinishedJobs() {
  // The in-memory queue is empty after a restart, so pick up jobs that never finished.
  const jobs = await db.listUnfinishedJobs();
  for (const job of jobs) {
    await db.updateJob(job.id, { status: "queued" });
    addJob(job.id);
  }
  if (jobs.length) console.log(`Re-queued ${jobs.length} unfinished job(s).`);
}

async function start() {
  if (!config.auth.jwtSecret) {
    console.error("JWT_SECRET is not set. Copy backend\\.env.example to backend\\.env and set it (see the comment there).");
    process.exit(1);
  }

  try {
    await db.connect();
  } catch (err) {
    // Hide the password if the address has one (Atlas: mongodb+srv://user:password@...)
    const safeUri = config.mongoUri.replace(/\/\/[^@/]+@/, "//***@");
    console.error(`Cannot connect to MongoDB at ${safeUri}. Is MongoDB running?`);
    console.error(`(${err.message})`);
    process.exit(1);
  }
  console.log("Connected to MongoDB");

  server.listen(config.port, async () => {
    console.log(`TalentLens backend running on http://localhost:${config.port}`);
    console.log(`CV service expected at ${config.cvServiceUrl}`);
    await requeueUnfinishedJobs();
  });
}

start();
