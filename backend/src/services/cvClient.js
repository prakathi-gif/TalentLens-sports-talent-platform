// Talks to the Python CV service (FastAPI, Stage 3) using Node's built-in fetch.
const fs = require("fs");
const path = require("path");
const config = require("../config");

// Send a video to POST /analyze and return the JSON result.
async function analyzeVideo(videoPath, testType) {
  const form = new FormData();
  form.append("video", await fs.openAsBlob(videoPath), path.basename(videoPath));
  form.append("test_type", testType);

  let response;
  try {
    response = await fetch(`${config.cvServiceUrl}/analyze`, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(config.cvTimeoutMs),
    });
  } catch (err) {
    if (err.name === "TimeoutError") throw new Error("The CV service took too long to analyse the video.");
    throw new Error(`Could not reach the CV service at ${config.cvServiceUrl}. Is it running?`);
  }

  const body = await response.json().catch(() => null);
  if (!response.ok) {
    // The CV service returns { error, message } for bad videos.
    throw new Error(body?.message || `CV service error (HTTP ${response.status}).`);
  }
  return body;
}

// Download a file (the annotated video) from the CV service and save it locally.
async function downloadFile(url, destinationPath) {
  const response = await fetch(url, { signal: AbortSignal.timeout(config.cvTimeoutMs) });
  if (!response.ok) throw new Error(`Could not download annotated video (HTTP ${response.status}).`);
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
