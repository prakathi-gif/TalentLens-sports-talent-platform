"""
TalentLens CV service (FastAPI).

Endpoints:
  GET  /health            - is the service up and is the pose model present?
  POST /analyze           - upload a video + test type, get rep count, feedback and annotated video
  GET  /videos/<file>     - download / stream an annotated video

Run:   python main.py
Docs:  http://127.0.0.1:8000/docs   (interactive page to try the API in the browser)
"""

import logging
import os
import hmac
import uuid
from enum import Enum
from typing import Optional

import uvicorn
from fastapi import FastAPI, File, Form, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

import config
from core.analyzer import analyze_video
from core.pose_extractor import extract_keypoints
from ml.exercise_classifier import model_info

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("cv-service")

os.makedirs(config.UPLOAD_DIR, exist_ok=True)
os.makedirs(config.ANNOTATED_DIR, exist_ok=True)

app = FastAPI(title="TalentLens CV Service", version="1.0.0")

# Allowed test types, built from config.py. Using an Enum makes the /docs page
# show a dropdown (situp / pushup / squat) instead of a free text box.
TestType = Enum("TestType", {name: name for name in config.EXERCISES}, type=str)
# The live start signal actions (official tests).
SignalAction = Enum("SignalAction", {name: name for name in config.SIGNAL_COMMANDS}, type=str)

# Online: only callers with the shared secret key (our backend) may analyse or download videos.
@app.middleware("http")
async def require_api_key(request: Request, call_next):
    if config.API_KEY and request.url.path not in config.PUBLIC_PATHS:
        given = request.headers.get("x-api-key", "")
        if not hmac.compare_digest(given.encode(), config.API_KEY.encode()):   # same time for any wrong key
            return JSONResponse(status_code=401, content={"error": "unauthorized", "message": "Missing or wrong API key."})
    return await call_next(request)


@app.get("/", include_in_schema=False)
def root():
    return {"service": "TalentLens CV service", "health": "/health", "docs": "/docs"}


# Annotated videos are served as static files, e.g. /videos/<id>.mp4
app.mount("/videos", StaticFiles(directory=config.ANNOTATED_DIR), name="videos")


# ---------------------------------------------------------------------------
# Errors: every error is returned as {"error": "<code>", "message": "<readable text>"}
# ---------------------------------------------------------------------------
class CVError(Exception):
    def __init__(self, status_code, code, message):
        self.status_code, self.code, self.message = status_code, code, message


@app.exception_handler(CVError)
async def handle_cv_error(request: Request, exc: CVError):
    log.warning("%s %s -> %s: %s", request.method, request.url.path, exc.code, exc.message)
    return JSONResponse(status_code=exc.status_code, content={"error": exc.code, "message": exc.message})


@app.exception_handler(RequestValidationError)
async def handle_validation_error(request: Request, exc: RequestValidationError):
    # e.g. the "video" or "test_type" field is missing from the form
    missing = [str(e["loc"][-1]) for e in exc.errors()]

    # A test_type that isn't in the list gets its own clear message.
    bad_type = next((e for e in exc.errors() if e["loc"][-1] == "test_type" and e["type"] == "enum"), None)
    if bad_type:
        return JSONResponse(
            status_code=400,
            content={"error": "invalid_test_type",
                     "message": f"Unknown test type '{bad_type['input']}'. "
                                f"Use one of: {', '.join(config.EXERCISES)}."},
        )

    return JSONResponse(
        status_code=400,
        content={"error": "invalid_request", "message": f"Missing or invalid field(s): {', '.join(missing)}"},
    )


@app.exception_handler(Exception)
async def handle_unexpected_error(request: Request, exc: Exception):
    log.exception("Unexpected error on %s %s", request.method, request.url.path)
    return JSONResponse(
        status_code=500,
        content={"error": "internal_error", "message": "Something went wrong while analysing the video."},
    )


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------
@app.get("/health")
def health():
    return {
        "status": "ok",
        "model_loaded": os.path.exists(config.POSE_MODEL_PATH),
        "exercises": list(config.EXERCISES),
        # Stage 9: my trained exercise classifier (null until `python -m ml.train` has been run)
        "exercise_model": model_info(),
    }


def _error_doc(description, code, message):
    """Describe one error response for the /docs page."""
    return {"description": description,
            "content": {"application/json": {"example": {"error": code, "message": message}}}}


@app.post(
    "/analyze",
    summary="Analyse an exercise video",
    responses={
        200: {"description": "Analysis finished. Check `status`: \"ok\" (scored) or "
                             "\"rejected\" (video quality too low - see `quality.message`)."},
        400: _error_doc("Bad input (missing field, unknown test type, wrong file type, empty file)",
                        "invalid_file_type", "File type '.txt' not supported. Use: .avi, .mkv, .mov, .mp4, .webm."),
        413: _error_doc("Video too large", "file_too_large", "Video is larger than 100 MB."),
        422: _error_doc("Video could not be read", "unreadable_video",
                        "The video file could not be read. It may be corrupted."),
        500: _error_doc("Unexpected server error", "internal_error",
                        "Something went wrong while analysing the video."),
    },
)
def analyze(
    video: UploadFile = File(..., description="The exercise video"),
    test_type: TestType = Form(..., description="Which fitness test is in the video"),
    include_keypoints: bool = Form(
        False, description="Also return per-frame angles and keypoints (large - for charts/debugging)"),
    athlete_height_cm: Optional[float] = Form(
        None, gt=50, lt=260, description="Athlete's height in cm (optional). The jump test uses it to "
                                         "double-check the jump height."),
    challenge_action: Optional[SignalAction] = Form(
        None, description="Official tests: the start signal the athlete was asked to do "
                          "(both_hands / one_hand / clap)."),
    challenge_count: Optional[int] = Form(
        None, ge=1, le=9, description="Official tests: how many times (the live start signal)."),
    challenge_seconds: float = Form(
        8, ge=2, le=30, description="Official tests: how long the start signal part lasts, in seconds."),
):
    # Note: this is a normal `def` (not `async def`) so FastAPI runs the slow
    # video processing in a background thread and the server stays responsive.

    # 1. Validate inputs (test_type is already checked by the TestType dropdown)
    test_type = test_type.value
    ext = os.path.splitext(video.filename or "")[1].lower()
    if ext not in config.ALLOWED_VIDEO_EXTENSIONS:
        raise CVError(400, "invalid_file_type",
                      f"File type '{ext or 'unknown'}' not supported. "
                      f"Use: {', '.join(sorted(config.ALLOWED_VIDEO_EXTENSIONS))}.")

    analysis_id = uuid.uuid4().hex
    upload_path = os.path.join(config.UPLOAD_DIR, analysis_id + ext)
    annotated_name = f"{analysis_id}.mp4"
    annotated_path = os.path.join(config.ANNOTATED_DIR, annotated_name)

    log.info("Analyze %s: test=%s file=%s", analysis_id, test_type, video.filename)
    try:
        # 2. Save the upload (with a size limit)
        _save_upload(video, upload_path)

        # 3. Read the video and find the body in each frame
        try:
            keypoints = extract_keypoints(upload_path)
        except ValueError:
            raise CVError(422, "unreadable_video", "The video file could not be read. It may be corrupted.")
        if not keypoints["frames"]:
            raise CVError(422, "unreadable_video", "The video has no frames that could be read.")

        # 4. Quality check, rep counting, form feedback, annotated video
        result = analyze_video(upload_path, test_type, annotated_path, keypoints=keypoints,
                               athlete_height_cm=athlete_height_cm,
                               challenge_action=challenge_action.value if challenge_action else None,
                               challenge_count=challenge_count, challenge_seconds=challenge_seconds)
    finally:
        # We don't need our temporary copy of the upload any more.
        if os.path.exists(upload_path):
            os.remove(upload_path)

    # 5. Build the response
    result["analysis_id"] = analysis_id
    if result["annotated_video"]:
        result["annotated_video_path"] = result.pop("annotated_video")
        result["annotated_video_url"] = f"{config.PUBLIC_URL}/videos/{annotated_name}"
    else:
        result.pop("annotated_video")
        result["annotated_video_path"] = None
        result["annotated_video_url"] = None
    # Per-frame data is large, so it's only included when asked for.
    angles = result.pop("angles", None)
    if include_keypoints:
        result["angles"] = angles
        result["keypoints"] = keypoints["frames"]

    log.info("Analyze %s: status=%s reps=%s review=%s", analysis_id, result["status"], result["rep_count"],
             bool(result["review"] and result["review"]["needs_review"]))
    return result


def _save_upload(upload: UploadFile, path):
    """Copy the uploaded file to disk in chunks, stopping if it gets too big."""
    max_bytes = config.MAX_UPLOAD_MB * 1024 * 1024
    written = 0
    with open(path, "wb") as out:
        while chunk := upload.file.read(1024 * 1024):  # 1 MB at a time
            written += len(chunk)
            if written > max_bytes:
                raise CVError(413, "file_too_large", f"Video is larger than {config.MAX_UPLOAD_MB} MB.")
            out.write(chunk)
    if written == 0:
        raise CVError(400, "empty_file", "The uploaded video file is empty.")


if __name__ == "__main__":
    uvicorn.run("main:app", host=config.HOST, port=config.PORT)
