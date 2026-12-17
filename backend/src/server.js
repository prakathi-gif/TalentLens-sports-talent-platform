// Starts the HTTP server + Socket.io, and re-queues any jobs left unfinished last time.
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

server.listen(config.port, async () => {
  console.log(`TalentLens backend running on http://localhost:${config.port}`);
  console.log(`CV service expected at ${config.cvServiceUrl}`);
  await requeueUnfinishedJobs();
});
