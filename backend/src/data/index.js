// =============================================================================
// Data-access layer (MongoDB version, Stage 7).
//
// The rest of the backend ONLY talks to data through the functions exported
// here. It replaced the JSON-file version with the SAME function names, so the
// routes and services hardly changed.
//
// Every function returns plain objects with an `id` field (MongoDB calls it _id).
// =============================================================================
const mongoose = require("mongoose");
const config = require("../config");
const { User, Athlete, Job, Result, Shortlist, Challenge } = require("./models");

// ---------- connection ----------------------------------------------------------
async function connect(uri = config.mongoUri) {
  // Fail after 5 s instead of waiting forever if MongoDB isn't running.
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  // Make sure every index exists before we start (e.g. the unique email index).
  await Promise.all([User, Athlete, Job, Result, Shortlist, Challenge].map((model) => model.init()));
}

function disconnect() {
  return mongoose.disconnect();
}

function isConnected() {
  return mongoose.connection.readyState === 1;
}

// ---------- helpers ---------------------------------------------------------------
// MongoDB document -> plain object with `id` instead of `_id`.
function plain(doc) {
  if (!doc) return null;
  const { _id, ...rest } = typeof doc.toObject === "function" ? doc.toObject() : doc;
  return { id: _id, ...rest };
}

const plainList = (docs) => docs.map(plain);
const after = { returnDocument: "after", runValidators: true }; // update options: return the NEW version

// Exact text match ignoring upper/lower case, e.g. "kerala" matches "Kerala".
function sameTextRegex(text) {
  const escaped = String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^${escaped}$`, "i");
}

// ---------- users (login accounts) ------------------------------------------------
async function createUser(data) {
  return plain(await User.create(data));
}

async function getUser(id) {
  return plain(await User.findById(id).lean());
}

// Includes passwordHash: only used by the login route.
async function getUserByEmail(email) {
  return plain(await User.findOne({ email: String(email).toLowerCase().trim() }).lean());
}

async function updateUser(id, changes) {
  return plain(await User.findByIdAndUpdate(id, changes, after).lean());
}

// Coaches, oldest first. status (optional): only coaches with this verification status.
// The coach whose official-email link has this code (hashed) and is still valid.
async function getCoachByEmailToken(tokenHash) {
  return plain(await User.findOne({
    role: "coach",
    "coachVerification.emailTokenHash": tokenHash,
    "coachVerification.emailTokenExpires": { $gt: new Date() },
  }).lean());
}

// Is this official email already used by another verified coach?
async function isWorkEmailTaken(workEmail, exceptUserId) {
  return Boolean(await User.exists({
    _id: { $ne: exceptUserId },
    "coachVerification.status": "verified",
    "coachVerification.workEmail": workEmail,
  }));
}

async function listCoaches(status) {
  const filter = { role: "coach" };
  if (status === "unsubmitted") filter.$or = [{ "coachVerification.status": "unsubmitted" }, { coachVerification: null }];
  else if (status) filter["coachVerification.status"] = status;
  return plainList(await User.find(filter).sort({ createdAt: 1 }).lean());
}

// ---------- athletes ----------------------------------------------------------------
async function createAthlete(data) {
  return plain(await Athlete.create(data));
}

async function getAthlete(id) {
  return plain(await Athlete.findById(id).lean());
}

async function listAthletes() {
  return plainList(await Athlete.find().sort({ createdAt: 1 }).lean());
}

async function updateAthlete(id, changes) {
  return plain(await Athlete.findByIdAndUpdate(id, changes, after).lean());
}

// ---------- jobs ------------------------------------------------------------------------
async function createJob(data) {
  return plain(await Job.create(data));
}

async function getJob(id) {
  return plain(await Job.findById(id).lean());
}

async function updateJob(id, changes) {
  return plain(await Job.findByIdAndUpdate(id, changes, after).lean());
}

// Other jobs with exactly the same video file (Stage 10 duplicate check), oldest first.
async function listJobsWithSameVideo(videoHash, exceptJobId) {
  if (!videoHash) return [];
  return plainList(await Job.find({ videoHash, _id: { $ne: exceptJobId } }).sort({ createdAt: 1 }).lean());
}

// Jobs that were waiting or running when the server stopped, oldest first.
async function listUnfinishedJobs() {
  return plainList(await Job.find({ status: { $in: ["queued", "processing"] } }).sort({ createdAt: 1 }).lean());
}

// ---------- results ---------------------------------------------------------------------
async function createResult(data) {
  return plain(await Result.create(data));
}

async function getResult(id) {
  return plain(await Result.findById(id).lean());
}

async function updateResult(id, changes) {
  return plain(await Result.findByIdAndUpdate(id, changes, after).lean());
}

// Results waiting for a coach (or already decided), oldest first, with the athlete's name.
async function listReviews(status, limit = 100) {
  const results = await Result.find({ "review.status": status }).sort({ createdAt: 1 }).limit(limit).lean();
  const athletes = await Athlete.find({ _id: { $in: results.map((r) => r.athleteId) } }).lean();
  const byId = new Map(athletes.map((a) => [a._id, a]));
  return results.map((r) => ({ ...plain(r), athlete: { id: r.athleteId, name: byId.get(r.athleteId)?.name || "Unknown" } }));
}

// Flagged results that a coach hasn't approved don't count for rankings (Stage 10).
// Old results without a review field count as normal.
const COUNTS_FOR_RANKING = { "review.status": { $nin: ["pending", "rejected"] } };

// An athlete's test history, newest first. testType is optional.
async function listResultsByAthlete(athleteId, testType) {
  const filter = { athleteId };
  if (testType) filter.testType = testType;
  return plainList(await Result.find(filter).sort({ createdAt: -1 }).lean());
}

function groupFilter({ testType, ageGroup, gender }) {
  const filter = { testType };
  if (ageGroup) filter.ageGroup = ageGroup;
  if (gender) filter.gender = gender;
  return filter;
}

// How many tests were taken for one test type (optionally by age group / gender).
async function countResults(filters) {
  const filter = groupFilter(filters);
  const [total, scored, needsReview] = await Promise.all([
    Result.countDocuments(filter),
    Result.countDocuments({ ...filter, status: "ok" }),
    Result.countDocuments({ ...filter, "review.status": "pending" }),
  ]);
  return { total, scored, rejected: total - scored, needsReview };
}

// Leaderboard: each athlete's BEST scored result for one test, with optional filters.
// Ranked by percentile (fair across age groups and genders), then by score.
// limit = Infinity returns everyone (used by analytics).
//
// This is an AGGREGATION PIPELINE: MongoDB runs the steps one after another,
// like an assembly line, and only the final list is sent back to Node.
async function getLeaderboard({ testType, ageGroup, gender, region, officialOnly = false, limit = 50 }) {
  const match = { ...groupFilter({ testType, ageGroup, gender }), status: "ok", ...COUNTS_FOR_RANKING };
  if (officialOnly) match.official = true; // only tests recorded live with the start signal
  if (region) match.region = sameTextRegex(region);

  const pipeline = [
    { $match: match },                                            // 1. only matching scored results
    { $sort: { score: -1, createdAt: 1 } },                       // 2. best first (earliest wins a tie)
    { $group: { _id: "$athleteId", best: { $first: "$$ROOT" } } }, // 3. keep each athlete's best
    { $replaceRoot: { newRoot: "$best" } },
    { $sort: { percentile: -1, score: -1, createdAt: 1 } },       // 4. rank
  ];
  if (Number.isFinite(limit)) pipeline.push({ $limit: limit });
  pipeline.push({ $lookup: { from: "athletes", localField: "athleteId", foreignField: "_id", as: "athlete" } }); // 5. join

  const rows = await Result.aggregate(pipeline);
  return rows.map((r, i) => ({
    rank: i + 1,
    athleteId: r.athleteId,
    name: r.athlete[0]?.name || "Unknown",
    isDemo: Boolean(r.athlete[0]?.isDemo),
    age: r.age,
    gender: r.gender,
    ageGroup: r.ageGroup,
    region: r.region,
    score: r.score,
    percentile: r.percentile,
    repCount: r.repCount,
    goodRepCount: r.goodRepCount,
    official: Boolean(r.official),
    resultId: r._id,
    testedAt: r.createdAt,
  }));
}

// ---------- start codes (official tests) ---------------------------------------------------
async function createChallenge(data) {
  return plain(await Challenge.create(data));
}

// Marks the code as used and returns it, in ONE step - so the same code can never be used
// twice, even by two uploads at the same moment. null = wrong, expired or already used.
async function useChallenge(id, athleteId, testType) {
  const now = new Date();
  return plain(
    await Challenge.findOneAndUpdate(
      { _id: id, athleteId, testType, usedAt: null, expiresAt: { $gt: now } },
      { usedAt: now },
      after
    ).lean()
  );
}

// ---------- coach shortlist ----------------------------------------------------------------
async function addToShortlist(data) {
  return plain(await Shortlist.create(data));
}

async function findShortlistEntry(coachId, athleteId) {
  return plain(await Shortlist.findOne({ coachId, athleteId }).lean());
}

async function listShortlist(coachId) {
  const entries = await Shortlist.find({ coachId }).sort({ createdAt: -1 }).lean();
  const athletes = await Athlete.find({ _id: { $in: entries.map((e) => e.athleteId) } }).lean();
  const byId = new Map(athletes.map((a) => [a._id, plain(a)]));
  return entries.map((e) => ({ ...plain(e), athlete: byId.get(e.athleteId) || null }));
}

// Only removes the entry if it belongs to this coach.
async function removeFromShortlist(id, coachId) {
  const { deletedCount } = await Shortlist.deleteOne({ _id: id, coachId });
  return deletedCount === 1;
}

module.exports = {
  connect, disconnect, isConnected,
  createUser, getUser, getUserByEmail, updateUser, listCoaches, getCoachByEmailToken, isWorkEmailTaken,
  createAthlete, getAthlete, listAthletes, updateAthlete,
  createJob, getJob, updateJob, listUnfinishedJobs, listJobsWithSameVideo,
  createResult, getResult, updateResult, listResultsByAthlete, countResults, getLeaderboard, listReviews,
  addToShortlist, findShortlistEntry, listShortlist, removeFromShortlist,
  createChallenge, useChallenge,
};
