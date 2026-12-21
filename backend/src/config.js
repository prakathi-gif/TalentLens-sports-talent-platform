// All backend settings in one place.
// Values marked process.env.X can be changed in a .env file (see .env.example).
require("dotenv").config({ quiet: true });
const path = require("path");

const ROOT = path.join(__dirname, "..");
// Where videos and JSON data are kept. STORAGE_DIR lets tests use a separate folder.
const STORAGE_DIR = process.env.STORAGE_DIR ? path.resolve(process.env.STORAGE_DIR) : path.join(ROOT, "storage");

// "a.com, B.org" -> ["a.com", "b.org"]
function list(text) {
  return text.split(",").map((d) => d.trim().toLowerCase()).filter(Boolean);
}

module.exports = {
  port: Number(process.env.PORT || 5000),

  // The React app's address(es) allowed to call this API from the browser.
  // Several: CORS_ORIGIN=https://talentlens.vercel.app,http://localhost:5173
  corsOrigin: (process.env.CORS_ORIGIN || "http://localhost:5173").split(",").map((o) => o.trim()).filter(Boolean),

  // Python CV service (Stage 3).
  cvServiceUrl: process.env.CV_SERVICE_URL || "http://127.0.0.1:8000",
  cvTimeoutMs: Number(process.env.CV_TIMEOUT_MS || 5 * 60 * 1000), // 5 minutes
  // Stage 11: a shared secret so only our backend can use the (public) CV service online.
  // Must be the same value as CV_API_KEY in the CV service. Empty = no key (my PC).
  cvApiKey: process.env.CV_API_KEY || "",

  // Stage 11: cloud file storage (services/storage.js). Empty = keep files on this computer.
  cloudinaryUrl: process.env.CLOUDINARY_URL || "",

  // MongoDB connection (Stage 7). Local default; use an Atlas URI when deploying.
  mongoUri: process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/talentlens",

  // Login (JWT). JWT_SECRET has no default on purpose: it must come from .env.
  auth: {
    jwtSecret: process.env.JWT_SECRET || "",
    jwtExpiresIn: process.env.JWT_EXPIRES_IN || "7d",
    bcryptRounds: 10,          // cost of hashing a password (higher = slower = harder to crack)
    minPasswordLength: 8,
    // Coaches sign up freely, but see NO athlete data until the admin checks their ID
    // (see "Coach verification" below and scripts/coaches.js).
  },

  // Redis (Stage 8): holds the job queue and the rate-limit counters.
  redisUrl: process.env.REDIS_URL || "redis://127.0.0.1:6379",

  // Job queue (BullMQ).
  queue: {
    name: "video-analysis",
    attempts: 3,         // try a job up to 3 times if the CV service is down or crashes
    backoffMs: 10000,    // wait 10 s before the 2nd try, 20 s before the 3rd ("exponential backoff")
    concurrency: Number(process.env.WORKER_CONCURRENCY || 1), // videos analysed at the same time per worker
    // true: the API server also processes jobs (simple, for development).
    // false: run the worker as its own process with `npm run worker` (Docker Compose does this).
    runWorkerInApi: process.env.RUN_WORKER_IN_API !== "false",
  },

  // Rate limits: how many requests one user/computer may make in a time window.
  rateLimits: {
    apiPer15Min: Number(process.env.RATE_LIMIT_API || 1000),          // all /api requests, per IP address
    failedLoginsPer15Min: Number(process.env.RATE_LIMIT_AUTH || 10),  // failed log-ins/sign-ups, per IP + email
    uploadsPerHour: Number(process.env.RATE_LIMIT_UPLOADS || 20),     // video uploads, per athlete
  },

  // Behind a proxy (Render, nginx...) set TRUST_PROXY=1 so the real visitor IP is used.
  trustProxy: Number(process.env.TRUST_PROXY || 0),

  // Logging: LOG_LEVEL = debug | info | warn | error.  LOG_FORMAT = pretty (readable) | json (for servers).
  logLevel: process.env.LOG_LEVEL || "info",
  logFormat: process.env.LOG_FORMAT || (process.env.NODE_ENV === "production" ? "json" : "pretty"),

  // Local storage folders.
  storageDir: STORAGE_DIR,
  uploadsDir: path.join(STORAGE_DIR, "uploads"),     // original videos
  annotatedDir: path.join(STORAGE_DIR, "annotated"), // videos with skeleton overlay
  coachIdsDir: path.join(STORAGE_DIR, "coach-ids"),   // coaches' ID photos: PRIVATE, never served
  devOutboxDir: path.join(STORAGE_DIR, "dev-outbox"), // emails saved here when no SMTP_HOST is set
  dataDir: path.join(STORAGE_DIR, "data"),           // old JSON data (read by npm run migrate)

  // Upload rules.
  maxUploadMb: Number(process.env.MAX_UPLOAD_MB || 100),
  allowedVideoExtensions: [".mp4", ".mov", ".webm", ".avi", ".mkv"],

  // Which number is used as the score for percentiles and the leaderboard:
  //   "goodReps"  = only reps with good form count (like an official test)
  //   "totalReps" = every counted rep
  // (The vertical jump always uses the best jump height in cm.)
  scoreMetric: process.env.SCORE_METRIC || "goodReps",

  // Coach verification: the proof a coach uploads (photo or scan of their ID / certificate).
  coachVerification: {
    maxDocumentMb: 5,
    allowedDocumentExtensions: [".jpg", ".jpeg", ".png", ".webp", ".pdf"],
    // Email check: the coach clicks a link sent to the email (proves they own it) -> verified
    // at once. Sub-domains count too ("gov.in" also covers "tn.gov.in", "sdat.tn.gov.in").
    // 1. SPORTS-ONLY organisations.
    //    (Most SAI / ministry staff really use plain @gov.in or @nic.in addresses, so these
    //    are the few endings that belong to sports bodies alone.)
    officialEmailDomains: list(process.env.OFFICIAL_COACH_DOMAINS || "sai.gov.in,kheloindia.gov.in,lnipe.edu.in"),
    // 2. GENERAL GOVERNMENT email (my decision: also verified at once). Note: every government
    //    employee has one, not only coaches - the admin can still switch anyone off (reject).
    governmentEmailDomains: list(process.env.GOVERNMENT_EMAIL_DOMAINS || "gov.in,nic.in"),
    emailLinkMinutes: 30,   // the link in the email works for this long, once
  },

  // Where links in emails point to (the website).
  appUrl: process.env.APP_URL || (process.env.CORS_ORIGIN || "http://localhost:5173").split(",")[0].trim(),

  // Sending emails (services/mailer.js), the first one that is set is used:
  //   BREVO_API_KEY - Brevo's web API (online: Render's free plan blocks SMTP ports)
  //   SMTP_HOST     - any SMTP service, e.g. Gmail with an app password (my PC)
  //   neither       - emails are saved as files in storage/dev-outbox
  brevoApiKey: process.env.BREVO_API_KEY || "",
  smtp: {
    host: process.env.SMTP_HOST || "",
    port: Number(process.env.SMTP_PORT || 587),
    user: process.env.SMTP_USER || "",
    pass: process.env.SMTP_PASS || "",
    from: process.env.SMTP_FROM || "TalentLens <no-reply@talentlens.local>",
  },

  // Official (live) tests: recorded in the app, starting with ONE random command, e.g.
  // "raise one hand 2 times" or "clap 3 times". Practice tests can still be uploaded.
  // 3 actions x 3 counts = 9 possible commands, so a guess is right only 1 time in 9.
  liveTest: {
    actions: {
      both_hands: "Raise both hands above your head",
      one_hand: "Raise one hand above your head",
      clap: "Clap your hands",
    },
    minCount: 1,
    maxCount: 3,
    signalSeconds: 8,     // the start signal part at the beginning of the recording
    expiresMinutes: 15,   // a start code must be used within this time, and only once
  },

  // Stage 10 cheat detection. A flagged result is hidden from the leaderboard,
  // analytics and badges until a coach approves it.
  review: {
    // A score this many times higher than the top-10% benchmark is flagged as unusual.
    unusualScoreFactor: 1.5,
  },

  // Athlete profile rules.
  athlete: {
    minAge: 8,
    maxAge: 60,
    genders: ["male", "female", "other"],
    minHeightCm: 100,
    maxHeightCm: 250,
  },

  // The fitness tests athletes can take. ids must match the CV service.
  tests: [
    {
      id: "situp",
      name: "Sit-ups",
      description: "Core strength and endurance.",
      unit: "reps",
      recommendedDurationS: 60,
      instructions: [
        "Place the phone on the floor to your side so your whole body is in frame (side view).",
        "Lie on your back with knees bent and feet flat.",
        "Sit up until your chest is close to your knees, then lie back down fully.",
      ],
    },
    {
      id: "pushup",
      name: "Push-ups",
      description: "Upper-body strength and endurance.",
      unit: "reps",
      recommendedDurationS: 60,
      instructions: [
        "Place the phone to your side at floor level so your whole body is in frame (side view).",
        "Keep your body in a straight line from head to heels.",
        "Lower until your elbows bend to about 90 degrees, then push back up fully.",
      ],
    },
    {
      id: "squat",
      name: "Squats",
      description: "Leg strength and endurance.",
      unit: "reps",
      recommendedDurationS: 60,
      instructions: [
        "Place the phone at hip height to your side so your whole body is in frame (side view).",
        "Stand with feet shoulder-width apart and keep your chest up.",
        "Lower until your thighs are parallel to the floor, then stand up fully.",
      ],
    },
    {
      id: "jump",
      name: "Vertical jump",
      description: "Leg power (explosive strength).",
      unit: "cm",
      recommendedDurationS: 20,
      instructions: [
        "Place the phone at hip height to your side, 2-3 metres away. Your whole body must be in frame, with space above your head.",
        "Stand still for 2 seconds, then jump straight up as high as you can.",
        "Land softly with bent knees and stand still again. Do 3 jumps - your best one counts.",
      ],
    },
  ],
};
