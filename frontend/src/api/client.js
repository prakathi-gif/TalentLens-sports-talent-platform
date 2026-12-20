// All calls to the Express backend go through this file.
export const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";

// The backend returns { error, message, details? } on failure. We turn that into an Error.
export class ApiError extends Error {
  constructor(status, body) {
    super(body?.message || `Request failed (HTTP ${status})`);
    this.status = status;
    this.code = body?.error;
    this.details = body?.details || [];
  }
}

// ---- login token ----
// SessionContext calls setAuthToken() after login, and onUnauthorized() to be told
// when the server says the token is no longer valid (expired -> log out).
let authToken = null;
let unauthorizedHandler = null;

export function setAuthToken(token) {
  authToken = token;
}
export function getAuthToken() {
  return authToken;
}
export function onUnauthorized(handler) {
  unauthorizedHandler = handler;
}

function authHeaders() {
  return authToken ? { Authorization: `Bearer ${authToken}` } : {};
}

function handleError(status, data) {
  // 401 on a logged-in request = token expired or account gone. (Not on the login form itself.)
  if (status === 401 && authToken && unauthorizedHandler) unauthorizedHandler();
  return new ApiError(status, data);
}

async function request(method, path, body) {
  let response;
  try {
    response = await fetch(API_URL + path, {
      method,
      // FormData (files) is sent as it is; everything else as JSON.
      headers: { ...authHeaders(), ...(body && !(body instanceof FormData) ? { "Content-Type": "application/json" } : {}) },
      body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, { message: "Cannot reach the server. Is the backend running?" });
  }
  const text = await response.text();
  const data = text ? JSON.parse(text) : null;
  if (!response.ok) throw handleError(response.status, data);
  return data;
}

// Videos come back as "/media/..." paths; turn them into full URLs.
export function mediaUrl(path) {
  if (!path) return null;
  return path.startsWith("http") ? path : API_URL + path;
}

export const api = {
  // Login
  register: (data) => request("POST", "/api/auth/register", data),
  login: (email, password) => request("POST", "/api/auth/login", { email, password }),
  me: () => request("GET", "/api/auth/me"),

  getTests: () => request("GET", "/api/tests"),

  listAthletes: () => request("GET", "/api/athletes"),
  getAthlete: (id) => request("GET", `/api/athletes/${id}`),
  createAthlete: (data) => request("POST", "/api/athletes", data),
  updateAthlete: (id, data) => request("PUT", `/api/athletes/${id}`, data),
  getHistory: (id) => request("GET", `/api/athletes/${id}/results`),

  getBadges: (id) => request("GET", `/api/athletes/${id}/badges`),

  getJob: (id) => request("GET", `/api/jobs/${id}`),
  getResult: (id) => request("GET", `/api/results/${id}`),

  // Coach
  getAgeGroups: () => request("GET", "/api/age-groups"),
  getLeaderboard: (filters) => request("GET", `/api/leaderboard?${toQuery(filters)}`),
  getAnalytics: (filters) => request("GET", `/api/analytics?${toQuery(filters)}`),
  listShortlist: () => request("GET", "/api/shortlist"),
  addToShortlist: (data) => request("POST", "/api/shortlist", data),
  removeFromShortlist: (id) => request("DELETE", `/api/shortlist/${id}`),
  // Official test: a one-time random start signal ("raise both hands N times")
  startChallenge: (testType) => request("POST", "/api/challenges", { testType }),

  // Coach verification (coach ID checked by the admin)
  getCoachVerification: () => request("GET", "/api/coach/verification"),
  sendCoachVerification: (formData) => request("POST", "/api/coach/verification", formData),
  // Automatic check: a one-time link sent to an official email
  sendCoachEmailLink: (workEmail) => request("POST", "/api/coach/verification/email", { workEmail }),
  confirmCoachEmail: (token) => request("POST", "/api/coach/verification/email/confirm", { token }),

  // Stage 10: flagged results
  listReviews: (status) => request("GET", `/api/reviews?status=${status}`),
  reviewResult: (id, decision, note) => request("POST", `/api/reviews/${id}`, { decision, note }),
};

// { testType: "situp", gender: "" } -> "testType=situp" (empty values are left out)
function toQuery(params) {
  return new URLSearchParams(Object.entries(params).filter(([, v]) => v !== "" && v !== undefined && v !== null)).toString();
}

/**
 * Upload a video. Uses XMLHttpRequest (not fetch) because only XHR reports
 * upload progress, which matters for big videos on slow mobile connections.
 * onProgress(percent) is called while uploading. Resolves to { jobId, status, position }.
 */
// challengeId: official tests only (the start code from api.startChallenge).
export function uploadVideo({ file, fileName, testType, challengeId, onProgress }) {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    form.append("testType", testType); // the athlete comes from the login token
    if (challengeId) form.append("challengeId", challengeId);
    form.append("video", file, fileName);

    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_URL}/api/uploads`);
    if (authToken) xhr.setRequestHeader("Authorization", `Bearer ${authToken}`);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      let data = null;
      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        /* not JSON */
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data);
      else reject(handleError(xhr.status, data));
    };
    xhr.onerror = () => reject(new ApiError(0, { message: "Upload failed. Check your connection and try again." }));
    xhr.send(form);
  });
}
