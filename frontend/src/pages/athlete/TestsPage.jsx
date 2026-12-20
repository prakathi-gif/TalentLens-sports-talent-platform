// Choose which fitness test to take.
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { api } from "../../api/client";
import { ErrorMessage, Loading } from "../../components/ui";

const ICONS = { situp: "🧘", pushup: "💪", squat: "🏋️", jump: "🦘" };
// A colour for each test card.
const COLORS = {
  situp: "from-sky-500 to-indigo-500",
  pushup: "from-orange-500 to-rose-500",
  squat: "from-teal-500 to-emerald-500",
  jump: "from-violet-500 to-fuchsia-500",
};

export default function TestsPage() {
  const [tests, setTests] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    api.getTests().then(setTests).catch(setError);
  }, []);

  if (error) return <ErrorMessage error={error} />;
  if (!tests) return <Loading />;

  return (
    <div>
      <h1 className="page-title">Choose a fitness test</h1>
      <p className="mb-5 text-sm text-slate-500">Each test takes about a minute. You can record in the browser or upload a video.</p>

      <div className="grid gap-5 sm:grid-cols-2">
        {tests.map((test) => (
          <Link key={test.id} to={`/athlete/tests/${test.id}`}
            className="group overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm transition duration-200 hover:-translate-y-1 hover:shadow-xl">
            <div className={`relative flex h-28 items-end bg-linear-to-br ${COLORS[test.id] || "from-slate-500 to-slate-700"} p-5`}>
              <span className="absolute -right-3 -top-4 text-8xl opacity-20 transition group-hover:scale-110" aria-hidden="true">
                {ICONS[test.id] || "🏃"}
              </span>
              <span className="text-5xl drop-shadow" aria-hidden="true">{ICONS[test.id] || "🏃"}</span>
            </div>
            <div className="p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-extrabold text-slate-900">{test.name}</h2>
                <span className="text-sm font-bold text-teal-600 transition group-hover:translate-x-1">Start →</span>
              </div>
              <p className="mt-1 text-sm text-slate-500">{test.description}</p>
              <div className="mt-4 flex flex-wrap gap-2 text-xs font-semibold">
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-600">⏱ ≈ {test.recommendedDurationS} s</span>
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-600">📏 counts {test.unit}</span>
              </div>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
