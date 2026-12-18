// Coach: one athlete's profile, badges, best scores and all results, plus the shortlist button.
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { api } from "../../api/client";
import Badges from "../../components/Badges";
import { DemoTag, ErrorMessage, Loading, PercentileBadge, TEST_NAMES, formatDate } from "../../components/ui";
import { useSession } from "../../context/SessionContext";

export default function AthleteDetailPage() {
  const { athleteId } = useParams();
  const { session } = useSession();
  const [athlete, setAthlete] = useState(null);
  const [results, setResults] = useState([]);
  const [badges, setBadges] = useState(null);
  const [shortlistEntry, setShortlistEntry] = useState(null);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    Promise.all([api.getAthlete(athleteId), api.getHistory(athleteId), api.getBadges(athleteId), api.listShortlist(session.coachId)])
      .then(([a, r, b, shortlist]) => {
        setAthlete(a);
        setResults(r);
        setBadges(b);
        setShortlistEntry(shortlist.find((s) => s.athleteId === athleteId) || null);
      })
      .catch(setError);
  }, [athleteId, session.coachId]);

  async function addToShortlist() {
    setSaving(true);
    setError(null);
    try {
      setShortlistEntry(await api.addToShortlist({ coachId: session.coachId, athleteId, note }));
      setNote("");
    } catch (err) {
      setError(err);
    } finally {
      setSaving(false);
    }
  }

  async function removeFromShortlist() {
    setSaving(true);
    try {
      await api.removeFromShortlist(shortlistEntry.id);
      setShortlistEntry(null);
    } catch (err) {
      setError(err);
    } finally {
      setSaving(false);
    }
  }

  if (error && !athlete) return <ErrorMessage error={error} />;
  if (!athlete) return <Loading />;

  // Best scored result per test.
  const best = {};
  for (const r of results) {
    if (r.status === "ok" && (!best[r.testType] || r.percentile > best[r.testType].percentile)) best[r.testType] = r;
  }

  return (
    <div className="space-y-5">
      <div>
        <Link to="/coach/leaderboard" className="text-sm text-teal-700 hover:underline">
          ← Leaderboard
        </Link>
        <h1 className="page-title mt-1">
          {athlete.name} {athlete.isDemo && <DemoTag />}
        </h1>
        <p className="text-sm text-slate-500">
          {athlete.age} years · <span className="capitalize">{athlete.gender}</span> · {athlete.region} · {athlete.heightCm} cm
        </p>
      </div>

      {/* Shortlist */}
      <div className="card">
        {shortlistEntry ? (
          <div className="flex flex-wrap items-center gap-3">
            <span className="rounded-full bg-teal-100 px-3 py-1 text-sm font-semibold text-teal-800">★ On your shortlist</span>
            {shortlistEntry.note && <span className="text-sm text-slate-600">"{shortlistEntry.note}"</span>}
            <button type="button" className="btn-secondary ml-auto" onClick={removeFromShortlist} disabled={saving}>
              Remove from shortlist
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <input className="input flex-1" placeholder="Note (optional), e.g. Strong core, invite to trials" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
            <button type="button" className="btn-primary" onClick={addToShortlist} disabled={saving}>
              ☆ Add to shortlist
            </button>
          </div>
        )}
        <ErrorMessage error={error} />
      </div>

      {/* Best per test */}
      <div className="grid gap-3 sm:grid-cols-3">
        {Object.entries(TEST_NAMES).map(([id, name]) => (
          <div key={id} className="card">
            <p className="text-sm text-slate-500">Best {name}</p>
            {best[id] ? (
              <>
                <p className="text-3xl font-extrabold">{best[id].score}</p>
                <PercentileBadge percentile={best[id].percentile} />
              </>
            ) : (
              <p className="mt-2 text-sm text-slate-400">Not tested yet</p>
            )}
          </div>
        ))}
      </div>

      <div className="card">
        <h2 className="mb-2 font-bold">Badges</h2>
        <Badges badges={badges} compact />
      </div>

      {/* All results */}
      <div className="card">
        <h2 className="mb-3 font-bold">All test results ({results.length})</h2>
        {results.length === 0 ? (
          <p className="text-sm text-slate-500">No tests yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {results.map((r) => (
              <li key={r.id}>
                <Link to={`/coach/results/${r.id}`} className="flex flex-wrap items-center gap-3 py-3 hover:bg-slate-50">
                  <div className="flex-1">
                    <p className="font-semibold">{TEST_NAMES[r.testType]}</p>
                    <p className="text-xs text-slate-500">
                      {formatDate(r.createdAt)} {r.annotatedVideoUrl ? "· 🎥 video" : ""}
                    </p>
                  </div>
                  {r.status === "ok" ? (
                    <>
                      <span className="text-sm text-slate-600">
                        <b>{r.goodRepCount}</b> good / {r.repCount} reps
                      </span>
                      <PercentileBadge percentile={r.percentile} />
                    </>
                  ) : (
                    <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800">Rejected video</span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
