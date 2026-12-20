// All of the athlete's past tests, newest first, with their best score per test.
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { api } from "../../api/client";
import Badges from "../../components/Badges";
import { ErrorMessage, Loading, PercentileBadge, ReviewTag, ScoreText, TEST_NAMES, countsForRanking, formatDate } from "../../components/ui";
import { useSession } from "../../context/SessionContext";

export default function HistoryPage() {
  const { session } = useSession();
  const [results, setResults] = useState(null);
  const [badges, setBadges] = useState(null);
  const [filter, setFilter] = useState("");
  const [error, setError] = useState(null);

  useEffect(() => {
    api.getHistory(session.athleteId).then(setResults).catch(setError);
    api.getBadges(session.athleteId).then(setBadges).catch(() => {});
  }, [session.athleteId]);

  if (error) return <ErrorMessage error={error} />;
  if (!results) return <Loading />;

  // Best scored result per test type (results waiting for a coach don't count yet).
  const best = {};
  for (const r of results) {
    if (r.status === "ok" && countsForRanking(r) && (!best[r.testType] || r.score > best[r.testType].score)) best[r.testType] = r;
  }
  const shown = filter ? results.filter((r) => r.testType === filter) : results;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">Your test history</h1>
          <p className="text-sm text-slate-500">{results.length} test{results.length === 1 ? "" : "s"} taken</p>
        </div>
        <select className="input w-auto" value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="">All tests</option>
          {Object.entries(TEST_NAMES).map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </div>

      {Object.keys(best).length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Object.values(best).map((r) => (
            <Link key={r.testType} to={`/athlete/results/${r.id}`} className="card hover:border-teal-400">
              <p className="text-sm text-slate-500">Best {TEST_NAMES[r.testType]}</p>
              <p className="text-3xl font-extrabold">
                {r.score}
                {r.testType === "jump" && <span className="text-lg font-semibold text-slate-500"> cm</span>}
              </p>
              <PercentileBadge percentile={r.percentile} />
            </Link>
          ))}
        </div>
      )}

      {badges && (
        <div className="card">
          <h2 className="mb-1 font-bold">Your badges</h2>
          <Badges badges={badges} />
        </div>
      )}

      {shown.length === 0 ? (
        <div className="card text-center">
          <p className="mb-3 text-slate-500">No tests yet.</p>
          <Link to="/athlete/tests" className="btn-primary">
            Take your first test
          </Link>
        </div>
      ) : (
        <ul className="space-y-2">
          {shown.map((r) => (
            <li key={r.id}>
              <Link to={`/athlete/results/${r.id}`} className="card flex flex-wrap items-center gap-3 py-3 hover:border-teal-400">
                <div className="flex-1">
                  <p className="font-semibold">{TEST_NAMES[r.testType]}</p>
                  <p className="text-xs text-slate-500">{formatDate(r.createdAt)}</p>
                </div>
                {r.status === "ok" ? (
                  <>
                    <ScoreText result={r} />
                    <PercentileBadge percentile={r.percentile} />
                    <ReviewTag review={r.review} />
                  </>
                ) : (
                  <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800">Re-record needed</span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
