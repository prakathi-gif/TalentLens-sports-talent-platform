// Central error handling: EVERY error from any route ends up here and becomes the same JSON shape:
//   { "error": "<code>", "message": "<readable text>", "details"?: [...], "requestId": "..." }
// Routes just `throw new AppError(...)` (or let an unexpected error happen); Express 5
// sends errors from async routes here automatically.
const multer = require("multer");
const config = require("../config");
const AppError = require("../utils/AppError");
const logger = require("../utils/logger");

// Turn any kind of error into { status, code, message, details }.
function describe(err) {
  if (err instanceof AppError) return { status: err.status, code: err.code, message: err.message, details: err.details };

  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") {
      // The coach ID upload has its own, smaller limit.
      const max = err.field === "document" ? config.coachVerification.maxDocumentMb : config.maxUploadMb;
      const what = err.field === "document" ? "The ID file" : "Video";
      return { status: 413, code: "file_too_large", message: `${what} is larger than ${max} MB.` };
    }
    return { status: 400, code: "invalid_upload", message: err.message };
  }

  // MongoDB unique index broken, e.g. two sign-ups with the same email at the same moment
  if (err.code === 11000) return { status: 409, code: "duplicate", message: "This already exists." };

  // Invalid JSON in the request body
  if (err.type === "entity.parse.failed") return { status: 400, code: "invalid_json", message: "Request body is not valid JSON." };
  if (err.type === "entity.too.large") return { status: 413, code: "body_too_large", message: "Request body is too large." };

  // Anything else is a bug or an outage. Don't show its details to the user.
  return { status: 500, code: "internal_error", message: "Something went wrong on the server." };
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  const { status, code, message, details } = describe(err);

  // Unexpected errors are logged with their full stack trace (the request logger
  // already logs one line for every request, including 4xx ones).
  if (status >= 500) logger.error("Request failed", { requestId: req.id, method: req.method, url: req.originalUrl, err });

  res.status(status).json({ error: code, message, details, requestId: req.id });
}

// For URLs that don't match any route.
function notFound(req, res) {
  res.status(404).json({ error: "not_found", message: `No route for ${req.method} ${req.originalUrl}`, requestId: req.id });
}

module.exports = { errorHandler, notFound };
