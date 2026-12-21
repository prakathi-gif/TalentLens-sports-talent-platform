// API tests with Supertest: real routes, a real (test) MongoDB and Redis, no server started.
// Needs MongoDB + Redis running (on GitHub Actions they are started by the workflow).
const fs = require("fs");
const path = require("path");
const request = require("supertest");
const mongoose = require("mongoose");
const app = require("../src/app");
const config = require("../src/config");
const db = require("../src/data");
const { redis } = require("../src/redis");
const { queue } = require("../src/queue/jobQueue");

const api = request(app);
let counter = 0;
const uniqueEmail = (name, domain = "example.com") => `${name}.${Date.now()}.${counter++}@${domain}`;

async function signUp(role, email = uniqueEmail(role)) {
  const res = await api.post("/api/auth/register").send({ name: `Test ${role}`, email, password: "test-pass-123", role });
  expect(res.status).toBe(201);
  return { ...res.body, email, auth: { Authorization: `Bearer ${res.body.token}` } };
}

// No email service in tests: emails are saved as files. Find the link code in the newest one.
function linkCodeSentTo(email) {
  const file = fs.readdirSync(config.devOutboxDir).filter((f) => f.includes(email)).sort().pop();
  return /token=([a-f0-9]+)/.exec(fs.readFileSync(path.join(config.devOutboxDir, file), "utf8"))[1];
}

beforeAll(async () => {
  await db.connect();
  await mongoose.connection.db.dropDatabase(); // start empty
});

afterAll(async () => {
  await mongoose.connection.db.dropDatabase();
  await db.disconnect();
  await redis.flushdb();                       // only the test Redis database (number 2)
  await queue.close();
  redis.disconnect();
  fs.rmSync(config.storageDir, { recursive: true, force: true });
});

describe("basics", () => {
  test("health shows the database and Redis are connected", async () => {
    const res = await api.get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: "ok", database: "connected", redis: "connected" });
  });

  test("list of tests", async () => {
    const res = await api.get("/api/tests");
    expect(res.body.map((t) => t.id)).toEqual(expect.arrayContaining(["situp", "pushup", "squat", "jump"]));
  });

  test("unknown address -> 404 JSON", async () => {
    const res = await api.get("/api/nothing-here");
    expect(res.status).toBe(404);
    expect(res.body.error).toBeDefined();
  });

  test("safe headers, and CORS only for our website", async () => {
    const ours = await api.get("/api/tests").set("Origin", "http://localhost:5173");
    expect(ours.headers["x-content-type-options"]).toBe("nosniff");
    expect(ours.headers["access-control-allow-origin"]).toBe("http://localhost:5173");
    const other = await api.get("/api/tests").set("Origin", "https://evil.example");
    expect(other.headers["access-control-allow-origin"]).toBeUndefined();
  });
});

describe("sign-up and login", () => {
  test("bad sign-up details -> 400 with the list of problems", async () => {
    const res = await api.post("/api/auth/register").send({ name: "", email: "x", password: "1", role: "admin" });
    expect(res.status).toBe(400);
    expect(res.body.details).toHaveLength(4);
  });

  test("sign up, log in, see my account", async () => {
    const { email, user } = await signUp("athlete");
    expect(user).not.toHaveProperty("passwordHash");

    const login = await api.post("/api/auth/login").send({ email: email.toUpperCase(), password: "test-pass-123" });
    expect(login.status).toBe(200);

    const me = await api.get("/api/auth/me").set("Authorization", `Bearer ${login.body.token}`);
    expect(me.body.user.email).toBe(email);
  });

  test("same email twice -> 409", async () => {
    const { email } = await signUp("athlete");
    const res = await api.post("/api/auth/register").send({ name: "Again", email, password: "test-pass-123", role: "athlete" });
    expect(res.status).toBe(409);
  });

  test("wrong password -> 401", async () => {
    const { email } = await signUp("athlete");
    const res = await api.post("/api/auth/login").send({ email, password: "wrong-pass-123" });
    expect(res.status).toBe(401);
    expect(res.body.error).toBe("invalid_credentials");
  });

  test("no token or a changed token -> 401", async () => {
    const { token } = await signUp("athlete");
    expect((await api.get("/api/auth/me")).status).toBe(401);
    expect((await api.get("/api/auth/me").set("Authorization", `Bearer ${token.slice(0, -2)}xx`)).status).toBe(401);
  });
});

describe("athletes", () => {
  const profile = { name: "Test Athlete", age: 16, gender: "female", region: "Kerala", heightCm: 160 };

  test("an athlete creates a profile, a coach can't", async () => {
    const athlete = await signUp("athlete");
    const res = await api.post("/api/athletes").set(athlete.auth).send(profile);
    expect(res.status).toBe(201);

    const coach = await signUp("coach");
    expect((await api.post("/api/athletes").set(coach.auth).send(profile)).status).toBe(403);
  });

  test("a live-test challenge is a random command", async () => {
    const athlete = await signUp("athlete");
    await api.post("/api/athletes").set(athlete.auth).send(profile);
    const res = await api.post("/api/challenges").set(athlete.auth).send({ testType: "squat" });
    expect(res.status).toBe(201);
    expect(Object.keys(config.liveTest.actions)).toContain(res.body.action);
    expect(res.body.count).toBeGreaterThanOrEqual(1);
    expect(res.body.count).toBeLessThanOrEqual(3);
  });

  test("upload without a video -> 400", async () => {
    const athlete = await signUp("athlete");
    await api.post("/api/athletes").set(athlete.auth).send(profile);
    const res = await api.post("/api/uploads").set(athlete.auth).field("testType", "squat");
    expect(res.status).toBe(400);
  });
});

describe("coach verification", () => {
  test("a coach with a normal email can't see athletes yet", async () => {
    const coach = await signUp("coach");
    expect(coach.user.coachStatus).toBe("unsubmitted");
    const res = await api.get("/api/athletes").set(coach.auth);
    expect(res.status).toBe(403);
    expect(res.body.error).toBe("coach_not_verified");
  });

  test("an official email gets a link; clicking it verifies the coach", async () => {
    const email = uniqueEmail("ravi", "sai.gov.in");
    const coach = await signUp("coach", email);
    expect(coach.emailLinkSentTo).toBe(email);

    const confirm = await api.post("/api/coach/verification/email/confirm").send({ token: linkCodeSentTo(email) });
    expect(confirm.status).toBe(200);
    expect(confirm.body).toMatchObject({ status: "verified", level: "official" });
    expect((await api.get("/api/athletes").set(coach.auth)).status).toBe(200);
  });

  test("a link works only once, and a made-up link fails", async () => {
    const email = uniqueEmail("coach", "sports.tn.gov.in");
    await signUp("coach", email);
    const code = linkCodeSentTo(email);
    expect((await api.post("/api/coach/verification/email/confirm").send({ token: code })).status).toBe(200);
    expect((await api.post("/api/coach/verification/email/confirm").send({ token: code })).status).toBe(400);
    expect((await api.post("/api/coach/verification/email/confirm").send({ token: "f".repeat(64) })).status).toBe(400);
  });
});
