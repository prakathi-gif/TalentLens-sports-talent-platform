// Result of one test: score, percentile, annotated video and per-rep feedback.
// Stage 10: the vertical jump (heights in cm) and the "needs review" box.
import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { api, mediaUrl } from "../../api/client";
import { DemoTag, ErrorMessage, Loading, PercentileBadge, TEST_NAMES, formatDate } from "../../components/ui";

const GENDER_WORD = { male: "male", female: "female", other: "" };

// viewer="coach" when a coach opens it: different back link, no "take the test again" buttons.
// How a start signal action is written ("both_hands" -> "raise both hands").
const SIGNAL_TEXT = { both_hands: "raise both hands", one_hand: "raise one hand", clap: "clap" };
const signalText = (live) => SIGNAL_TEXT[live?.action] || "raise both hands";

export default function ResultPage({ viewer = "athlete" }) {
  const { resultId } = useParams();
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const videoRef = useRef(null);

  useEffect(() => {
    api.getResult(resultId).then(setResult).catch(setError);
  }, [resultId]);

  if (error) return <ErrorMessage error={error} />;
  if (!result) return <Loading />;

  const testName = TEST_NAMES[result.testType];
  const isCoach = viewer === "coach";
  const isJump = result.testType === "jump";
  const repWord = isJump ? "jumps" : "reps";
  const backLink = isCoach
    ? { to: `/coach/athletes/${result.athleteId}`, label: `← ${result.athlete?.name || "Athlete"}` }
    : { to: "/athlete/history", label: "← History" };
  const retakeLink = `/athlete/tests/${result.testType}`;

  // Video couldn't be scored: show why, and ask to re-record.
  if (result.status === "rejected") {
    return (
      <div className="mx-auto max-w-lg space-y-4">
        <Link to={backLink.to} className="text-sm text-teal-700 hover:underline">
          {backLink.label}
        </Link>
        <h1 className="page-title">{testName} – {isCoach ? "video rejected" : "please re-record"}</h1>
        <div className="card space-y-3 border-amber-300 bg-amber-50">
          <p className="font-semibold text-amber-900">We couldn't score this video fairly.</p>
          <ul className="list-disc space-y-1 pl-5 text-sm text-amber-900">
            {result.quality.reasons.map((reason) => (
              <li key={reason}>{reason.charAt(0).toUpperCase() + reason.slice(1)}</li>
            ))}
          </ul>
        </div>
        {!isCoach && (
          <Link to={retakeLink} className="btn-primary">
            Record again
          </Link>
        )}
      </div>
    );
  }

  // Jump the video to the start of a rep.
  function playRep(rep) {
    if (!videoRef.current) return;
    videoRef.current.currentTime = rep.startTimeS;
    videoRef.current.play();
  }

  const group = `${GENDER_WORD[result.gender]} athletes aged ${result.ageGroup}`.trim();

  return (
    <div className="space-y-5">
      <div>
        <Link to={backLink.to} className="text-sm text-teal-700 hover:underline">
          {backLink.label}
        </Link>
        <h1 className="page-title mt-1">
          {isCoach && result.athlete ? `${result.athlete.name} – ` : ""}
          {testName} result {result.isDemo && <DemoTag />}
        </h1>
        <p className="text-sm text-slate-500">{formatDate(result.createdAt)}</p>
      </div>

      {result.review && result.review.status !== "none" && (
        <ReviewBox result={result} isCoach={isCoach} onChange={(review) => setResult({ ...result, review })} />
      )}

      {/* Score summary */}
      <div className="grid gap-4 sm:grid-cols-3">
        {isJump ? (
          <>
            <div className="card text-center">
              <p className="text-sm text-slate-500">Best jump</p>
              <p className="text-5xl font-extrabold text-teal-700">
                {result.score}
                <span className="text-2xl font-semibold text-slate-500"> cm</span>
              </p>
            </div>
            <div className="card text-center">
              <p className="text-sm text-slate-500">Jumps found</p>
              <p className="text-5xl font-extrabold text-slate-900">{result.repCount}</p>
            </div>
          </>
        ) : (
          <>
            <div className="card text-center">
              <p className="text-sm text-slate-500">Reps counted</p>
              <p className="text-5xl font-extrabold text-slate-900">{result.repCount}</p>
            </div>
            <div className="card text-center">
              <p className="text-sm text-slate-500">Good-form reps</p>
              <p className="text-5xl font-extrabold text-teal-700">{result.goodRepCount}</p>
            </div>
          </>
        )}
        <div className="card flex flex-col items-center justify-center gap-2 text-center">
          <p className="text-sm text-slate-500">Compared with {group}</p>
          {result.percentile !== null ? (
            <>
              <PercentileBadge percentile={result.percentile} size="lg" />
              <p className="text-xs text-slate-500">You scored better than about {result.percentile}% of them.</p>
            </>
          ) : (
            <p className="text-sm text-slate-500">No benchmark available.</p>
          )}
        </div>
      </div>
      <p className="text-xs text-slate-400">
        {isJump
          ? `Your score is your best jump (${result.score} cm), worked out from how long your feet were off the ground.`
          : `Your score is the number of ${result.scoreMetric === "goodReps" ? "good-form reps" : "reps"} (${result.score}).`}{" "}
        Percentiles currently use sample benchmark values, so treat them as an estimate.
      </p>

      {result.official ? (
        result.liveCheck?.passed ? (
          <p className="text-sm text-teal-700">🏅 Official test: recorded live (start signal done: {signalText(result.liveCheck)} {result.liveCheck.seen} times).</p>
        ) : (
          <p className="text-sm text-amber-800">
            🏅 Official test, but the start signal wasn't seen (asked: {signalText(result.liveCheck)} {result.liveCheck?.asked} times, the AI saw{" "}
            {result.liveCheck?.seen}).
          </p>
        )
      ) : (
        !result.isDemo && <p className="text-sm text-slate-500">🔁 Practice test (not an official live recording).</p>
      )}
      {result.exerciseCheck && <ExerciseCheck check={result.exerciseCheck} chosen={testName} />}

      {result.isDemo && (
        <p className="rounded-xl bg-slate-100 p-3 text-sm text-slate-600">This is demo data, so there is no video for this result.</p>
      )}

      {/* Annotated video */}
      {result.annotatedVideoUrl && (
        <div className="card space-y-2">
          <h2 className="font-bold">Your video with AI analysis</h2>
          <video ref={videoRef} src={mediaUrl(result.annotatedVideoUrl)} controls playsInline className="max-h-[70vh] w-full rounded-xl bg-slate-900" />
          <p className="text-xs text-slate-400">The skeleton shows what the AI saw. The counter goes up each time a rep is completed.</p>
        </div>
      )}

      {/* Feedback */}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="card">
          <h2 className="mb-3 font-bold">What to improve</h2>
          {result.summaryFeedback.length === 0 ? (
            <p className="text-sm text-teal-700">Great job! Every {isJump ? "jump" : "rep"} had good form. 🎉</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {result.summaryFeedback.map((f) => (
                <li key={f.message} className="rounded-lg bg-amber-50 p-2 text-amber-900">
                  {f.message} <span className="text-amber-700">({f.repsAffected} of {result.repCount} {repWord})</span>
                </li>
              ))}
            </ul>
          )}
          {result.repCount === 0 && (
            <p className="mt-2 text-sm text-slate-500">
              {isJump
                ? "No jumps were found. Stand still first, then jump straight up - with your whole body and some space above your head in the picture."
                : "No complete reps were found. Make sure you do the full movement, and that the camera sees you from the side."}
            </p>
          )}
        </div>

        <div className="card">
          <h2 className="mb-3 font-bold">{isJump ? "Jump by jump" : "Rep by rep"}</h2>
          {result.reps.length === 0 ? (
            <p className="text-sm text-slate-500">No {repWord} to show.</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">
              {result.reps.map((rep) => (
                <li key={rep.rep} className="flex items-start gap-3 py-2">
                  <span className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-bold ${rep.goodForm ? "bg-teal-100 text-teal-800" : "bg-amber-100 text-amber-800"}`}>
                    {rep.rep}
                  </span>
                  <div className="flex-1">
                    {isJump && (
                      <p className="font-semibold text-slate-900">
                        {rep.heightCm} cm <span className="font-normal text-slate-500">· {rep.flightTimeS}s in the air</span>
                      </p>
                    )}
                    <p className={rep.goodForm ? "text-teal-800" : "text-amber-900"}>{rep.goodForm ? "Good form" : rep.feedback.join(" ")}</p>
                    <p className="text-xs text-slate-400">
                      {rep.startTimeS}s – {rep.endTimeS}s
                    </p>
                  </div>
                  {result.annotatedVideoUrl && (
                    <button type="button" onClick={() => playRep(rep)} className="text-xs font-semibold text-teal-700 hover:underline">
                      ▶ Watch
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {!isCoach && (
        <div className="flex flex-wrap gap-2">
          <Link to={retakeLink} className="btn-primary">
            Take this test again
          </Link>
          <Link to="/athlete/tests" className="btn-secondary">
            Try another test
          </Link>
        </div>
      )}
    </div>
  );
}

// Stage 10: cheat checks. Athletes see why their result waits; coaches can decide here too.
function ReviewBox({ result, isCoach, onChange }) {
  const { review } = result;
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  async function decide(decision) {
    setSaving(true);
    setError(null);
    try {
      const updated = await api.reviewResult(result.id, decision, note);
      onChange(updated.review);
    } catch (err) {
      setError(err);
    } finally {
      setSaving(false);
    }
  }

  const style = {
    pending: "border-amber-300 bg-amber-50 text-amber-900",
    approved: "border-teal-300 bg-teal-50 text-teal-900",
    rejected: "border-rose-300 bg-rose-50 text-rose-900",
  }[review.status];
  const title = {
    pending: isCoach
      ? "⚠ Needs review - the cheat checks found something to look at"
      : "⏳ Waiting for a coach to check this video",
    approved: `✓ Checked and approved by ${review.reviewedByName || "a coach"}`,
    rejected: `✗ ${review.reviewedByName || "A coach"} decided this result doesn't count`,
  }[review.status];

  return (
    <div className={`card space-y-2 ${style}`}>
      <p className="font-semibold">{title}</p>
      {review.status === "pending" && !isCoach && (
        <p className="text-sm">Until then it doesn't count for the leaderboard or badges. You don't need to do anything.</p>
      )}
      <ul className="list-disc space-y-1 pl-5 text-sm">
        {review.reasons.map((r) => (
          <li key={r.code}>{r.message}</li>
        ))}
      </ul>
      {review.note && <p className="text-sm">Coach's note: “{review.note}”</p>}

      {isCoach && (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <input className="input flex-1" placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
          {review.status !== "approved" && (
            <button type="button" className="btn-primary" disabled={saving} onClick={() => decide("approve")}>
              Approve
            </button>
          )}
          {review.status !== "rejected" && (
            <button type="button" className="btn-secondary" disabled={saving} onClick={() => decide("reject")}>
              Reject
            </button>
          )}
        </div>
      )}
      <ErrorMessage error={error} />
    </div>
  );
}

// Stage 9: what my own trained model thinks the video shows.
function ExerciseCheck({ check, chosen }) {
  const name = (label) => (label === "other" ? "a different activity" : TEST_NAMES[label] || label);
  const percent = Math.round(check.confidence * 100);

  if (check.matchesSelected === true) {
    return <p className="text-sm text-teal-700">✓ AI exercise check: this looks like {name(check.predicted)} ({percent}% sure).</p>;
  }
  if (check.matchesSelected === false) {
    return (
      <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
        ⚠ AI exercise check: this video looks more like <strong>{name(check.predicted)}</strong> ({percent}% sure) than {chosen}. Please
        make sure the video shows the test you chose.
      </p>
    );
  }
  return (
    <p className="text-sm text-slate-500">
      AI exercise check: not sure which exercise this is (best guess {name(check.bestGuess)}, {percent}%).
    </p>
  );
}
