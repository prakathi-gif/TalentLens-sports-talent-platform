// Multer setup for video uploads: saves to storage/uploads with a random file name,
// and rejects files that are too big or not videos.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const multer = require("multer");
const config = require("../config");
const AppError = require("../utils/AppError");

fs.mkdirSync(config.uploadsDir, { recursive: true });

const storage = multer.diskStorage({
  destination: config.uploadsDir,
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${crypto.randomUUID()}${ext}`);
  },
});

function fileFilter(req, file, cb) {
  const ext = path.extname(file.originalname).toLowerCase();
  // Browsers send "video/..."; some tools (like curl) send "application/octet-stream".
  const typeOk = file.mimetype.startsWith("video/") || file.mimetype === "application/octet-stream";
  if (!config.allowedVideoExtensions.includes(ext) || !typeOk) {
    return cb(new AppError(400, "invalid_file_type",
      `Only video files are allowed (${config.allowedVideoExtensions.join(", ")}).`));
  }
  cb(null, true);
}

const uploadVideo = multer({
  storage,
  fileFilter,
  limits: { fileSize: config.maxUploadMb * 1024 * 1024, files: 1 },
}).single("video"); // the form field must be called "video"

// SHA-256 fingerprint of a file. Two identical files always get the same hash (Stage 10).
function hashFile(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash("sha256");
    fs.createReadStream(filePath)
      .on("data", (chunk) => hash.update(chunk))
      .on("end", () => resolve(hash.digest("hex")))
      .on("error", reject);
  });
}

module.exports = { uploadVideo, hashFile };
