// Small shared UI pieces.

export function Spinner({ className = "h-6 w-6" }) {
  return <span className={`inline-block animate-spin rounded-full border-4 border-teal-200 border-t-teal-700 ${className}`} />;
}

export function Loading({ text = "Loading..." }) {
  return (
    <div className="flex items-center gap-3 py-10 text-slate-500">
      <Spinner /> {text}
    </div>
  );
}

// Shows an ApiError (or any Error) with its list of details, if any.
export function ErrorMessage({ error }) {
  if (!error) return null;
  return (
    <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
      <p className="font-medium">{error.message}</p>
      {error.details?.length > 0 && (
        <ul className="mt-1 list-disc pl-5">
          {error.details.map((d) => (
            <li key={d}>{d}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

// Coloured badge for a percentile, e.g. "Top 10%".
export function PercentileBadge({ percentile, size = "md" }) {
  if (percentile === null || percentile === undefined) return null;
  let color = "bg-slate-100 text-slate-700 ring-slate-200";
  let label = `${ordinal(percentile)} percentile`;
  if (percentile >= 90) {
    color = "bg-amber-100 text-amber-800 ring-amber-300";
    label = `Top ${100 - percentile}% · ${ordinal(percentile)} percentile`;
  } else if (percentile >= 75) color = "bg-teal-100 text-teal-800 ring-teal-300";
  else if (percentile >= 50) color = "bg-sky-100 text-sky-800 ring-sky-300";

  const sizing = size === "lg" ? "px-4 py-2 text-base" : "px-2.5 py-1 text-xs";
  return <span className={`inline-block whitespace-nowrap rounded-full font-semibold ring-1 ${color} ${sizing}`}>{label}</span>;
}

// 1 -> "1st", 22 -> "22nd", 13 -> "13th"
export function ordinal(n) {
  const rem100 = n % 100;
  if (rem100 >= 11 && rem100 <= 13) return `${n}th`;
  return n + ({ 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th");
}

export const TEST_NAMES = { situp: "Sit-ups", pushup: "Push-ups", squat: "Squats", jump: "Vertical jump" };

// The score in words: "34.5 cm" for the jump, "8 good / 10 reps" for the others.
export function ScoreText({ result }) {
  if (result.testType === "jump") return <span className="text-sm text-slate-600"><b>{result.score}</b> cm</span>;
  return (
    <span className="text-sm text-slate-600">
      <b>{result.goodRepCount}</b> good / {result.repCount} reps
    </span>
  );
}

// Stage 10: a flagged result waits for a coach. Old results have no review field.
export function countsForRanking(result) {
  return !["pending", "rejected"].includes(result.review?.status);
}

export function ReviewTag({ review }) {
  if (review?.status === "pending") {
    return <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800">⏳ Needs review</span>;
  }
  if (review?.status === "rejected") {
    return <span className="rounded-full bg-rose-100 px-2.5 py-1 text-xs font-semibold text-rose-800">Not counted</span>;
  }
  return null;
}

// withTime=false shows just the date, e.g. "18 Dec 2026"
export function formatDate(iso, withTime = true) {
  return new Date(iso).toLocaleString(undefined, withTime ? { dateStyle: "medium", timeStyle: "short" } : { dateStyle: "medium" });
}

// Small grey tag for demo data created by "npm run seed".
export function DemoTag() {
  return <span className="ml-1 rounded bg-slate-200 px-1.5 py-0.5 align-middle text-[10px] font-semibold uppercase text-slate-600">Demo</span>;
}
