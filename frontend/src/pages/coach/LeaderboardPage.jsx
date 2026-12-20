// Coach: ranked list of athletes for one test, with filters.
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { api } from "../../api/client";
import CoachFilters, { useFilters } from "../../components/CoachFilters";
import { DemoTag, ErrorMessage, Loading, PercentileBadge, TEST_NAMES, formatDate } from "../../components/ui";

const DEFAULT_FILTERS = { testType: "situp", ageGroup: "", gender: "", region: "", official: "" };

export default function LeaderboardPage() {
  const [filters, setFilter] = useFilters(DEFAULT_FILTERS);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const navigate = useNavigate();

  useEffect(() => {
    setError(null);
    api.getLeaderboard({ ...filters, limit: 100 }).then(setData).catch(setError);
    // filters is rebuilt every render, so depend on its values
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters.testType, filters.ageGroup, filters.gender, filters.region, filters.official]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="page-title">Leaderboard</h1>
        <p className="text-sm text-slate-500">
          Each athlete's best {TEST_NAMES[filters.testType].toLowerCase()} result, ranked by percentile (fair across ages and genders).
        </p>
      </div>

      <CoachFilters filters={filters} setFilter={setFilter} showRegion />
      <label className="flex items-center gap-2 text-sm text-slate-600">
        <input type="checkbox" checked={filters.official === "true"} onChange={(e) => setFilter("official", e.target.checked ? "true" : "")} />
        Only official tests (recorded live with the start signal)
      </label>
      <ErrorMessage error={error} />

      {!data ? (
        !error && <Loading />
      ) : data.entries.length === 0 ? (
        <div className="card text-center text-slate-500">No athletes match these filters yet.</div>
      ) : (
        <div className="card overflow-x-auto p-0">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="border-b border-slate-200 text-slate-500">
              <tr>
                <th className="whitespace-nowrap px-4 py-3">Rank</th>
                <th className="whitespace-nowrap px-4 py-3">Athlete</th>
                <th className="whitespace-nowrap px-4 py-3">Age / gender</th>
                <th className="whitespace-nowrap px-4 py-3">Region</th>
                <th className="whitespace-nowrap px-4 py-3">Score</th>
                <th className="whitespace-nowrap px-4 py-3">Percentile</th>
                <th className="whitespace-nowrap px-4 py-3">Tested</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.entries.map((e) => (
                <tr key={e.athleteId} onClick={() => navigate(`/coach/athletes/${e.athleteId}`)} className="cursor-pointer hover:bg-teal-50/50">
                  <td className="whitespace-nowrap px-4 py-3 font-bold text-slate-900">{e.rank <= 3 ? ["🥇", "🥈", "🥉"][e.rank - 1] : e.rank}</td>
                  <td className="whitespace-nowrap px-4 py-3 font-semibold text-teal-800">
                    {e.name} {e.isDemo && <DemoTag />}
                    {e.official && <span title="Official live test" className="ml-1">🏅</span>}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 capitalize">
                    {e.age} · {e.gender}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">{e.region}</td>
                  <td className="whitespace-nowrap px-4 py-3">
                    {filters.testType === "jump" ? (
                      <>
                        <b>{e.score}</b> <span className="text-slate-400">cm</span>
                      </>
                    ) : (
                      <>
                        <b>{e.score}</b> <span className="text-slate-400">/ {e.repCount} reps</span>
                      </>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">
                    <PercentileBadge percentile={e.percentile} />
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-slate-500">{formatDate(e.testedAt, false)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-slate-400">
        Score = good-form reps (vertical jump: best jump in cm). Results flagged by the cheat checks only appear after a coach
        approves them on the Review page. Click an athlete to see their videos and add them to your shortlist.
      </p>
    </div>
  );
}
