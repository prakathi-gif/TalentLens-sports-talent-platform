// An error with an HTTP status and a short code, e.g.
//   throw new AppError(404, "athlete_not_found", "No athlete with that id.");
// The error handler turns it into: { "error": "athlete_not_found", "message": "..." }
class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details; // optional, e.g. a list of validation problems
  }
}

module.exports = AppError;
