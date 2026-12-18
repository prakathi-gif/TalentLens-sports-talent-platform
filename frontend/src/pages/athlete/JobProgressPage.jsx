// Live progress while the video is analysed (Socket.io), then go to the result.
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api } from "../../api/client";
import { watchJob } from "../../api/socket";
import { ErrorMessage, Spinner, TEST_NAMES } from "../../components/ui";

const STEPS = [
  { status: "uploaded", label: "Video uploaded" },
  { status: "queued", label: "Waiting in the queue" },
  { status: "processing", label: "AI is analysing your video" },
  { status: "done", label: "Results ready" },
];
const ORDER = { queued: 1, processing: 2, done: 3, failed: 3 };

export default function JobProgressPage() {
  const { jobId } = useParams();
  const navigate = useNavigate();
  const [job, setJob] = useState(null); // { status, position, resultId, error, testType }
  const [error, setError] = useState(null);
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    let active = true;
    const apply = (update) => active && setJob((old) => ({ ...old, ...update }));

    // 1. Current status from the API, 2. live updates from Socket.io,
    // 3. a slow backup check every 5 s in case the live connection drops.
    api.getJob(jobId).then(apply).catch((err) => active && setError(err));
    const stopWatching = watchJob(jobId, apply);
    const backup = setInterval(() => api.getJob(jobId).then(apply).catch(() => {}), 5000);

    return () => {
      active = false;
      stopWatching();
      clearInterval(backup);
    };
  }, [jobId]);

  // Finished: open the result page.
  useEffect(() => {
    if (job?.status === "done" && job.resultId) {
      const timer = setTimeout(() => navigate(`/athlete/results/${job.resultId}`, { replace: true }), 800);
      return () => clearTimeout(timer);
    }
  }, [job, navigate]);

  // Elapsed-time counter while waiting.
  useEffect(() => {
    if (job?.status === "done" || job?.status === "failed") return;
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [job?.status]);

  if (error) return <ErrorMessage error={error} />;

  const status = job?.status || "queued";
  const current = ORDER[status] ?? 1;

  return (
    <div className="mx-auto max-w-lg">
      <h1 className="page-title">{job?.testType ? `${TEST_NAMES[job.testType]} test` : "Your test"}</h1>
      <p className="mb-5 text-sm text-slate-500">This usually takes 10–60 seconds. You can keep this page open.</p>

      <div className="card">
        <ol className="space-y-4">
          {STEPS.map((step, index) => {
            const isDone = index < current || (index === current && status === "done");
            const isActive = index === current && status !== "done" && status !== "failed";
            const isFailed = index === current && status === "failed";
            return (
              <li key={step.status} className="flex items-center gap-3">
                <span
                  className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-bold ${
                    isDone ? "bg-teal-600 text-white" : isFailed ? "bg-rose-600 text-white" : isActive ? "bg-teal-50" : "bg-slate-100 text-slate-400"
                  }`}
                >
                  {isDone ? "✓" : isFailed ? "✕" : isActive ? <Spinner className="h-5 w-5" /> : index + 1}
                </span>
                <span className={isActive || isDone ? "font-semibold" : "text-slate-400"}>
                  {isFailed ? "Analysis failed" : step.label}
                  {isActive && status === "queued" && job?.position > 1 && (
                    <span className="ml-2 text-sm font-normal text-slate-500">({job.position - 1} ahead of you)</span>
                  )}
                </span>
              </li>
            );
          })}
        </ol>

        {/* The backend retries a failed analysis automatically (e.g. if the AI service restarted). */}
        {status !== "done" && status !== "failed" && job?.lastError && job.attempts >= 1 && (
          <p className="mt-5 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
            ⚠ The last try didn't work ({job.lastError}). Trying again automatically
            {status === "processing" ? ` (try ${job.attempts})` : ` (try ${job.attempts + 1})`}...
          </p>
        )}

        {status !== "done" && status !== "failed" && <p className="mt-5 text-xs text-slate-400">Elapsed: {seconds}s</p>}

        {status === "failed" && (
          <div className="mt-5 space-y-3">
            <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{job.error || "Something went wrong."}</p>
            <Link to={job?.testType ? `/athlete/tests/${job.testType}` : "/athlete/tests"} className="btn-primary">
              Try again
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
