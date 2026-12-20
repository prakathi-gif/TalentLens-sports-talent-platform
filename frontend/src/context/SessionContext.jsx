// Who is logged in. Shared with every page through React Context.
//
// After login the backend gives us a JWT token + the user. We keep both in
// localStorage so a page refresh doesn't log you out, and give the token to the
// API client, which sends it with every request.
//
// session = { token, id, email, name, role, athleteId, coachStatus } or null (logged out)
// coachStatus (coaches only): unsubmitted / pending / verified / rejected
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api, onUnauthorized, setAuthToken } from "../api/client";
import { closeSocket } from "../api/socket";

const STORAGE_KEY = "talentlens-session";
const SessionContext = createContext(null);

function loadSession() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    // Ignore sessions from the old mock login (they have no token).
    if (!saved?.token) return null;
    setAuthToken(saved.token); // set it before the first page asks for data
    return saved;
  } catch {
    return null;
  }
}

function saveSession(session) {
  if (session) localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  else localStorage.removeItem(STORAGE_KEY);
  setAuthToken(session?.token || null);
}

export function SessionProvider({ children }) {
  const [session, setSession] = useState(loadSession);

  const logout = useCallback(() => {
    saveSession(null);
    closeSocket();
    setSession(null);
  }, []);

  // Call with the { token, user } that /api/auth/login or /register returns.
  function login({ token, user }) {
    const newSession = { token, ...user };
    saveSession(newSession);
    setSession(newSession);
  }

  // Change some user fields (e.g. athleteId after the profile is created).
  function updateUser(changes) {
    setSession((current) => {
      const updated = { ...current, ...changes };
      saveSession(updated);
      return updated;
    });
  }

  useEffect(() => {
    // If any request says "401 not logged in", the token has expired: log out.
    onUnauthorized(logout);
    // On page load, check the saved token is still valid and refresh the user's details.
    if (session?.token) api.me().then(({ user }) => updateUser(user)).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <SessionContext.Provider value={{ session, login, logout, updateUser }}>{children}</SessionContext.Provider>;
}

export function useSession() {
  return useContext(SessionContext);
}

// Where a logged-in user's app starts.
export function homePath(session) {
  if (session?.role === "coach") return session.coachStatus === "verified" ? "/coach/leaderboard" : "/coach/verify";
  if (session?.role === "athlete") return session.athleteId ? "/athlete/tests" : "/athlete/profile";
  return "/";
}
