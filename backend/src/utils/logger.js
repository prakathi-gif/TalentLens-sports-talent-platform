// A tiny logger (no library needed). Every log line has a time, a level and a message,
// plus optional fields such as { requestId, jobId }.
//
//   logger.info("Job done", { jobId, score });
//   logger.error("Job failed", { jobId, err });
//
// LOG_FORMAT=pretty (default in development):  10:42:01 INFO  Job done  jobId=abc score=5
// LOG_FORMAT=json   (default in production):    {"time":"...","level":"info","msg":"Job done","jobId":"abc"}
// JSON lines are easy for log tools (Render, Docker, Grafana...) to search and filter.
const config = require("../config");

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };
const minLevel = LEVELS[config.logLevel] ?? LEVELS.info;

// Errors don't turn into JSON by themselves, so copy out the useful parts.
function prepare(fields) {
  const out = {};
  for (const [key, value] of Object.entries(fields)) {
    out[key] = value instanceof Error ? { message: value.message, stack: value.stack } : value;
  }
  return out;
}

function write(level, message, fields = {}) {
  if (LEVELS[level] < minLevel) return;
  const data = prepare(fields);
  const print = level === "error" ? console.error : console.log;

  if (config.logFormat === "json") {
    print(JSON.stringify({ time: new Date().toISOString(), level, msg: message, ...data }));
    return;
  }

  const time = new Date().toTimeString().slice(0, 8);
  const extras = Object.entries(data)
    .filter(([, value]) => value !== undefined && value !== null && typeof value !== "object")
    .map(([key, value]) => `${key}=${value}`)
    .join(" ");
  print(`${time} ${level.toUpperCase().padEnd(5)} ${message}${extras ? "  " + extras : ""}`);
  // In pretty mode, show an error's stack trace on its own lines.
  for (const value of Object.values(data)) if (value?.stack) print(value.stack);
}

module.exports = {
  debug: (message, fields) => write("debug", message, fields),
  info: (message, fields) => write("info", message, fields),
  warn: (message, fields) => write("warn", message, fields),
  error: (message, fields) => write("error", message, fields),
};
