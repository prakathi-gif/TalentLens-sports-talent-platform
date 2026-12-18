// Records a video in the browser with the MediaRecorder API.
// Steps: camera off -> camera preview -> 3-2-1 countdown -> recording -> onRecorded(blob, fileName)
import { useEffect, useRef, useState } from "react";

const MAX_SECONDS = 90;      // stop automatically after this long
const COUNTDOWN_FROM = 3;

// Pick a video format this browser can record (Chrome/Edge/Firefox: webm, Safari: mp4).
function pickMimeType() {
  const options = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm", "video/mp4"];
  return options.find((type) => window.MediaRecorder?.isTypeSupported(type)) || "";
}

function cameraErrorMessage(err) {
  if (err.name === "NotAllowedError") return "Camera permission was denied. Allow camera access in your browser settings, or upload a video instead.";
  if (err.name === "NotFoundError") return "No camera was found on this device. Please upload a video instead.";
  return `Could not start the camera (${err.message}). Please upload a video instead.`;
}

export default function VideoRecorder({ onRecorded }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const recorderRef = useRef(null);
  const chunksRef = useRef([]);

  // stage: "off" | "preview" | "countdown" | "recording"
  const [stage, setStage] = useState("off");
  const [facingMode, setFacingMode] = useState("environment"); // back camera on phones
  const [count, setCount] = useState(COUNTDOWN_FROM);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState(null);

  // Recording needs a secure page (https or localhost).
  const supported = typeof window !== "undefined" && navigator.mediaDevices?.getUserMedia && window.MediaRecorder;

  function stopCamera() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }

  async function startCamera(mode = facingMode) {
    setError(null);
    stopCamera();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: mode, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      videoRef.current.srcObject = stream;
      setStage("preview");
    } catch (err) {
      setError(cameraErrorMessage(err));
      setStage("off");
    }
  }

  function switchCamera() {
    const next = facingMode === "environment" ? "user" : "environment";
    setFacingMode(next);
    startCamera(next);
  }

  function startRecording() {
    const mimeType = pickMimeType();
    const recorder = new MediaRecorder(streamRef.current, mimeType ? { mimeType } : undefined);
    chunksRef.current = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunksRef.current.push(e.data);
    };
    recorder.onstop = () => {
      const type = recorder.mimeType || "video/webm";
      const blob = new Blob(chunksRef.current, { type });
      const ext = type.includes("mp4") ? "mp4" : "webm";
      stopCamera();
      setStage("off");
      onRecorded(blob, `recording.${ext}`);
    };
    recorder.start(1000); // collect data every second
    recorderRef.current = recorder;
    setSeconds(0);
    setStage("recording");
  }

  function stopRecording() {
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
  }

  // 3-2-1 countdown, then start recording.
  useEffect(() => {
    if (stage !== "countdown") return;
    if (count === 0) {
      startRecording();
      return;
    }
    const timer = setTimeout(() => setCount((c) => c - 1), 1000);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, count]);

  // Recording timer + automatic stop.
  useEffect(() => {
    if (stage !== "recording") return;
    if (seconds >= MAX_SECONDS) {
      stopRecording();
      return;
    }
    const timer = setTimeout(() => setSeconds((s) => s + 1), 1000);
    return () => clearTimeout(timer);
  }, [stage, seconds]);

  // Turn the camera off when leaving the page.
  useEffect(() => () => stopCamera(), []);

  if (!supported) {
    return (
      <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
        Recording isn't available in this browser (it needs a secure https page). Please use "Upload a video" instead.
      </p>
    );
  }

  const mm = String(Math.floor(seconds / 60)).padStart(1, "0");
  const ss = String(seconds % 60).padStart(2, "0");

  return (
    <div className="space-y-3">
      <div className="relative overflow-hidden rounded-2xl bg-slate-900" style={{ aspectRatio: "16 / 9" }}>
        <video ref={videoRef} autoPlay playsInline muted className={`h-full w-full object-contain ${stage === "off" ? "hidden" : ""}`} />

        {stage === "off" && (
          <div className="absolute inset-0 grid place-items-center p-4 text-center text-slate-300">
            <p>Camera is off. Press "Start camera", then place your phone so your whole body is visible from the side.</p>
          </div>
        )}
        {stage === "countdown" && (
          <div className="absolute inset-0 grid place-items-center bg-black/40">
            <span className="text-8xl font-extrabold text-white drop-shadow">{count}</span>
          </div>
        )}
        {stage === "recording" && (
          <div className="absolute left-3 top-3 flex items-center gap-2 rounded-full bg-black/60 px-3 py-1 text-sm font-semibold text-white">
            <span className="h-3 w-3 animate-pulse rounded-full bg-rose-500" /> REC {mm}:{ss}
          </div>
        )}
      </div>

      {error && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}

      <div className="flex flex-wrap gap-2">
        {stage === "off" && (
          <button type="button" className="btn-primary" onClick={() => startCamera()}>
            Start camera
          </button>
        )}
        {stage === "preview" && (
          <>
            <button type="button" className="btn-primary" onClick={() => { setCount(COUNTDOWN_FROM); setStage("countdown"); }}>
              Start recording (3-2-1)
            </button>
            <button type="button" className="btn-secondary" onClick={switchCamera}>
              Switch camera
            </button>
          </>
        )}
        {stage === "countdown" && (
          <button type="button" className="btn-secondary" onClick={() => setStage("preview")}>
            Cancel
          </button>
        )}
        {stage === "recording" && (
          <button type="button" className="btn-danger" onClick={stopRecording}>
            Stop recording
          </button>
        )}
      </div>
      <p className="text-xs text-slate-400">Recording stops automatically after {MAX_SECONDS} seconds.</p>
    </div>
  );
}
