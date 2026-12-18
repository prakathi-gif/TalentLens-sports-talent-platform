// Turns any error into a JSON response: { "error": "<code>", "message": "...", "details"?: [...] }
const multer = require("multer");
const config = require("../config");
const AppError = require("../utils/AppError");

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (err instanceof AppError) {
    return res.status(err.status).json({ error: err.code, message: err.message, details: err.details });
  }

  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({ error: "file_too_large", message: `Video is larger than ${config.maxUploadMb} MB.` });
    }
    return res.status(400).json({ error: "invalid_upload", message: err.message });
  }

  // MongoDB unique index broken, e.g. two sign-ups with the same email at the same moment
  if (err.code === 11000) {
    return res.status(409).json({ error: "duplicate", message: "This already exists." });
  }

  // Invalid JSON in the request body
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ error: "invalid_json", message: "Request body is not valid JSON." });
  }

  console.error("[error]", req.method, req.originalUrl, err);
  res.status(500).json({ error: "internal_error", message: "Something went wrong on the server." });
}

// For URLs that don't match any route.
function notFound(req, res) {
  res.status(404).json({ error: "not_found", message: `No route for ${req.method} ${req.originalUrl}` });
}

module.exports = { errorHandler, notFound };
