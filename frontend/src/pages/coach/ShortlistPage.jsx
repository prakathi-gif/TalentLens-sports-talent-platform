// Coach: athletes this coach has shortlisted.
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { api } from "../../api/client";
import { DemoTag, ErrorMessage, Loading, formatDate } from "../../components/ui";
import { useSession } from "../../context/SessionContext";

export default function ShortlistPage() {
  const { session } = useSession();
  const [entries, setEntries] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    api.listShortlist(session.coachId).then(setEntries).catch(setError);
  }, [session.coachId]);

  async function remove(id) {
    try {
      await api.removeFromShortlist(id);
      setEntries((list) => list.filter((e) => e.id !== id));
    } catch (err) {
      setError(err);
    }
  }

  if (!entries) return error ? <ErrorMessage error={error} /> : <Loading />;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="page-title">My shortlist</h1>
        <p className="text-sm text-slate-500">
          {entries.length} athlete{entries.length === 1 ? "" : "s"} shortlisted
        </p>
      </div>
      <ErrorMessage error={error} />

      {entries.length === 0 ? (
        <div className="card text-center">
          <p className="mb-3 text-slate-500">No one on your shortlist yet.</p>
          <Link to="/coach/leaderboard" className="btn-primary">
            Browse the leaderboard
          </Link>
        </div>
      ) : (
        <ul className="space-y-2">
          {entries.map((e) => (
            <li key={e.id} className="card flex flex-wrap items-center gap-3 py-3">
              <div className="flex-1">
                <Link to={`/coach/athletes/${e.athleteId}`} className="font-semibold text-teal-800 hover:underline">
                  {e.athlete?.name || "Unknown athlete"}
                </Link>{" "}
                {e.athlete?.isDemo && <DemoTag />}
                <p className="text-sm capitalize text-slate-500">
                  {e.athlete ? `${e.athlete.age} · ${e.athlete.gender} · ${e.athlete.region}` : ""}
                </p>
                {e.note && <p className="mt-1 text-sm text-slate-700">"{e.note}"</p>}
              </div>
              <span className="text-xs text-slate-400">Added {formatDate(e.createdAt)}</span>
              <button type="button" className="btn-secondary" onClick={() => remove(e.id)}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
