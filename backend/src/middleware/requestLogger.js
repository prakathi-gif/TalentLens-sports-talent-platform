// Gives every request an id and logs it when it finishes:
//   10:42:01 INFO  POST /api/uploads 202  ms=35 requestId=4f1c... userId=9a2b...
//
// The id is also sent back in the X-Request-Id header and in error responses,
// so if a user reports "it said something went wrong", the logs show exactly what happened.
const crypto = require("crypto");
const logger = require("../utils/logger");

function requestLogger(req, res, next) {
  // Use the id from a proxy in front of us if it sent one, otherwise make one.
  const incoming = req.get("x-request-id");
  req.id = incoming && /^[\w-]{1,64}$/.test(incoming) ? incoming : crypto.randomUUID();
  res.setHeader("X-Request-Id", req.id);

  const start = Date.now();
  res.on("finish", () => {
    const fields = { ms: Date.now() - start, requestId: req.id, userId: req.user?.id };
    const line = `${req.method} ${req.originalUrl} ${res.statusCode}`;
    // Health checks run every few seconds: only show them when debugging.
    if (req.originalUrl === "/api/health") logger.debug(line, fields);
    else if (res.statusCode >= 500) logger.error(line, fields);
    else if (res.statusCode >= 400) logger.warn(line, fields);
    else logger.info(line, fields);
  });
  next();
}

module.exports = { requestLogger };
