// Records a video in the browser with the MediaRecorder API.
// Steps: camera off -> camera preview -> 3-2-1 countdown -> recording -> onRecorded(blob, fileName, signal)
//
// Help for recording on a phone without a tripod:
//   - a body box on the screen ("fit your whole body inside the box"), spoken out loud
//   - a warning when the phone is tilted (phone tilt sensor)
//   - 720p at a limited bitrate, so uploads stay small on slow mobile internet
// Official tests (getSignal given): the recording starts with a random start signal,
// "raise both hands above your head N times", shown and spoken, then "Go!".
import { useEffect, useRef, useState } from "react";
import { askTiltPermission, usePhoneTilt } from "./usePhoneTilt";

const MAX_SECONDS = 90;              // stop automatically after this long
const COUNTDOWN_FROM = 3;
// Picture shown with the start command (official tests).
const SIGNAL_ICONS = { both_hands: "🙌", one_hand: "✋", clap: "👏" };
const VIDEO_BITS_PER_SECOND = 2_000_000; // about 15 MB per minute at 720p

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

// Read a sentence out loud (helps when the phone is a few metres away).
function speak(text) {
  if (!window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
}

// layout: "lying" (sit-ups, push-ups: wide box) or "standing" (squats, jump: tall box)
// getSignal: async () => { challengeId, action, count, instruction, signalSeconds } for official tests, or undefined
export default function VideoRecorder({ onRecorded, layout = "standing", getSignal }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const recorderRef = useRef(null);
  const chunksRef = useRef([]);
  const signalRef = useRef(null);

  // stage: "off" | "preview" | "countdown" | "recording"
  const [stage, setStage] = useState("off");
  const [facingMode, setFacingMode] = useState("environment"); // back camera on phones
  const [count, setCount] = useState(COUNTDOWN_FROM);
  const [seconds, setSeconds] = useState(0);
  const [signal, setSignal] = useState(null);
  const [error, setError] = useState(null);
  const tilt = usePhoneTilt(stage !== "off");

  // Recording needs a secure page (https or localhost).
  const supported = typeof window !== "undefined" && navigator.mediaDevices?.getUserMedia && window.MediaRecorder;

  function stopCamera() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }

  async function startCamera(mode = facingMode) {
    setError(null);
    stopCamera();
    await askTiltPermission();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: mode, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
        audio: false,
      });
      streamRef.current = stream;
      videoRef.current.srcObject = stream;
      setStage("preview");
      speak("Step back until your whole body fits inside the box.");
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

  // Official test: get a fresh random start signal from the server, then count down.
  async function beginCountdown() {
    setError(null);
    let newSignal = null;
    if (getSignal) {
      try {
        newSignal = await getSignal();
      } catch (err) {
        setError(err.message);
        return;
      }
    }
    signalRef.current = newSignal;
    setSignal(newSignal);
    setCount(COUNTDOWN_FROM);
    setStage("countdown");
    if (newSignal) speak(`When recording starts, stand facing the camera. ${newSignal.instruction}. Then start the test.`);
  }

  function startRecording() {
    const mimeType = pickMimeType();
    const recorder = new MediaRecorder(streamRef.current, {
      ...(mimeType ? { mimeType } : {}),
      videoBitsPerSecond: VIDEO_BITS_PER_SECOND,
    });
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
      onRecorded(blob, `recording.${ext}`, signalRef.current);
    };
    recorder.start(1000); // collect data every second
    recorderRef.current = recorder;
    setSeconds(0);
    setStage("recording");
    if (signalRef.current) speak(`Face the camera. ${signalRef.current.instruction}.`);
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

  // Recording timer + automatic stop (+ "Go!" when the start signal time is over).
  useEffect(() => {
    if (stage !== "recording") return;
    if (seconds >= MAX_SECONDS) {
      stopRecording();
      return;
    }
    if (signal && seconds === signal.signalSeconds) speak("Go! Start the test now.");
    const timer = setTimeout(() => setSeconds((s) => s + 1), 1000);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
  const inSignal = stage === "recording" && signal && seconds < signal.signalSeconds;
  const justStarted = stage === "recording" && signal && seconds >= signal.signalSeconds && seconds < signal.signalSeconds + 2;
  const showBox = stage === "preview" || stage === "countdown" || (stage === "recording" && !inSignal);
  // Body box: wide for lying tests, tall (with room above the head) for standing tests.
  const box = layout === "lying" ? "left-[6%] right-[6%] top-[25%] bottom-[10%]" : "left-[30%] right-[30%] top-[6%] bottom-[6%]";

  return (
    <div className="space-y-3">
      <div className="relative overflow-hidden rounded-2xl bg-slate-900" style={{ aspectRatio: "16 / 9" }}>
        <video ref={videoRef} autoPlay playsInline muted className={`h-full w-full object-contain ${stage === "off" ? "hidden" : ""}`} />

        {showBox && (
          <div className={`pointer-events-none absolute rounded-2xl border-4 border-dashed border-white/70 ${box}`}>
            <span className="absolute -top-0 left-1/2 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded bg-black/60 px-2 py-0.5 text-xs text-white">
              Fit your whole body inside the box
            </span>
          </div>
        )}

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
        {inSignal && (
          <div className="absolute inset-0 grid place-items-center bg-black/50 p-4 text-center text-white">
            <div>
              <p className="text-5xl">{SIGNAL_ICONS[signal.action] || "🙌"}</p>
              <p className="mt-2 text-2xl font-extrabold sm:text-3xl">{signal.instruction}</p>
              <p className="mt-1 text-base">Stand straight and face the camera</p>
              <p className="mt-2 text-lg">Then start the test in {signal.signalSeconds - seconds}s</p>
            </div>
          </div>
        )}
        {justStarted && (
          <div className="absolute inset-x-0 top-1/3 text-center text-6xl font-extrabold text-teal-300 drop-shadow">GO!</div>
        )}
        {stage === "recording" && (
          <div className="absolute left-3 top-3 flex items-center gap-2 rounded-full bg-black/60 px-3 py-1 text-sm font-semibold text-white">
            <span className="h-3 w-3 animate-pulse rounded-full bg-rose-500" /> REC {mm}:{ss}
          </div>
        )}
        {tilt && !tilt.ok && stage !== "off" && (
          <div className="absolute inset-x-3 bottom-3 rounded-xl bg-amber-500/95 px-3 py-2 text-center text-sm font-semibold text-white">
            📐 The phone is tilted ({tilt.lean > 25 ? `leaning ${tilt.lean}°` : `crooked ${tilt.crooked}°`}). Stand it up straight.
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
            <button type="button" className="btn-primary" onClick={beginCountdown}>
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
      <p className="text-xs text-slate-400">
        Recording stops automatically after {MAX_SECONDS} seconds. {tilt ? "" : "(Tilt warnings work on phones.)"}
      </p>
    </div>
  );
}
