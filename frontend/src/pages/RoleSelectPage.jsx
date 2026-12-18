// Start page: choose Athlete or Coach. This is a MOCK login (no password) until Stage 7.
import { useEffect, useState } from "react";
import { Navigate, useNavigate } from "react-router";
import { api } from "../api/client";
import { ErrorMessage } from "../components/ui";
import { useSession } from "../context/SessionContext";

export default function RoleSelectPage() {
  const { session, login } = useSession();
  const navigate = useNavigate();
  const [athletes, setAthletes] = useState([]);
  const [selectedAthleteId, setSelectedAthleteId] = useState("");
  const [coachName, setCoachName] = useState("");
  const [error, setError] = useState(null);

  useEffect(() => {
    api.listAthletes().then(setAthletes).catch(setError);
  }, []);

  // Already "logged in"? Go straight to the right home page.
  if (session?.role === "athlete") return <Navigate to={session.athleteId ? "/athlete/tests" : "/athlete/profile"} replace />;
  if (session?.role === "coach") return <Navigate to="/coach" replace />;

  function startNewAthlete() {
    login({ role: "athlete", athleteId: null, name: "New athlete" });
    navigate("/athlete/profile");
  }

  function continueAsAthlete() {
    const athlete = athletes.find((a) => a.id === selectedAthleteId);
    if (!athlete) return;
    login({ role: "athlete", athleteId: athlete.id, name: athlete.name });
    navigate("/athlete/tests");
  }

  function continueAsCoach(e) {
    e.preventDefault();
    const name = coachName.trim();
    if (!name) return;
    // Mock coach id made from the name, e.g. "Ravi Kumar" -> "coach-ravi-kumar"
    const coachId = "coach-" + name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
    login({ role: "coach", coachId, name });
    navigate("/coach");
  }

  return (
    <div className="space-y-6">
      <section className="py-4 text-center">
        <h1 className="text-3xl font-extrabold text-slate-900 sm:text-4xl">Find sporting talent, anywhere.</h1>
        <p className="mx-auto mt-3 max-w-2xl text-slate-600">
          Record a fitness test on your phone. TalentLens uses AI to count your reps, check your form and compare
          your score with athletes of your age, so coaches can spot talent from every corner of India.
        </p>
        <p className="mt-2 text-xs text-slate-400">Based on Smart India Hackathon 2025 problem statement SIH25073</p>
      </section>

      <ErrorMessage error={error} />

      <div className="grid gap-4 md:grid-cols-2">
        {/* Athlete */}
        <div className="card flex flex-col gap-4">
          <div>
            <h2 className="text-xl font-bold">I'm an athlete</h2>
            <p className="text-sm text-slate-500">Take fitness tests and see your score.</p>
          </div>
          <button className="btn-primary" onClick={startNewAthlete}>
            Create my profile
          </button>
          {athletes.length > 0 && (
            <div className="border-t border-slate-100 pt-4">
              <label className="label" htmlFor="existing">
                Or continue as an existing athlete
              </label>
              <div className="flex gap-2">
                <select id="existing" className="input" value={selectedAthleteId} onChange={(e) => setSelectedAthleteId(e.target.value)}>
                  <option value="">Choose your name...</option>
                  {athletes.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.region})
                    </option>
                  ))}
                </select>
                <button className="btn-secondary" onClick={continueAsAthlete} disabled={!selectedAthleteId}>
                  Go
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Coach */}
        <form className="card flex flex-col gap-4" onSubmit={continueAsCoach}>
          <div>
            <h2 className="text-xl font-bold">I'm a coach / official</h2>
            <p className="text-sm text-slate-500">View the leaderboard and shortlist athletes.</p>
          </div>
          <div>
            <label className="label" htmlFor="coachName">
              Your name
            </label>
            <input id="coachName" className="input" value={coachName} onChange={(e) => setCoachName(e.target.value)} placeholder="e.g. Ravi Kumar" />
          </div>
          <button className="btn-secondary" disabled={!coachName.trim()}>
            Continue as coach
          </button>
        </form>
      </div>

      <p className="text-center text-xs text-slate-400">Demo login: no password yet. Secure sign-in comes in a later version.</p>
    </div>
  );
}
