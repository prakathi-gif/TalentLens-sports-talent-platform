// Talks to the Python CV service (FastAPI, Stage 3) using Node's built-in fetch.
//
// Every error says whether trying again could help (err.retryable), so the
// queue knows whether to retry the job:
//   retryable: CV service down or restarting, server error (HTTP 5xx), download problem
//   not retryable: the video itself is bad (HTTP 4xx), or analysis took too long
const fs = require("fs");
const path = require("path");
const config = require("../config");

// Online the CV service is public, so it asks for a shared secret key (CV_API_KEY).
const authHeaders = () => (config.cvApiKey ? { "X-API-Key": config.cvApiKey } : {});

function cvError(message, retryable) {
  return Object.assign(new Error(message), { retryable });
}

// Send a video to POST /analyze and return the JSON result.
// heightCm (optional) lets the jump test double-check its measurement.
// challenge (official tests): { action, count, signalSeconds } - the start signal to check.
async function analyzeVideo(videoPath, testType, heightCm, challenge) {
  const form = new FormData();
  form.append("video", await fs.openAsBlob(videoPath), path.basename(videoPath));
  form.append("test_type", testType);
  if (heightCm) form.append("athlete_height_cm", String(heightCm));
  if (challenge) {
    form.append("challenge_action", challenge.action);
    form.append("challenge_count", String(challenge.count));
    form.append("challenge_seconds", String(challenge.signalSeconds));
  }

  let response;
  try {
    response = await fetch(`${config.cvServiceUrl}/analyze`, {
      method: "POST",
      body: form,
      headers: authHeaders(),
      signal: AbortSignal.timeout(config.cvTimeoutMs),
    });
  } catch (err) {
    if (err.name === "TimeoutError") throw cvError("The CV service took too long to analyse the video.", false);
    throw cvError(`Could not reach the CV service at ${config.cvServiceUrl}. Is it running?`, true);
  }

  const body = await response.json().catch(() => null);
  if (!response.ok) {
    // The CV service returns { error, message } for bad videos.
    throw cvError(body?.message || `CV service error (HTTP ${response.status}).`, response.status >= 500);
  }
  return body;
}

// Download a file (the annotated video) from the CV service and save it locally.
// Only the file name is taken from the CV's link: we always download from OUR CV service
// address, so a wrong link can never make the backend fetch some other website.
async function downloadFile(url, destinationPath) {
  const fileName = path.basename(new URL(url, config.cvServiceUrl).pathname);
  let response;
  try {
    response = await fetch(`${config.cvServiceUrl}/videos/${encodeURIComponent(fileName)}`, {
      headers: authHeaders(),
      signal: AbortSignal.timeout(config.cvTimeoutMs),
    });
  } catch {
    throw cvError("Could not download the annotated video from the CV service.", true);
  }
  if (!response.ok) throw cvError(`Could not download annotated video (HTTP ${response.status}).`, true);
  fs.mkdirSync(path.dirname(destinationPath), { recursive: true });
  await fs.promises.writeFile(destinationPath, Buffer.from(await response.arrayBuffer()));
}

// Is the CV service up? Used by GET /api/health.
async function checkHealth() {
  try {
    const response = await fetch(`${config.cvServiceUrl}/health`, { signal: AbortSignal.timeout(3000) });
    return response.ok ? await response.json() : { status: "error" };
  } catch {
    return { status: "unreachable" };
  }
}

module.exports = { analyzeVideo, downloadFile, checkHealth };
