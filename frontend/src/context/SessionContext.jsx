// Mock login for now: we just remember the chosen role (and athlete id / coach id)
// in localStorage. Stage 7 replaces this with real JWT login.
import { createContext, useContext, useState } from "react";

const STORAGE_KEY = "talentlens-session";
const SessionContext = createContext(null);

function loadSession() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || null;
  } catch {
    return null;
  }
}

export function SessionProvider({ children }) {
  // session = { role: "athlete", athleteId, name } or { role: "coach", coachId, name } or null
  const [session, setSession] = useState(loadSession);

  function login(newSession) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(newSession));
    setSession(newSession);
  }

  function logout() {
    localStorage.removeItem(STORAGE_KEY);
    setSession(null);
  }

  return <SessionContext.Provider value={{ session, login, logout }}>{children}</SessionContext.Provider>;
}

export function useSession() {
  return useContext(SessionContext);
}
