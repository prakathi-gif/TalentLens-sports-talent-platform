// Coach: results flagged by the cheat checks (Stage 10).
// A flagged result doesn't count (leaderboard, analytics, badges) until a coach approves it.
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { api } from "../../api/client";
import { ErrorMessage, Loading, ScoreText, TEST_NAMES, formatDate } from "../../components/ui";

const TABS = [
  { id: "pending", label: "Waiting" },
  { id: "approved", label: "Approved" },
  { id: "rejected", label: "Rejected" },
];

export default function ReviewsPage() {
  const [status, setStatus] = useState("pending");
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    setItems(null);
    setError(null);
    api.listReviews(status).then(setItems).catch(setError);
  }, [status]);

  async function decide(id, decision) {
    try {
      await api.reviewResult(id, decision, "");
      setItems((list) => list.filter((r) => r.id !== id)); // it moves to the other tab
    } catch (err) {
      setError(err);
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="page-title">Review flagged results</h1>
        <p className="text-sm text-slate-500">
          The AI cheat checks flag results that may not be genuine. Watch the video, then approve or reject. Flagged results don't count
          until approved.
        </p>
      </div>

      <div className="flex gap-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setStatus(t.id)}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium ${status === t.id ? "bg-teal-700 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <ErrorMessage error={error} />
      {!items ? (
        !error && <Loading />
      ) : items.length === 0 ? (
        <div className="card text-center text-slate-500">{status === "pending" ? "Nothing to review. 🎉" : "No results here yet."}</div>
      ) : (
        <ul className="space-y-3">
          {items.map((r) => (
            <li key={r.id} className="card space-y-2">
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex-1">
                  <Link to={`/coach/athletes/${r.athleteId}`} className="font-semibold text-teal-800 hover:underline">
                    {r.athlete.name}
                  </Link>
                  <p className="text-xs text-slate-500">
                    {TEST_NAMES[r.testType]} · {formatDate(r.createdAt)}
                  </p>
                </div>
                <ScoreText result={r} />
              </div>
              <ul className="list-disc space-y-1 pl-5 text-sm text-amber-900">
                {r.review.reasons.map((reason) => (
                  <li key={reason.code}>{reason.message}</li>
                ))}
              </ul>
              {r.review.reviewedByName && (
                <p className="text-xs text-slate-500">
                  Decided by {r.review.reviewedByName}
                  {r.review.note ? ` – “${r.review.note}”` : ""}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <Link to={`/coach/results/${r.id}`} className="btn-secondary">
                  ▶ Watch the video
                </Link>
                {status !== "approved" && (
                  <button type="button" className="btn-primary" onClick={() => decide(r.id, "approve")}>
                    Approve
                  </button>
                )}
                {status !== "rejected" && (
                  <button type="button" className="btn-secondary" onClick={() => decide(r.id, "reject")}>
                    Reject
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
