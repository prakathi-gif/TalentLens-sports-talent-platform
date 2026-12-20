// End-to-end check of the backend. Needs MongoDB, Redis, the CV service (python main.py)
// and the backend (npm run dev) running.
// Run:  npm run smoke
// It signs up test users, creates an athlete, uploads two sample videos and checks
// every endpoint, including who is allowed to see what.
// (Stage 12 adds proper Jest + Supertest tests.)
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { io } = require("socket.io-client");
const config = require("../src/config");
const db = require("../src/data");
// The admin's "approve coach" step (npm run coaches -- approve) needs the database directly.
const { decideCoach } = require("../src/services/coachVerification");

const BASE = process.env.BACKEND_URL || "http://localhost:5000";
const SAMPLES = path.join(__dirname, "..", "..", "cv-service", "samples");
const RUN = Date.now(); // makes the test emails unique on every run

// A copy of a sample video with a few random bytes added at the end. Video players ignore
// them, but the file's fingerprint changes, so the Stage 10 duplicate check doesn't flag
// this run's uploads just because an earlier run uploaded the same sample.
const tempFiles = [];
function uniqueCopy(name) {
  const copy = path.join(os.tmpdir(), `smoke-${RUN}-${name}`);
  fs.copyFileSync(path.join(SAMPLES, name), copy);
  fs.appendFileSync(copy, crypto.randomBytes(32));
  tempFiles.push(copy);
  return { path: copy, name };
}

let passed = 0;
function check(condition, label, extra) {
  if (!condition) {
    console.error(`FAIL: ${label}`, extra ?? "");
    tempFiles.forEach((f) => fs.rmSync(f, { force: true }));
    process.exit(1);
  }
  passed++;
  console.log(`OK   ${label}`);
}

async function api(method, url, body, token) {
  const options = { method, headers: {} };
  if (token) options.headers.Authorization = `Bearer ${token}`;
  if (body instanceof FormData) options.body = body;
  else if (body) {
    options.headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(body);
  }
  const res = await fetch(BASE + url, options);
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null, headers: res.headers };
}

async function uploadForm(file, testType, token, extra = {}) {
  const form = new FormData();
  if (file) form.append("video", await fs.openAsBlob(file.path), file.name);
  if (testType) form.append("testType", testType);
  for (const [key, value] of Object.entries(extra)) form.append(key, value);
  return api("POST", "/api/uploads", form, token);
}

function register(name, role, extra = {}) {
  const email = `${name.toLowerCase().replace(/\s+/g, ".")}.${RUN}@example.com`;
  return api("POST", "/api/auth/register", { name, email, password: "smoke-pass-123", role, ...extra });
}

// No SMTP_HOST in the test: emails are saved in storage/dev-outbox. Read the link code from the newest one.
function linkCodeSentTo(email) {
  const file = fs.readdirSync(config.devOutboxDir).filter((f) => f.includes(email)).sort().pop();
  return file && /token=([a-f0-9]+)/.exec(fs.readFileSync(path.join(config.devOutboxDir, file), "utf8"))?.[1];
}

// A coach sends their verification details. fake = a text file pretending to be a photo.
const TINY_PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");
function sendCoachId(token, { idNumber = "SAI-TN-2024-118", fake = false, noFile = false } = {}) {
  const form = new FormData();
  form.append("organisation", "SAI Training Centre, Chennai");
  form.append("position", "Athletics coach");
  form.append("idNumber", idNumber);
  if (!noFile) form.append("document", new Blob([fake ? Buffer.from("not a picture") : TINY_PNG]), "coach-id.png");
  return api("POST", "/api/coach/verification", form, token);
}

// Connect to Socket.io with a token. Resolves to the socket, or rejects with the error.
function connectSocket(token) {
  return new Promise((resolve, reject) => {
    const socket = io(BASE, { transports: ["websocket"], auth: { token }, reconnection: false });
    socket.on("connect", () => resolve(socket));
    socket.on("connect_error", (err) => {
      socket.close();
      reject(err);
    });
  });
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
  await db.connect(); // same database as the backend (MONGODB_URI)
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
  check(r.status === 200 && r.body.database === "connected" && r.body.redis === "connected",
    "GET /api/health (backend + MongoDB + Redis + CV service running)");

  r = await api("GET", "/api/tests");
  check(r.status === 200 && r.body.length === 4, "GET /api/tests returns 4 tests (no login needed)");
  check(r.headers.get("ratelimit-policy") && r.headers.get("x-request-id"), "responses have RateLimit + X-Request-Id headers");

  r = await api("GET", "/api/nothing-here");
  check(r.status === 404 && r.body.requestId === r.headers.get("x-request-id"), "error responses include the request id");

  // --- sign up + log in ---
  r = await api("POST", "/api/auth/register", { name: "", email: "not-an-email", password: "short", role: "admin" });
  check(r.status === 400 && r.body.details.length === 4, "register rejects bad input (400 + list of problems)");

  r = await register("Smoke Athlete", "athlete");
  check(r.status === 201 && r.body.token && r.body.user.role === "athlete", "register an athlete -> token + user");
  check(r.body.user.passwordHash === undefined, "the password hash is never sent back");
  const athleteEmail = r.body.user.email;
  let athleteToken = r.body.token;

  r = await register("Smoke Athlete", "athlete");
  check(r.status === 409 && r.body.error === "email_taken", "register the same email twice -> 409");

  // --- coach sign-up + ID verification (no invite code) ---
  r = await register("Smoke Coach", "coach");
  check(r.status === 201 && r.body.user.role === "coach" && r.body.user.coachStatus === "unsubmitted",
    "coach sign-up needs no invite code -> 201, status 'unsubmitted'");
  const coachToken = r.body.token;
  const coachEmail = r.body.user.email;

  r = await api("GET", "/api/leaderboard?testType=situp", null, coachToken);
  check(r.status === 403 && r.body.error === "coach_not_verified", "an unverified coach can't see the leaderboard -> 403");
  r = await api("GET", "/api/athletes", null, coachToken);
  check(r.status === 403 && r.body.error === "coach_not_verified", "...or the athlete list -> 403");

  r = await sendCoachId(coachToken, { idNumber: "", noFile: true });
  check(r.status === 400 && r.body.details.length === 2, "verification without an ID number and ID photo -> 400");
  r = await sendCoachId(coachToken, { fake: true });
  check(r.status === 400 && r.body.details.some((d) => d.includes("real JPG")), "a fake 'photo' (text renamed to .png) is refused");
  r = await sendCoachId(coachToken);
  check(r.status === 200 && r.body.status === "pending" && r.body.idNumber === "SAI-TN-2024-118",
    "the coach sends organisation, ID number and ID photo -> 'pending'");
  r = await api("GET", "/api/leaderboard?testType=situp", null, coachToken);
  check(r.status === 403, "still no athlete data while waiting for the admin");

  await decideCoach(coachEmail, "approve");
  r = await api("GET", "/api/auth/me", null, coachToken);
  check(r.body.user.coachStatus === "verified", "after the admin approves it (npm run coaches -- approve) the coach is verified");
  r = await sendCoachId(coachToken);
  check(r.status === 409 && r.body.error === "already_verified", "a verified coach can't send another ID -> 409");

  // --- automatic coach check: a link sent to an official email ---
  r = await register("Email Coach", "coach");
  const emailCoachToken = r.body.token;
  r = await api("POST", "/api/coach/verification/email", { workEmail: "someone@example.com" }, emailCoachToken);
  check(r.status === 400 && r.body.error === "not_official_email", "an email that isn't official (@example.com) -> 400");
  const workEmail = `coach.${RUN}@sai.gov.in`;
  r = await api("POST", "/api/coach/verification/email", { workEmail }, emailCoachToken);
  check(r.status === 200 && r.body.emailLinkSentTo === workEmail && r.body.status === "unsubmitted",
    "an official email (@sai.gov.in) -> a link is emailed, not verified yet");
  const token = linkCodeSentTo(workEmail);
  check(Boolean(token), "the email contains the one-time link");
  r = await api("POST", "/api/coach/verification/email/confirm", { token: "0".repeat(64) });
  check(r.status === 400 && r.body.error === "invalid_link", "a made-up link code -> 400");
  r = await api("POST", "/api/coach/verification/email/confirm", { token });   // no login needed
  check(r.status === 200 && r.body.status === "verified", "clicking the link -> verified at once (no admin)");
  r = await api("GET", "/api/leaderboard?testType=situp", null, emailCoachToken);
  check(r.status === 200, "...and the coach can see the leaderboard");
  r = await api("POST", "/api/coach/verification/email/confirm", { token });
  check(r.status === 400 && r.body.error === "invalid_link", "the same link can't be used twice -> 400");
  r = await register("Copy Coach", "coach");
  r = await api("POST", "/api/coach/verification/email", { workEmail }, r.body.token);
  check(r.status === 409 && r.body.error === "email_in_use", "another account can't reuse the same official email -> 409");

  // A coach who signs up WITH an official email gets the link at once (no need to type it again).
  const signupEmail = `ravi.${RUN}@lnipe.edu.in`;
  r = await api("POST", "/api/auth/register", { name: "Ravi", email: signupEmail, password: "smoke-pass-123", role: "coach" });
  check(r.status === 201 && r.body.emailLinkSentTo === signupEmail, "coach signs up with an official email -> link emailed straight away");
  const signupToken = r.body.token;
  r = await api("POST", "/api/coach/verification/email/confirm", { token: linkCodeSentTo(signupEmail) });
  check(r.status === 200 && r.body.status === "verified", "...click it -> verified (sports organisation email)");
  r = await api("GET", "/api/leaderboard?testType=situp", null, signupToken);
  check(r.status === 200, "...and sees the leaderboard");
  r = await register("Gmail Coach", "coach");
  check(r.status === 201 && r.body.emailLinkSentTo === null, "a coach signing up with a normal email gets no link (sends an ID instead)");

  // Government email (@sdat.tn.gov.in, a state one): also verified at once by the link.
  r = await register("Gov Coach", "coach");
  const govCoachToken = r.body.token;
  const govCoachEmail = r.body.user.email;
  const govEmail = `coach.${RUN}@sdat.tn.gov.in`;
  r = await api("POST", "/api/coach/verification/email", { workEmail: govEmail }, govCoachToken);
  check(r.status === 200 && r.body.emailLinkSentTo === govEmail, "a state government email (@sdat.tn.gov.in) is accepted -> link sent");
  r = await api("POST", "/api/coach/verification/email/confirm", { token: linkCodeSentTo(govEmail) });
  check(r.status === 200 && r.body.status === "verified" && r.body.level === "government",
    "clicking the link -> verified at once (government email, no admin step)");
  r = await api("GET", "/api/coach/verification", null, govCoachToken);
  check(r.body.method === "government_email" && r.body.confirmedEmail === govEmail, "...recorded as 'government email'");
  r = await api("GET", "/api/leaderboard?testType=situp", null, govCoachToken);
  check(r.status === 200, "...and sees the leaderboard");
  await decideCoach(govCoachEmail, "reject", "Not a coach");
  r = await api("GET", "/api/leaderboard?testType=situp", null, govCoachToken);
  check(r.status === 403, "the admin can still switch a wrong one off (reject) -> 403");

  r = await api("POST", "/api/auth/login", { email: athleteEmail, password: "wrong-password" });
  check(r.status === 401 && r.body.error === "invalid_credentials", "login with a wrong password -> 401");
  r = await api("POST", "/api/auth/login", { email: athleteEmail.toUpperCase(), password: "smoke-pass-123" });
  check(r.status === 200 && r.body.token, "login works (email is not case-sensitive)");
  athleteToken = r.body.token;

  r = await api("GET", "/api/auth/me", null, athleteToken);
  check(r.status === 200 && r.body.user.email === athleteEmail, "GET /api/auth/me with the token");

  // Rate limit: too many wrong passwords for one account -> 429 (other accounts are not affected).
  const target = `rate-limit-test.${RUN}@example.com`;
  for (let i = 0; i < config.rateLimits.failedLoginsPer15Min; i++) {
    await api("POST", "/api/auth/login", { email: target, password: "wrong-password" });
  }
  r = await api("POST", "/api/auth/login", { email: target, password: "wrong-password" });
  check(r.status === 429 && r.body.error === "too_many_requests",
    `after ${config.rateLimits.failedLoginsPer15Min} failed log-ins the next one gets 429 Too Many Requests`);
  r = await api("POST", "/api/auth/login", { email: athleteEmail, password: "smoke-pass-123" });
  check(r.status === 200, "...while a different account can still log in");
  r = await api("GET", "/api/auth/me");
  check(r.status === 401 && r.body.error === "not_logged_in", "GET /api/auth/me without a token -> 401");
  r = await api("GET", "/api/auth/me", null, athleteToken.slice(0, -2) + "xx");
  check(r.status === 401 && r.body.error === "invalid_token", "a changed (forged) token -> 401");

  // --- athlete profile ---
  const profile = { name: "Smoke Test Athlete", age: 16, gender: "female", region: "Kerala", heightCm: 160 };
  r = await api("POST", "/api/athletes", profile);
  check(r.status === 401, "POST /api/athletes without login -> 401");
  r = await api("POST", "/api/athletes", profile, coachToken);
  check(r.status === 403, "a coach can't create an athlete profile -> 403");
  r = await api("POST", "/api/athletes", { name: "", age: 5, gender: "x" }, athleteToken);
  check(r.status === 400 && r.body.details.length >= 4, "POST /api/athletes rejects bad input (400 + list of problems)");

  r = await api("POST", "/api/athletes", profile, athleteToken);
  check(r.status === 201 && r.body.id, "POST /api/athletes creates MY profile");
  const athlete = r.body;
  r = await api("GET", "/api/auth/me", null, athleteToken);
  check(r.body.user.athleteId === athlete.id, "the account is now linked to the profile");
  r = await api("POST", "/api/athletes", profile, athleteToken);
  check(r.status === 409 && r.body.error === "profile_exists", "a second profile -> 409");

  r = await api("PUT", `/api/athletes/${athlete.id}`, { region: "Tamil Nadu" }, athleteToken);
  check(r.status === 200 && r.body.region === "Tamil Nadu" && r.body.age === 16, "PUT /api/athletes/:id updates one field");

  r = await api("GET", "/api/athletes/does-not-exist", null, coachToken);
  check(r.status === 404 && r.body.error === "athlete_not_found", "GET /api/athletes/:id unknown id -> 404");

  // A second athlete (no profile yet) must not see the first athlete's data.
  r = await register("Other Athlete", "athlete");
  const otherToken = r.body.token;
  r = await api("GET", `/api/athletes/${athlete.id}`, null, otherToken);
  check(r.status === 403, "another athlete can't view this athlete -> 403");
  r = await api("PUT", `/api/athletes/${athlete.id}`, { region: "Goa" }, otherToken);
  check(r.status === 403, "another athlete can't edit this athlete -> 403");

  // --- upload validation ---
  const situps = uniqueCopy("situps.mp4");
  const pushups = uniqueCopy("pushups.mp4");

  r = await uploadForm(situps, "situp");
  check(r.status === 401, "POST /api/uploads without login -> 401");
  r = await uploadForm(situps, "situp", otherToken);
  check(r.status === 400 && r.body.error === "profile_required", "upload before creating a profile -> 400");

  const txt = path.join(__dirname, "smoke-not-a-video.txt");
  fs.writeFileSync(txt, "hello");
  r = await uploadForm({ path: txt, name: "notes.txt" }, "situp", athleteToken);
  fs.rmSync(txt);
  check(r.status === 400 && r.body.error === "invalid_file_type", "POST /api/uploads rejects a .txt file");
  r = await uploadForm(situps, "burpee", athleteToken);
  check(r.status === 400 && r.body.error === "invalid_test_type", "POST /api/uploads rejects an unknown test type");
  r = await uploadForm(null, "situp", athleteToken);
  check(r.status === 400 && r.body.error === "missing_video", "POST /api/uploads without a video -> 400");

  // --- Socket.io needs a token ---
  const refused = await connectSocket(undefined).then((s) => (s.close(), null), (err) => err);
  check(refused?.message === "not_logged_in", "Socket.io refuses a connection without a token");
  const socket = await connectSocket(athleteToken);

  // --- two real uploads: the queue must process them one at a time ---
  const up1 = await uploadForm(situps, "situp", athleteToken);
  const up2 = await uploadForm(pushups, "pushup", athleteToken);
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
  r = await api("GET", `/api/jobs/${up1.body.jobId}`, null, athleteToken);
  check(r.status === 200 && r.body.status === "done" && r.body.resultId, "GET /api/jobs/:id shows done + resultId");
  const resultId = r.body.resultId;

  r = await api("GET", `/api/results/${resultId}`, null, athleteToken);
  const result = r.body;
  check(r.status === 200 && result.status === "ok" && result.repCount === 2, `GET /api/results/:id: ${result.repCount} sit-ups`);
  check(result.ageGroup === "14-17" && Number.isInteger(result.percentile),
    `percentile calculated: score ${result.score} -> percentile ${result.percentile} (female, ${result.ageGroup})`);
  check(result.region === "Tamil Nadu", "result keeps the athlete's region at test time");
  check(result.review?.status === "none", "a normal video is not flagged for review", result.review);

  r = await api("GET", `/api/results/${resultId}`, null, otherToken);
  check(r.status === 403, "another athlete can't open this result -> 403");
  r = await api("GET", `/api/results/${resultId}`, null, coachToken);
  check(r.status === 200 && r.body.athlete.name === "Smoke Test Athlete", "a coach can open the result");

  const video = await fetch(BASE + result.annotatedVideoUrl);
  check(video.status === 200 && video.headers.get("content-type") === "video/mp4", "annotated video is served by the backend");
  const original = await fetch(BASE + result.originalVideoUrl);
  check(original.status === 404, "the original upload is NOT served publicly");

  r = await api("GET", `/api/athletes/${athlete.id}/results`, null, athleteToken);
  check(r.status === 200 && r.body.length === 2, "GET /api/athletes/:id/results (history) has 2 results");

  // --- leaderboard (coaches only) ---
  r = await api("GET", "/api/leaderboard?testType=situp", null, athleteToken);
  check(r.status === 403, "an athlete can't open the leaderboard -> 403");
  r = await api("GET", "/api/leaderboard?testType=situp&gender=female&region=tamil%20nadu", null, coachToken);
  check(r.status === 200 && r.body.entries.some((e) => e.athleteId === athlete.id), "GET /api/leaderboard with filters includes the athlete");
  r = await api("GET", "/api/leaderboard?testType=situp&ageGroup=99-100", null, coachToken);
  check(r.status === 400 && r.body.error === "invalid_age_group", "GET /api/leaderboard rejects a bad ageGroup");
  r = await api("GET", "/api/leaderboard", null, coachToken);
  check(r.status === 400 && r.body.error === "invalid_test_type", "GET /api/leaderboard requires testType");

  // --- badges + analytics ---
  r = await api("GET", `/api/athletes/${athlete.id}/badges`, null, athleteToken);
  const firstTest = r.body.find((b) => b.id === "first_test");
  check(r.status === 200 && r.body.length === 7 && firstTest.earned, "GET /api/athletes/:id/badges: 'First Test' earned");

  r = await api("GET", "/api/age-groups");
  check(r.status === 200 && r.body.some((g) => g.id === "14-17"), "GET /api/age-groups lists the age groups");

  r = await api("GET", "/api/analytics?testType=situp&gender=female&ageGroup=14-17", null, coachToken);
  check(
    r.status === 200 && r.body.summary.athletesTested >= 1 && r.body.byRegion.some((g) => g.region === "Tamil Nadu") && r.body.distribution.length > 0,
    "GET /api/analytics returns summary, regions and distribution"
  );
  r = await api("GET", "/api/analytics?testType=situp&gender=robot", null, coachToken);
  check(r.status === 400 && r.body.error === "invalid_gender", "GET /api/analytics rejects a bad gender");

  // --- shortlist (each coach has their own) ---
  r = await api("POST", "/api/shortlist", { athleteId: athlete.id, note: "Strong core" }, coachToken);
  check(r.status === 201, "POST /api/shortlist adds the athlete");
  const entryId = r.body.id;
  r = await api("POST", "/api/shortlist", { athleteId: athlete.id }, coachToken);
  check(r.status === 409, "POST /api/shortlist twice -> 409 already shortlisted");
  r = await api("GET", "/api/shortlist", null, coachToken);
  check(r.status === 200 && r.body.length === 1 && r.body[0].athlete.name === "Smoke Test Athlete", "GET /api/shortlist lists MY shortlist with athlete details");

  r = await register("Other Coach", "coach");
  const otherCoachToken = r.body.token;
  const otherCoachEmail = r.body.user.email;
  await sendCoachId(otherCoachToken);
  await decideCoach(otherCoachEmail, "approve");
  r = await api("GET", "/api/shortlist", null, otherCoachToken);
  check(r.status === 200 && r.body.length === 0, "another coach has an empty shortlist");
  r = await api("DELETE", `/api/shortlist/${entryId}`, null, otherCoachToken);
  check(r.status === 404, "another coach can't delete my shortlist entry -> 404");
  r = await api("DELETE", `/api/shortlist/${entryId}`, null, coachToken);
  check(r.status === 204, "DELETE /api/shortlist/:id removes it");

  await decideCoach(otherCoachEmail, "reject", "Smoke test: access removed");
  r = await api("GET", "/api/shortlist", null, otherCoachToken);
  check(r.status === 403 && r.body.error === "coach_not_verified", "the admin can switch a coach off again (reject) -> 403");
  r = await api("GET", "/api/coach/verification", null, otherCoachToken);
  check(r.body.status === "rejected" && r.body.note === "Smoke test: access removed", "the coach sees the admin's reason");

  // --- official test: one-time start code with ONE random command ---
  r = await api("POST", "/api/challenges", { testType: "squat" }, coachToken);
  check(r.status === 403, "a coach can't start an official test -> 403");
  r = await api("POST", "/api/challenges", { testType: "burpee" }, athleteToken);
  check(r.status === 400 && r.body.error === "invalid_test_type", "POST /api/challenges rejects an unknown test");
  r = await api("POST", "/api/challenges", { testType: "squat" }, athleteToken);
  const challenge = r.body;
  check(r.status === 201 && ["both_hands", "one_hand", "clap"].includes(challenge.action) &&
    challenge.count >= 1 && challenge.count <= 3 && challenge.signalSeconds === 8 && challenge.instruction,
    `POST /api/challenges -> random start command "${challenge.instruction}"`);
  // Over many codes, every action and every count comes up (it really is random).
  const seenCommands = new Set();
  for (let i = 0; i < 40; i++) {
    const c = (await api("POST", "/api/challenges", { testType: "squat" }, athleteToken)).body;
    seenCommands.add(`${c.action}-${c.count}`);
  }
  check(seenCommands.size >= 7, `40 start codes -> ${seenCommands.size} of the 9 different commands`);

  const squats = uniqueCopy("squats.mp4");
  r = await uploadForm(squats, "squat", athleteToken, { challengeId: "made-up-code" });
  check(r.status === 400 && r.body.error === "invalid_challenge", "an official upload with a made-up start code -> 400");
  r = await uploadForm(squats, "pushup", athleteToken, { challengeId: challenge.challengeId });
  check(r.status === 400 && r.body.error === "invalid_challenge", "a start code for squats can't be used for push-ups -> 400");
  const up4 = await uploadForm(squats, "squat", athleteToken, { challengeId: challenge.challengeId });
  check(up4.status === 202, "an official upload with the right start code -> 202");
  r = await uploadForm(squats, "squat", athleteToken, { challengeId: challenge.challengeId });
  check(r.status === 400 && r.body.error === "invalid_challenge", "the same start code can't be used twice -> 400");

  const officialSocket = await connectSocket(athleteToken);
  console.log("     ...waiting for the official test video to be analysed");
  const done4 = await watchJob(officialSocket, up4.body.jobId, []);
  officialSocket.close();
  r = await api("GET", `/api/results/${done4.resultId}`, null, athleteToken);
  const official = r.body;
  // The sample video was NOT recorded with the signal, so the check must fail and flag it.
  check(official.official === true && official.liveCheck?.action === challenge.action &&
    official.liveCheck.asked === challenge.count && official.liveCheck.passed === false,
    `official result: asked "${challenge.instruction}", AI saw ${official.liveCheck?.seen} -> not live`, official.liveCheck);
  check(official.review.status === "pending" && official.review.reasons.some((x) => x.code === "live_check_failed"),
    "an official test without the start signal is flagged 'needs review'");
  r = await api("GET", "/api/leaderboard?testType=situp&official=true&limit=100", null, coachToken);
  check(r.status === 200 && r.body.filters.official === true && r.body.entries.every((e) => e.official) &&
    !r.body.entries.some((e) => e.athleteId === athlete.id),
    "leaderboard 'official only' filter hides practice uploads");

  // --- cheat detection (Stage 10): another athlete uploads the SAME video file ---
  const copyRegion = `Smoke Region ${RUN}`; // unique, so the leaderboard filter only finds this run
  r = await api("POST", "/api/athletes", { ...profile, name: "Copycat Athlete", region: copyRegion }, otherToken);
  check(r.status === 201, "a second athlete creates a profile");
  const copycat = r.body;

  const copySocket = await connectSocket(otherToken);
  const up3 = await uploadForm(situps, "situp", otherToken);
  console.log("     ...waiting for the copied video to be analysed");
  const done3 = await watchJob(copySocket, up3.body.jobId, []);
  copySocket.close();
  r = await api("GET", `/api/results/${done3.resultId}`, null, otherToken);
  const copied = r.body;
  check(copied.status === "ok" && copied.review?.status === "pending" &&
    copied.review.reasons.some((x) => x.code === "duplicate_video"),
    "the same video from another athlete is flagged 'needs review' (duplicate_video)", copied.review);

  const onLeaderboard = async () => {
    const board = await api("GET", `/api/leaderboard?testType=situp&region=${encodeURIComponent(copyRegion)}`, null, coachToken);
    return board.body.entries.some((e) => e.athleteId === copycat.id);
  };
  check(!(await onLeaderboard()), "a flagged result is hidden from the leaderboard");
  r = await api("GET", `/api/athletes/${copycat.id}/badges`, null, otherToken);
  check(!r.body.find((b) => b.id === "first_test").earned, "...and earns no badges yet");

  r = await api("GET", "/api/reviews", null, otherToken);
  check(r.status === 403, "an athlete can't open the review list -> 403");
  r = await api("GET", "/api/reviews?status=pending", null, coachToken);
  check(r.status === 200 && r.body.some((x) => x.id === copied.id && x.athlete.name === "Copycat Athlete"),
    "GET /api/reviews lists the flagged result for coaches");
  r = await api("POST", `/api/reviews/${copied.id}`, { decision: "maybe" }, coachToken);
  check(r.status === 400 && r.body.error === "invalid_decision", "POST /api/reviews/:id rejects an unknown decision");
  r = await api("POST", `/api/reviews/${resultId}`, { decision: "approve" }, coachToken);
  check(r.status === 409 && r.body.error === "not_flagged", "a result that wasn't flagged can't be reviewed -> 409");

  r = await api("POST", `/api/reviews/${copied.id}`, { decision: "approve", note: "Checked: same family, OK" }, coachToken);
  check(r.status === 200 && r.body.review.status === "approved" && r.body.review.reviewedByName === "Smoke Coach",
    "the coach approves it (decision + coach name saved)");
  check(await onLeaderboard(), "after approval it appears on the leaderboard");
  r = await api("GET", `/api/athletes/${copycat.id}/badges`, null, otherToken);
  check(r.body.find((b) => b.id === "first_test").earned, "...and earns its badges");

  r = await api("POST", `/api/reviews/${copied.id}`, { decision: "reject" }, coachToken);
  check(r.status === 200 && r.body.review.status === "rejected" && !(await onLeaderboard()),
    "the coach can change their mind: rejected -> hidden again");

  console.log(`\nAll ${passed} checks passed.`);
}

main()
  .catch((err) => {
    console.error("FAIL:", err.message);
    process.exitCode = 1;
  })
  .finally(() => {
    tempFiles.forEach((f) => fs.rmSync(f, { force: true }));
    return db.disconnect();
  });
