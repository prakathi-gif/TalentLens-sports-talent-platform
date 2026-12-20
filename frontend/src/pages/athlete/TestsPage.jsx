// Choose which fitness test to take.
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { api } from "../../api/client";
import { ErrorMessage, Loading } from "../../components/ui";

const ICONS = { situp: "🧘", pushup: "💪", squat: "🏋️", jump: "🦘" };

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

      <div className="grid gap-4 sm:grid-cols-3">
        {tests.map((test) => (
          <Link key={test.id} to={`/athlete/tests/${test.id}`} className="card group transition hover:border-teal-400 hover:shadow-md">
            <div className="mb-3 text-4xl">{ICONS[test.id] || "🏃"}</div>
            <h2 className="text-lg font-bold group-hover:text-teal-800">{test.name}</h2>
            <p className="text-sm text-slate-500">{test.description}</p>
            <p className="mt-3 text-xs font-medium text-slate-400">≈ {test.recommendedDurationS} seconds · counts {test.unit}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
