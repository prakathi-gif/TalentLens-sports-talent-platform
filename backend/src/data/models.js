// MongoDB collections (Mongoose schemas) and their indexes.
//
// Ids: we keep the same random UUID strings the JSON version used (instead of
// MongoDB's ObjectId). That way the migration copies records as they are, and old
// links and video file names (named after the job id) keep working.
//
// Indexes make the common queries fast instead of scanning every document.
// Mongoose creates them when the app connects (see connect() in data/index.js).
const crypto = require("crypto");
const mongoose = require("mongoose");
const config = require("../config");

const { Schema } = mongoose;
const TEST_IDS = config.tests.map((t) => t.id);

const id = { type: String, default: () => crypto.randomUUID() };
const options = { timestamps: true, versionKey: false }; // adds createdAt + updatedAt

// ---------- users (login accounts) --------------------------------------------
// Coaches only: proof that they are a real coach, checked by the admin.
//   unsubmitted -> pending (sent their ID) -> verified / rejected
const coachVerificationSchema = new Schema(
  {
    status: { type: String, enum: ["unsubmitted", "pending", "verified", "rejected"], default: "unsubmitted" },
    organisation: String,     // e.g. "SAI Training Centre, Chennai"
    position: String,         // e.g. "Athletics coach"
    idNumber: String,         // coaching licence / staff ID / certificate number
    documentFile: String,     // file name in storage/coach-ids (private)
    documentName: String,     // the original file name, for the admin
    submittedAt: Date,
    reviewedAt: Date,
    note: { type: String, default: "" }, // admin's reason, shown to the coach
    method: { type: String, enum: ["id_document", "official_email", "government_email", null], default: null }, // how they were verified
    workEmail: String,        // official / government email (email check)
    emailConfirmedAt: Date,   // when they clicked the link (they really own workEmail)
    emailTokenHash: String,   // SHA-256 of the one-time link code (the code itself is never stored)
    emailTokenExpires: Date,
  },
  { _id: false }
);

const userSchema = new Schema(
  {
    _id: id,
    email: { type: String, required: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true }, // bcrypt hash, never the real password
    role: { type: String, enum: ["athlete", "coach"], required: true },
    name: { type: String, required: true, trim: true },
    athleteId: { type: String, default: null }, // athletes: their profile, once created
    coachVerification: { type: coachVerificationSchema, default: null }, // coaches only
  },
  options
);
userSchema.index({ email: 1 }, { unique: true }); // login lookup + no duplicate accounts

// ---------- athlete profiles ----------------------------------------------------
const athleteSchema = new Schema(
  {
    _id: id,
    userId: { type: String, default: null }, // null for demo / migrated athletes
    name: { type: String, required: true },
    age: { type: Number, required: true },
    gender: { type: String, enum: config.athlete.genders, required: true },
    region: { type: String, required: true },
    heightCm: { type: Number, required: true },
    isDemo: { type: Boolean, default: false },
  },
  options
);
// One profile per user. "partial" = only checked when userId is a string (not null).
athleteSchema.index({ userId: 1 }, { unique: true, partialFilterExpression: { userId: { $type: "string" } } });

// ---------- jobs (one per uploaded video) ----------------------------------------
const jobSchema = new Schema(
  {
    _id: id,
    athleteId: { type: String, required: true },
    testType: { type: String, enum: TEST_IDS, required: true },
    videoFile: String,
    originalName: String,
    sizeBytes: Number,
    videoHash: { type: String, default: null }, // SHA-256 of the file: finds the same video uploaded twice (Stage 10)
    official: { type: Boolean, default: false }, // recorded live in the app with a start signal
    challenge: { type: Schema.Types.Mixed, default: null }, // { action, count, signalSeconds } the athlete was asked to do
    status: { type: String, enum: ["queued", "processing", "done", "failed"], default: "queued" },
    resultId: { type: String, default: null },
    error: { type: String, default: null },     // why it failed (final)
    attempts: { type: Number, default: 0 },      // how many tries so far (Stage 8 retries)
    lastError: { type: String, default: null },  // the error of the last try, shown while retrying
    startedAt: Date,
    finishedAt: Date,
  },
  options
);
jobSchema.index({ status: 1, createdAt: 1 }); // "unfinished jobs, oldest first" after a restart
jobSchema.index({ videoHash: 1 });             // duplicate video check

// ---------- results ---------------------------------------------------------------
const repSchema = new Schema(
  {
    rep: Number, startTimeS: Number, endTimeS: Number, minAngle: Number, goodForm: Boolean, feedback: [String],
    // Vertical jump only (Stage 10)
    flightTimeS: Number, heightCm: Number, heightByBodyCm: Number,
  },
  { _id: false }
);

// Stage 10: cheat detection. "none" = nothing suspicious. "pending" = waiting for a coach.
const reviewSchema = new Schema(
  {
    status: { type: String, enum: ["none", "pending", "approved", "rejected"], default: "none" },
    reasons: [{ _id: false, code: String, message: String }],
    reviewedBy: { type: String, default: null },     // coach user id
    reviewedByName: { type: String, default: null },
    reviewedAt: { type: Date, default: null },
    note: { type: String, default: "" },
  },
  { _id: false }
);

const resultSchema = new Schema(
  {
    _id: id,
    jobId: { type: String, default: null },
    athleteId: { type: String, required: true },
    testType: { type: String, enum: TEST_IDS, required: true },
    status: { type: String, enum: ["ok", "rejected"], required: true },
    message: { type: String, default: null },
    repCount: Number,
    goodRepCount: Number,
    score: { type: Number, default: null },
    scoreMetric: String,
    percentile: { type: Number, default: null },
    // Snapshot of the athlete at test time (see Stage 4 notes)
    age: Number,
    ageGroup: String,
    gender: String,
    region: String,
    reps: [repSchema],
    summaryFeedback: [{ _id: false, message: String, repsAffected: Number }],
    quality: Schema.Types.Mixed, // { passed, reasons, stats } straight from the CV service
    // Stage 9: my trained model's opinion of WHICH exercise is in the video (null if no model)
    exerciseCheck: { type: Schema.Types.Mixed, default: null },
    review: { type: reviewSchema, default: () => ({}) },
    // Official test: was the random start signal done? { asked, seen, passed } (null for practice)
    official: { type: Boolean, default: false },
    liveCheck: { type: Schema.Types.Mixed, default: null },
    originalVideoUrl: { type: String, default: null },
    annotatedVideoUrl: { type: String, default: null },
    isDemo: { type: Boolean, default: false },
  },
  options
);
resultSchema.index({ athleteId: 1, createdAt: -1 });           // an athlete's history, newest first
resultSchema.index({ testType: 1, status: 1, score: -1 });     // leaderboard + analytics
resultSchema.index({ "review.status": 1, createdAt: 1 });      // coach review list

// ---------- start codes for official tests -----------------------------------------
// One random command ("clap 2 times"): made just before recording, used once, expires soon.
const challengeSchema = new Schema(
  {
    _id: id,
    athleteId: { type: String, required: true },
    testType: { type: String, enum: TEST_IDS, required: true },
    action: { type: String, enum: ["both_hands", "one_hand", "clap"], required: true },
    count: { type: Number, required: true },
    signalSeconds: { type: Number, required: true },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
  },
  options
);
// MongoDB deletes old start codes by itself one day after they expire (a "TTL index").
challengeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 24 * 60 * 60 });

// ---------- coach shortlists --------------------------------------------------------
const shortlistSchema = new Schema(
  {
    _id: id,
    coachId: { type: String, required: true }, // the coach's user id
    athleteId: { type: String, required: true },
    note: { type: String, default: "" },
  },
  options
);
shortlistSchema.index({ coachId: 1, athleteId: 1 }, { unique: true }); // no athlete twice per coach

module.exports = {
  User: mongoose.model("User", userSchema),
  Athlete: mongoose.model("Athlete", athleteSchema),
  Job: mongoose.model("Job", jobSchema),
  Result: mongoose.model("Result", resultSchema),
  Shortlist: mongoose.model("Shortlist", shortlistSchema),
  Challenge: mongoose.model("Challenge", challengeSchema),
};
