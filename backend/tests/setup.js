// Runs before every test file, BEFORE src/config.js is loaded.
// dotenv never overwrites a variable that is already set, so these win over backend/.env:
// the tests always use their own database, a separate Redis database and no real emails.
//
// Why `npm test` starts Node with --experimental-vm-modules: the MongoDB driver loads Node's
// "os" module with import(). Inside Jest that import fails without this flag, the driver then
// sends an empty "hello" and MongoDB refuses it ("Missing required sub-document 'driver'").
const os = require("os");
const path = require("path");

Object.assign(process.env, {
  NODE_ENV: "test",
  JWT_SECRET: "jest-test-secret",
  MONGODB_URI: process.env.TEST_MONGODB_URI || "mongodb://127.0.0.1:27017/talentlens_jest",
  REDIS_URL: process.env.TEST_REDIS_URL || "redis://127.0.0.1:6379/2",
  STORAGE_DIR: path.join(os.tmpdir(), `talentlens-jest-${process.pid}`),
  CV_SERVICE_URL: "http://127.0.0.1:9",   // nothing listens here: the CV service is "down"
  CORS_ORIGIN: "http://localhost:5173",
  RATE_LIMIT_AUTH: "1000",
  LOG_LEVEL: "error",
  // No email service and no cloud storage: emails go to files, videos to the temp folder.
  BREVO_API_KEY: "",
  SMTP_HOST: "",
  CLOUDINARY_URL: "",
  CV_API_KEY: "",
});
