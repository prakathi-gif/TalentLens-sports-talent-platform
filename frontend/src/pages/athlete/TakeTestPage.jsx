// One test: recording instructions, then record or upload a video, check it, and submit.
// Official test = recorded live here, starting with a random start signal (anti-cheat).
// Practice     = record or upload any video (doesn't count as "official" for coaches).
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api, uploadVideo } from "../../api/client";
import VideoRecorder from "../../components/VideoRecorder";
import { ErrorMessage, Loading } from "../../components/ui";

const MAX_UPLOAD_MB = 100;
const LYING_TESTS = ["situp", "pushup"]; // the camera box is wide for these
const ALLOWED_EXTENSIONS = ["mp4", "mov", "webm", "avi", "mkv"];

// Tips that apply to every test.
const GENERAL_TIPS = [
  { icon: "🧍", text: "Your whole body must be in the frame, head to feet." },
  { icon: "↔️", text: "Film from the side (side view), not from the front." },
  { icon: "💡", text: "Use good lighting and a plain background if possible." },
  { icon: "👤", text: "Only you in the video: no one else in the frame." },
  { icon: "📱", text: "Keep the phone still: lean it against something or use a stand." },
];

export default function TakeTestPage() {
  const { testId } = useParams();
  const navigate = useNavigate();

  const [test, setTest] = useState(null);
  const [official, setOfficial] = useState(true); // official (live) or practice
  const [mode, setMode] = useState("record");     // practice: "record" | "upload"
  const [video, setVideo] = useState(null);       // { blob, fileName, url, challengeId }
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    api
      .getTests()
      .then((tests) => {
        const found = tests.find((t) => t.id === testId);
        if (!found) navigate("/athlete/tests", { replace: true });
        setTest(found);
      })
      .catch(setError);
  }, [testId, navigate]);

  // Free the preview URL when the video changes or the page closes.
  useEffect(() => () => video && URL.revokeObjectURL(video.url), [video]);

  function chooseVideo(blob, fileName, signal) {
    setError(null);
    setVideo({ blob, fileName, url: URL.createObjectURL(blob), challengeId: signal?.challengeId || null });
  }

  function handleFileChosen(e) {
    const file = e.target.files[0];
    e.target.value = ""; // allow choosing the same file again
    if (!file) return;
    const ext = file.name.split(".").pop().toLowerCase();
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      setError(new Error(`Please choose a video file (${ALLOWED_EXTENSIONS.join(", ")}).`));
      return;
    }
    if (file.size > MAX_UPLOAD_MB * 1024 * 1024) {
      setError(new Error(`That video is larger than ${MAX_UPLOAD_MB} MB. Please record a shorter one.`));
      return;
    }
    chooseVideo(file, file.name);
  }

  async function submit() {
    setError(null);
    setProgress(0);
    try {
      const { jobId } = await uploadVideo({
        file: video.blob,
        fileName: video.fileName,
        testType: testId,
        challengeId: video.challengeId,
        onProgress: setProgress,
      });
      navigate(`/athlete/jobs/${jobId}`);
    } catch (err) {
      setError(err);
      setProgress(null);
    }
  }

  if (!test) return error ? <ErrorMessage error={error} /> : <Loading />;
  const uploading = progress !== null;

  return (
    <div className="space-y-5">
      <div>
        <Link to="/athlete/tests" className="text-sm text-teal-700 hover:underline">
          ← All tests
        </Link>
        <h1 className="page-title mt-1">{test.name}</h1>
        <p className="text-sm text-slate-500">
          {test.description}{" "}
          {test.unit === "cm"
            ? "Do 3 jumps in about 20 seconds - your best one counts."
            : `Do as many good reps as you can in about ${test.recommendedDurationS} seconds.`}
        </p>
      </div>

      {/* Instructions */}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="card">
          <h2 className="mb-2 font-bold">Before you start</h2>
          <ul className="space-y-2 text-sm">
            {GENERAL_TIPS.map((tip) => (
              <li key={tip.text} className="flex gap-2">
                <span>{tip.icon}</span> {tip.text}
              </li>
            ))}
          </ul>
        </div>
        <div className="card">
          <h2 className="mb-2 font-bold">How to do it</h2>
          <ol className="list-decimal space-y-2 pl-5 text-sm">
            {test.instructions.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </div>
      </div>

      {/* Record / upload */}
      <div className="card space-y-4">
        {!video ? (
          <>
            {/* Official (live) or practice */}
            <div className="grid gap-2 sm:grid-cols-2">
              {[
                [true, "🏅 Official test", "Recorded live here, with a start signal. Coaches can trust it."],
                [false, "🔁 Practice", "Record or upload any video, just to train."],
              ].map(([value, label, hint]) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => { setOfficial(value); setMode("record"); setError(null); }}
                  className={`rounded-xl border-2 p-3 text-left ${official === value ? "border-teal-600 bg-teal-50" : "border-slate-200 hover:bg-slate-50"}`}
                >
                  <p className="font-semibold">{label}</p>
                  <p className="text-xs text-slate-500">{hint}</p>
                </button>
              ))}
            </div>

            {official ? (
              <>
                <p className="rounded-xl bg-sky-50 p-3 text-sm text-sky-900">
                  When recording starts, the app tells you how many times to <b>raise both hands above your head</b> (standing,
                  in view of the camera). Then it says <b>"Go!"</b> and you do the test. This proves the video was recorded
                  just now.
                </p>
                <VideoRecorder
                  onRecorded={chooseVideo}
                  layout={LYING_TESTS.includes(testId) ? "lying" : "standing"}
                  getSignal={() => api.startChallenge(testId)}
                />
              </>
            ) : (
              <>
            <div className="flex gap-2 rounded-xl bg-slate-100 p-1">
              {[["record", "Record now"], ["upload", "Upload a video"]].map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => { setMode(value); setError(null); }}
                  className={`flex-1 rounded-lg py-2 text-sm font-semibold ${mode === value ? "bg-white text-teal-800 shadow-sm" : "text-slate-500"}`}
                >
                  {label}
                </button>
              ))}
            </div>

            {mode === "record" ? (
              <VideoRecorder onRecorded={chooseVideo} layout={LYING_TESTS.includes(testId) ? "lying" : "standing"} />
            ) : (
              <label className="flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 p-8 text-center hover:border-teal-500">
                <span className="text-3xl">📁</span>
                <span className="font-semibold">Choose a video</span>
                <span className="text-xs text-slate-500">MP4, MOV, WEBM, AVI or MKV · up to {MAX_UPLOAD_MB} MB</span>
                <input type="file" accept="video/*" className="hidden" onChange={handleFileChosen} data-testid="file-input" />
              </label>
            )}
              </>
            )}
          </>
        ) : (
          <>
            <h2 className="font-bold">Check your video {video.challengeId ? "(🏅 official test)" : "(practice)"}</h2>
            <p className="text-sm text-slate-500">Make sure your whole body is visible the whole time, then submit it.</p>
            <video src={video.url} controls playsInline className="max-h-[60vh] w-full rounded-2xl bg-slate-900" />

            {uploading && (
              <div>
                <div className="mb-1 flex justify-between text-sm text-slate-600">
                  <span>{progress < 100 ? "Uploading..." : "Upload complete. Starting analysis..."}</span>
                  <span>{progress}%</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-200">
                  <div className="h-full bg-teal-600 transition-all" style={{ width: `${progress}%` }} />
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn-primary" onClick={submit} disabled={uploading}>
                Submit for analysis
              </button>
              <button type="button" className="btn-secondary" onClick={() => setVideo(null)} disabled={uploading}>
                {official || mode === "record" ? "Record again" : "Choose another video"}
              </button>
            </div>
          </>
        )}
        <ErrorMessage error={error} />
      </div>
    </div>
  );
}
