// Coach: analytics dashboard - summary numbers, top performers by region, score distribution.
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { api } from "../../api/client";
import CoachFilters, { useFilters } from "../../components/CoachFilters";
import { ChartCard, DistributionChart, DistributionTable, RegionChart, RegionTable } from "../../components/charts";
import { ErrorMessage, Loading, TEST_NAMES } from "../../components/ui";

const DEFAULT_FILTERS = { testType: "situp", ageGroup: "", gender: "" };

function StatTile({ label, value, hint }) {
  return (
    <div className="card">
      <p className="text-sm text-slate-500">{label}</p>
      <p className="text-3xl font-extrabold text-slate-900">{value ?? "–"}</p>
      {hint && <p className="text-xs text-slate-400">{hint}</p>}
    </div>
  );
}

export default function AnalyticsPage() {
  const [filters, setFilter] = useFilters(DEFAULT_FILTERS);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    setError(null);
    api.getAnalytics(filters).then(setData).catch(setError);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters.testType, filters.ageGroup, filters.gender]);

  const testName = TEST_NAMES[filters.testType];
  const unit = filters.testType === "jump" ? "cm" : "good-form reps";

  return (
    <div className="space-y-4">
      <div>
        <h1 className="page-title">Analytics</h1>
        <p className="text-sm text-slate-500">Based on each athlete's best {testName.toLowerCase()} result.</p>
      </div>

      <CoachFilters filters={filters} setFilter={setFilter} />
      <ErrorMessage error={error} />

      {!data ? (
        !error && <Loading />
      ) : data.summary.athletesTested === 0 ? (
        <div className="card text-center text-slate-500">No {testName.toLowerCase()} results match these filters yet.</div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatTile label="Athletes tested" value={data.summary.athletesTested} />
            <StatTile
              label="Tests taken"
              value={data.summary.testsTaken}
              hint={`${data.summary.testsRejected} needed re-recording · ${data.summary.testsNeedingReview} waiting for review`}
            />
            <StatTile label="Average percentile" value={data.summary.averagePercentile} hint="50 = typical for age group" />
            <StatTile label="Top 10% athletes" value={data.summary.top10Count} hint="90th percentile or above" />
          </div>

          <ChartCard
            title="Top performers by region"
            subtitle="Average percentile of each region's athletes. Hover a bar to see its best athlete."
            table={<RegionTable data={data.byRegion} />}
          >
            <RegionChart data={data.byRegion} />
          </ChartCard>

          <div className="card">
            <h2 className="mb-3 font-bold">Best athlete in each region</h2>
            <ul className="grid gap-2 sm:grid-cols-2">
              {data.byRegion.map((r) => (
                <li key={r.region} className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-sm">
                  <span className="text-slate-500">{r.region}</span>
                  <Link to={`/coach/athletes/${r.topAthlete.athleteId}`} className="font-semibold text-teal-800 hover:underline">
                    {r.topAthlete.name} · {r.topAthlete.percentile}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <ChartCard
            title={`${testName} score distribution`}
            subtitle={`How many athletes scored in each range (${unit}).`}
            table={<DistributionTable data={data.distribution} unit={unit} />}
          >
            <DistributionChart data={data.distribution} unit={unit} />
          </ChartCard>
        </>
      )}
    </div>
  );
}
