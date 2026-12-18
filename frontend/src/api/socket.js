// One shared Socket.io connection for live job updates.
import { io } from "socket.io-client";
import { API_URL, getAuthToken } from "./client";

let socket = null;

function getSocket() {
  // auth as a function: it's read again on every (re)connect, so it always has the current token.
  if (!socket) socket = io(API_URL, { transports: ["websocket", "polling"], auth: (cb) => cb({ token: getAuthToken() }) });
  return socket;
}

// Called on log out, so the next user gets a fresh connection with their own token.
export function closeSocket() {
  if (socket) socket.close();
  socket = null;
}

const EVENTS = ["job:queued", "job:processing", "job:done", "job:failed"];

/**
 * Watch one job. onUpdate({ jobId, status, position, resultId, error }) is called
 * for every update. Returns a function that stops watching.
 */
export function watchJob(jobId, onUpdate) {
  const s = getSocket();
  const handler = (data) => {
    if (data.jobId === jobId) onUpdate(data);
  };
  const subscribe = () => s.emit("job:subscribe", jobId);

  EVENTS.forEach((event) => s.on(event, handler));
  s.on("connect", subscribe); // also re-subscribe after a reconnect
  if (s.connected) subscribe();

  return () => {
    EVENTS.forEach((event) => s.off(event, handler));
    s.off("connect", subscribe);
    s.emit("job:unsubscribe", jobId);
  };
}
