// =============================================================================
// Data-access layer (JSON-file version).
//
// The rest of the backend ONLY talks to data through the functions exported
// here. In Stage 7 this file is replaced by a MongoDB version that exports the
// same functions, so no route or service code has to change.
//
// Every function is async (returns a Promise) because database calls are async.
// Data is stored in storage/data/<collection>.json as an array of objects.
// =============================================================================
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const config = require("../config");

// ---------- low-level helpers -------------------------------------------------
function filePath(collection) {
  return path.join(config.dataDir, `${collection}.json`);
}

function readAll(collection) {
  const file = filePath(collection);
  if (!fs.existsSync(file)) return [];
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function writeAll(collection, items) {
  fs.mkdirSync(config.dataDir, { recursive: true });
  // Write to a temp file first, then rename: a crash mid-write can't corrupt the data.
  const file = filePath(collection);
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(items, null, 2));
  fs.renameSync(tmp, file);
}

function newId() {
  return crypto.randomUUID();
}

function now() {
  return new Date().toISOString();
}

function insert(collection, data) {
  const items = readAll(collection);
  const item = { id: newId(), ...data, createdAt: now(), updatedAt: now() };
  items.push(item);
  writeAll(collection, items);
  return item;
}

function updateById(collection, id, changes) {
  const items = readAll(collection);
  const index = items.findIndex((item) => item.id === id);
  if (index === -1) return null;
  items[index] = { ...items[index], ...changes, id, updatedAt: now() };
  writeAll(collection, items);
  return items[index];
}

function findById(collection, id) {
  return readAll(collection).find((item) => item.id === id) || null;
}

const sameText = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();

// ---------- athletes ----------------------------------------------------------
async function createAthlete(data) {
  return insert("athletes", data);
}

async function getAthlete(id) {
  return findById("athletes", id);
}

async function listAthletes() {
  return readAll("athletes");
}

async function updateAthlete(id, changes) {
  return updateById("athletes", id, changes);
}

// ---------- jobs (one per uploaded video) --------------------------------------
async function createJob(data) {
  return insert("jobs", data);
}

async function getJob(id) {
  return findById("jobs", id);
}

async function updateJob(id, changes) {
  return updateById("jobs", id, changes);
}

// Jobs that were waiting or running when the server stopped.
async function listUnfinishedJobs() {
  return readAll("jobs")
    .filter((job) => job.status === "queued" || job.status === "processing")
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

// ---------- results -----------------------------------------------------------
async function createResult(data) {
  return insert("results", data);
}

async function getResult(id) {
  return findById("results", id);
}

// An athlete's test history, newest first. testType is optional.
async function listResultsByAthlete(athleteId, testType) {
  return readAll("results")
    .filter((r) => r.athleteId === athleteId && (!testType || r.testType === testType))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

// How many tests were taken for one test type (optionally by age group / gender).
async function countResults({ testType, ageGroup, gender }) {
  const results = readAll("results").filter(
    (r) => r.testType === testType && (!ageGroup || r.ageGroup === ageGroup) && (!gender || r.gender === gender)
  );
  const scored = results.filter((r) => r.status === "ok").length;
  return { total: results.length, scored, rejected: results.length - scored };
}

// Leaderboard: each athlete's BEST scored result for one test, with optional filters.
// Ranked by percentile (fair across age groups and genders), then by score.
// limit = Infinity returns everyone (used by analytics).
async function getLeaderboard({ testType, ageGroup, gender, region, limit = 50 }) {
  const results = readAll("results").filter(
    (r) =>
      r.status === "ok" &&
      r.testType === testType &&
      (!ageGroup || r.ageGroup === ageGroup) &&
      (!gender || r.gender === gender) &&
      (!region || sameText(r.region, region))
  );

  // Keep only the best result per athlete (earliest one wins a tie).
  const best = new Map();
  for (const r of results) {
    const current = best.get(r.athleteId);
    if (!current || r.score > current.score || (r.score === current.score && r.createdAt < current.createdAt)) {
      best.set(r.athleteId, r);
    }
  }

  const athletes = new Map(readAll("athletes").map((a) => [a.id, a]));
  return [...best.values()]
    .sort((a, b) => b.percentile - a.percentile || b.score - a.score)
    .slice(0, limit)
    .map((r, i) => ({
      rank: i + 1,
      athleteId: r.athleteId,
      name: athletes.get(r.athleteId)?.name || "Unknown",
      isDemo: Boolean(athletes.get(r.athleteId)?.isDemo),
      age: r.age,
      gender: r.gender,
      ageGroup: r.ageGroup,
      region: r.region,
      score: r.score,
      percentile: r.percentile,
      repCount: r.repCount,
      goodRepCount: r.goodRepCount,
      resultId: r.id,
      testedAt: r.createdAt,
    }));
}

// ---------- coach shortlist ----------------------------------------------------
async function addToShortlist(data) {
  return insert("shortlists", data);
}

async function findShortlistEntry(coachId, athleteId) {
  return readAll("shortlists").find((s) => s.coachId === coachId && s.athleteId === athleteId) || null;
}

async function listShortlist(coachId) {
  const athletes = new Map(readAll("athletes").map((a) => [a.id, a]));
  return readAll("shortlists")
    .filter((s) => s.coachId === coachId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((s) => ({ ...s, athlete: athletes.get(s.athleteId) || null }));
}

async function removeFromShortlist(id) {
  const items = readAll("shortlists");
  const remaining = items.filter((s) => s.id !== id);
  if (remaining.length === items.length) return false;
  writeAll("shortlists", remaining);
  return true;
}

module.exports = {
  createAthlete, getAthlete, listAthletes, updateAthlete,
  createJob, getJob, updateJob, listUnfinishedJobs,
  createResult, getResult, listResultsByAthlete, countResults, getLeaderboard,
  addToShortlist, findShortlistEntry, listShortlist, removeFromShortlist,
};
