// End-to-end check of the backend. Needs BOTH servers running:
//   CV service (python main.py) and backend (npm run dev).
// Run:  npm run smoke
// It creates a test athlete, uploads two sample videos and checks every endpoint.
// (Stage 12 adds proper Jest + Supertest tests.)
const fs = require("fs");
const path = require("path");
const { io } = require("socket.io-client");

const BASE = process.env.BACKEND_URL || "http://localhost:5000";
const SAMPLES = path.join(__dirname, "..", "..", "cv-service", "samples");

let passed = 0;
function check(condition, label, extra) {
  if (!condition) {
    console.error(`FAIL: ${label}`, extra ?? "");
    process.exit(1);
  }
  passed++;
  console.log(`OK   ${label}`);
}

async function api(method, url, body) {
  const options = { method, headers: {} };
  if (body instanceof FormData) options.body = body;
  else if (body) {
    options.headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(body);
  }
  const res = await fetch(BASE + url, options);
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

async function uploadForm(file, athleteId, testType) {
  const form = new FormData();
  if (file) form.append("video", await fs.openAsBlob(file.path), file.name);
  if (athleteId) form.append("athleteId", athleteId);
  if (testType) form.append("testType", testType);
  return api("POST", "/api/uploads", form);
}

// Wait until a job sends job:done or job:failed over Socket.io; returns all its events.
function watchJob(socket, jobId, events) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timeout waiting for job ${jobId}`)), 5 * 60 * 1000);
    for (const name of ["job:queued", "job:processing", "job:done", "job:failed"]) {
      socket.on(name, (data) => {
        if (data.jobId !== jobId) return;
        events.push({ name, jobId, at: Date.now() });
        if (name === "job:done" || name === "job:failed") {
          clearTimeout(timer);
          resolve(data);
        }
      });
    }
    socket.emit("job:subscribe", jobId);
  });
}

async function main() {
  // --- basics ---
  let r;
  try {
    r = await api("GET", "/api/health");
  } catch {
    throw new Error(`Backend is not running at ${BASE}. Start it in another window with: npm run dev`);
  }
  if (r.body?.cvService?.status !== "ok") {
    throw new Error("Backend is running, but the CV service is not reachable. Start it with: python main.py (in cv-service)");
  }
  check(r.status === 200, "GET /api/health (backend + CV service running)");

  r = await api("GET", "/api/tests");
  check(r.status === 200 && r.body.length === 3, "GET /api/tests returns 3 tests");

  // --- athletes ---
  r = await api("POST", "/api/athletes", { name: "", age: 5, gender: "x" });
  check(r.status === 400 && r.body.details.length >= 4, "POST /api/athletes rejects bad input (400 + list of problems)");

  r = await api("POST", "/api/athletes", { name: "Smoke Test Athlete", age: 16, gender: "female", region: "Kerala", heightCm: 160 });
  check(r.status === 201 && r.body.id, "POST /api/athletes creates an athlete");
  const athlete = r.body;

  r = await api("PUT", `/api/athletes/${athlete.id}`, { region: "Tamil Nadu" });
  check(r.status === 200 && r.body.region === "Tamil Nadu" && r.body.age === 16, "PUT /api/athletes/:id updates one field");

  r = await api("GET", "/api/athletes/does-not-exist");
  check(r.status === 404 && r.body.error === "athlete_not_found", "GET /api/athletes/:id unknown id -> 404");

  // --- upload validation ---
  const txt = path.join(__dirname, "smoke-not-a-video.txt");
  fs.writeFileSync(txt, "hello");
  r = await uploadForm({ path: txt, name: "notes.txt" }, athlete.id, "situp");
  fs.rmSync(txt);
  check(r.status === 400 && r.body.error === "invalid_file_type", "POST /api/uploads rejects a .txt file");

  const situps = { path: path.join(SAMPLES, "situps.mp4"), name: "situps.mp4" };
  const pushups = { path: path.join(SAMPLES, "pushups.mp4"), name: "pushups.mp4" };
  r = await uploadForm(situps, athlete.id, "burpee");
  check(r.status === 400 && r.body.error === "invalid_test_type", "POST /api/uploads rejects an unknown test type");
  r = await uploadForm(situps, "no-such-athlete", "situp");
  check(r.status === 404, "POST /api/uploads rejects an unknown athlete");
  r = await uploadForm(null, athlete.id, "situp");
  check(r.status === 400 && r.body.error === "missing_video", "POST /api/uploads without a video -> 400");

  // --- two real uploads: the queue must process them one at a time ---
  const socket = io(BASE, { transports: ["websocket"] });
  await new Promise((resolve) => socket.on("connect", resolve));

  const up1 = await uploadForm(situps, athlete.id, "situp");
  const up2 = await uploadForm(pushups, athlete.id, "pushup");
  check(up1.status === 202 && up2.status === 202, "POST /api/uploads x2 -> 202 with job ids");
  check(up2.body.position === 2, `second job is queued behind the first (position ${up2.body.position})`);

  const events = [];
  console.log("     ...waiting for the CV service to analyse both videos (about 1 minute)");
  const [done1, done2] = await Promise.all([watchJob(socket, up1.body.jobId, events), watchJob(socket, up2.body.jobId, events)]);
  socket.close();
  check(done1.status === "done" && done2.status === "done", "Socket.io: both jobs sent job:done", { done1, done2 });

  const names = (jobId) => events.filter((e) => e.jobId === jobId).map((e) => e.name);
  check(names(up1.body.jobId).includes("job:processing"), "Socket.io: job:processing event received");
  const job1Done = events.find((e) => e.jobId === up1.body.jobId && e.name === "job:done").at;
  const job2Start = events.find((e) => e.jobId === up2.body.jobId && e.name === "job:processing").at;
  check(job2Start >= job1Done, "queue processed one job at a time (job 2 started after job 1 finished)");

  // --- job + result ---
  r = await api("GET", `/api/jobs/${up1.body.jobId}`);
  check(r.status === 200 && r.body.status === "done" && r.body.resultId, "GET /api/jobs/:id shows done + resultId");

  r = await api("GET", `/api/results/${r.body.resultId}`);
  const result = r.body;
  check(r.status === 200 && result.status === "ok" && result.repCount === 2, `GET /api/results/:id: ${result.repCount} sit-ups`);
  check(result.ageGroup === "14-17" && Number.isInteger(result.percentile),
    `percentile calculated: score ${result.score} -> percentile ${result.percentile} (female, ${result.ageGroup})`);
  check(result.region === "Tamil Nadu", "result keeps the athlete's region at test time");

  const video = await fetch(BASE + result.annotatedVideoUrl);
  check(video.status === 200 && video.headers.get("content-type") === "video/mp4", "annotated video is served by the backend");
  const original = await fetch(BASE + result.originalVideoUrl);
  check(original.status === 200, "original video is served by the backend");

  r = await api("GET", `/api/athletes/${athlete.id}/results`);
  check(r.status === 200 && r.body.length === 2, "GET /api/athletes/:id/results (history) has 2 results");

  // --- leaderboard ---
  r = await api("GET", "/api/leaderboard?testType=situp&gender=female&region=tamil%20nadu");
  check(r.status === 200 && r.body.entries.some((e) => e.athleteId === athlete.id), "GET /api/leaderboard with filters includes the athlete");
  r = await api("GET", "/api/leaderboard?testType=situp&ageGroup=99-100");
  check(r.status === 400 && r.body.error === "invalid_age_group", "GET /api/leaderboard rejects a bad ageGroup");
  r = await api("GET", "/api/leaderboard");
  check(r.status === 400 && r.body.error === "invalid_test_type", "GET /api/leaderboard requires testType");

  // --- badges + analytics (Stage 6) ---
  r = await api("GET", `/api/athletes/${athlete.id}/badges`);
  const firstTest = r.body.find((b) => b.id === "first_test");
  check(r.status === 200 && r.body.length === 6 && firstTest.earned, "GET /api/athletes/:id/badges: 'First Test' earned");

  r = await api("GET", "/api/age-groups");
  check(r.status === 200 && r.body.some((g) => g.id === "14-17"), "GET /api/age-groups lists the age groups");

  r = await api("GET", "/api/analytics?testType=situp&gender=female&ageGroup=14-17");
  check(
    r.status === 200 && r.body.summary.athletesTested >= 1 && r.body.byRegion.some((g) => g.region === "Tamil Nadu") && r.body.distribution.length > 0,
    "GET /api/analytics returns summary, regions and distribution"
  );
  r = await api("GET", "/api/analytics?testType=situp&gender=robot");
  check(r.status === 400 && r.body.error === "invalid_gender", "GET /api/analytics rejects a bad gender");

  // --- shortlist ---
  r = await api("POST", "/api/shortlist", { coachId: "smoke-coach", athleteId: athlete.id, note: "Strong core" });
  check(r.status === 201, "POST /api/shortlist adds the athlete");
  const entryId = r.body.id;
  r = await api("POST", "/api/shortlist", { coachId: "smoke-coach", athleteId: athlete.id });
  check(r.status === 409, "POST /api/shortlist twice -> 409 already shortlisted");
  r = await api("GET", "/api/shortlist?coachId=smoke-coach");
  check(r.status === 200 && r.body[0].athlete.name === "Smoke Test Athlete", "GET /api/shortlist lists it with athlete details");
  r = await api("DELETE", `/api/shortlist/${entryId}`);
  check(r.status === 204, "DELETE /api/shortlist/:id removes it");

  console.log(`\nAll ${passed} checks passed.`);
}

main().catch((err) => {
  console.error("FAIL:", err.message);
  process.exit(1);
});
