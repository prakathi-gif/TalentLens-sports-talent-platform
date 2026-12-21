"""
All tunable settings for the CV service live here.
Change numbers in this file instead of editing the logic.
"""

import os

BASE_DIR = os.path.dirname(__file__)

# ---------------------------------------------------------------------------
# Pose model
# ---------------------------------------------------------------------------
# MediaPipe offers three pose models: "lite" (fastest), "full", "heavy" (most accurate).
POSE_MODEL_VARIANT = "full"

MODELS_DIR = os.path.join(BASE_DIR, "models")
POSE_MODEL_PATH = os.path.join(MODELS_DIR, f"pose_landmarker_{POSE_MODEL_VARIANT}.task")
POSE_MODEL_URL = (
    "https://storage.googleapis.com/mediapipe-models/pose_landmarker/"
    f"pose_landmarker_{POSE_MODEL_VARIANT}/float16/latest/"
    f"pose_landmarker_{POSE_MODEL_VARIANT}.task"
)

# Confidence values MediaPipe uses to decide if a person is detected/tracked (0..1).
MIN_DETECTION_CONFIDENCE = 0.5
MIN_TRACKING_CONFIDENCE = 0.5

# A video's reported frame rate is only trusted inside this range. Browser
# recordings often report nonsense (e.g. 1000 fps); then the real fps is
# measured from the frame timestamps instead.
MIN_VALID_FPS = 1
MAX_VALID_FPS = 120

# Look for up to this many people per frame (needed to detect "more than one person").
MAX_PEOPLE_TO_DETECT = 2

# ---------------------------------------------------------------------------
# Angle calculation
# ---------------------------------------------------------------------------
# A joint is only used if MediaPipe's "visibility" score for it is at least this.
MIN_LANDMARK_VISIBILITY = 0.5

# Average the angle over this many frames to remove jitter (1 = no smoothing).
SMOOTHING_WINDOW = 5

# ---------------------------------------------------------------------------
# Exercises: rep counting thresholds + form rules (all angles in degrees)
# ---------------------------------------------------------------------------
# Rep counting works the same for every exercise:
#   - "start" position: the main joint angle is LARGE (above start_angle)
#   - "peak"  position: the main joint angle is SMALL (below peak_angle)
#   One rep = start -> peak -> back to start.
#
# peak_angle is deliberately a bit loose so that shallow reps are still counted
# and then reported by the form checks (e.g. "not deep enough"), instead of
# silently disappearing.
EXERCISES = {
    "situp": {
        "label": "Sit-ups",
        # Hip angle = shoulder - hip - knee. Lying ~130-180, sitting up ~40-70.
        "joint": ("SHOULDER", "HIP", "KNEE"),
        "start_angle": 115,
        "peak_angle": 75,
        "start_lying": True,     # reps only start once the body is lying down (not while getting down)
        "min_rep_seconds": 0.7,  # faster than this every rep = suspicious (Stage 10)
        "form": {
            "max_peak_angle": 60,   # hip angle must get below this at the top
            "max_knee_angle": 140,  # knees should stay bent (knee angle below this)
        },
    },
    "pushup": {
        "label": "Push-ups",
        # Elbow angle = shoulder - elbow - wrist. Arms straight ~160-180, bottom ~70-90.
        "joint": ("SHOULDER", "ELBOW", "WRIST"),
        "start_angle": 150,
        "peak_angle": 110,
        "start_lying": True,
        "min_rep_seconds": 0.5,
        "form": {
            "max_peak_angle": 95,      # elbows must bend to about 90 deg
            "min_body_line_angle": 155,  # shoulder-hip-ankle should stay nearly straight
        },
    },
    "squat": {
        "label": "Squats",
        # Knee angle = hip - knee - ankle. Standing ~170-180, parallel ~90-100.
        "joint": ("HIP", "KNEE", "ANKLE"),
        "start_angle": 160,
        "peak_angle": 125,
        "min_rep_seconds": 0.7,
        "form": {
            "max_peak_angle": 100,       # knee angle must get below this (thighs ~parallel)
            "max_torso_lean_angle": 50,  # torso angle from vertical must stay below this
        },
    },
    # Stage 10. Not counted with angles like the others: see the JUMP settings below
    # and core/jump.py. "joint" is only used to show the knee angle on the video.
    "jump": {
        "label": "Vertical jump",
        "kind": "jump",
        "joint": ("HIP", "KNEE", "ANKLE"),
    },
}

# Readable feedback messages for each form problem.
FORM_MESSAGES = {
    "situp_not_high_enough": "Sit up higher - bring your chest closer to your knees.",
    "situp_legs_straight": "Keep your knees bent during the sit-up.",
    "pushup_not_low_enough": "Go lower - bend your elbows to about 90 degrees.",
    "pushup_hips_sagging": "Body not straight - your hips are sagging. Tighten your core.",
    "pushup_hips_raised": "Body not straight - your hips are too high. Keep a straight line.",
    "squat_not_deep_enough": "Not deep enough - lower until your thighs are parallel to the floor.",
    "squat_leaning_forward": "Leaning forward too much - keep your chest up.",
    "jump_stiff_landing": "Bend your knees when you land - it protects your joints.",
    "jump_moved": "Jump straight up - try to land where you took off.",
}

# ---------------------------------------------------------------------------
# Video quality check (runs before scoring)
# ---------------------------------------------------------------------------
QUALITY = {
    "min_duration_s": 3,            # video must be at least this long
    "min_detected_ratio": 0.6,      # a person must be found in 60% of frames
    "min_full_body_ratio": 0.6,     # full body must be visible in 60% of detected frames
    "max_multi_person_ratio": 0.2,  # fail if 2+ people appear in more than 20% of frames
}

# Joints that must be visible (on at least one side) for the "full body" check.
FULL_BODY_JOINTS = ("SHOULDER", "HIP", "KNEE", "ANKLE")

# ---------------------------------------------------------------------------
# Annotated output video
# ---------------------------------------------------------------------------
OUTPUT_DIR = os.path.join(BASE_DIR, "output")
ANNOTATED_DIR = os.path.join(OUTPUT_DIR, "annotated")  # used by the API
# Videos are encoded as H.264 (plays in every web browser) using the ffmpeg
# that comes with the imageio-ffmpeg package.
# CRF = quality: lower = better quality + bigger file. 18 (near lossless) .. 30 (small).
VIDEO_CRF = 26
FEEDBACK_DISPLAY_SECONDS = 1.5  # how long a rep's feedback stays on screen

# ---------------------------------------------------------------------------
# API service (FastAPI)
# ---------------------------------------------------------------------------
# Values can be overridden with environment variables (no secrets here).
HOST = os.getenv("CV_HOST", "127.0.0.1")
PORT = int(os.getenv("CV_PORT", "8000"))
# Public address of this service, used to build links to annotated videos.
PUBLIC_URL = os.getenv("CV_PUBLIC_URL", f"http://{HOST}:{PORT}")
# Stage 11: online this service is public, so a shared secret key (header X-API-Key) is
# required for /analyze and /videos. Same value as CV_API_KEY in the backend.
# Not set (my PC) = no key needed. A secret: set it as an environment variable, never here.
API_KEY = os.getenv("CV_API_KEY", "")
# Paths anyone may open without the key (health check and the API docs page).
PUBLIC_PATHS = {"/", "/health", "/docs", "/openapi.json"}

UPLOAD_DIR = os.path.join(BASE_DIR, "uploads")  # temporary copies of incoming videos
MAX_UPLOAD_MB = int(os.getenv("CV_MAX_UPLOAD_MB", "100"))
ALLOWED_VIDEO_EXTENSIONS = {".mp4", ".mov", ".webm", ".avi", ".mkv"}

# ---------------------------------------------------------------------------
# Stage 9: my own trained model - exercise classifier (Random Forest)
# ---------------------------------------------------------------------------
# It looks at the body keypoints and predicts WHICH exercise is being done,
# so the app can notice when the video doesn't match the chosen test.
#
# Training videos go in dataset/<label>/ (any of the video types above).
# Folder names are the labels the model learns. "other" = anything that is not
# one of the tests (standing, walking, stretching...).
DATASET_DIR = os.path.join(BASE_DIR, "dataset")
DATASET_CACHE_DIR = os.path.join(DATASET_DIR, ".cache")  # saved keypoints, so MediaPipe runs once per video
# "jump" is learned too once dataset/jump/ has videos (a label with no videos is skipped).
ML_LABELS = ["situp", "pushup", "squat", "jump", "other"]
EXERCISE_MODEL_PATH = os.path.join(MODELS_DIR, "exercise_classifier.joblib")

# The video is cut into overlapping windows; each window becomes one training example.
ML_WINDOW_SECONDS = 3.0         # about one or two reps
ML_WINDOW_STEP_SECONDS = 0.5    # a new window every 0.5 s
ML_MIN_VALID_RATIO = 0.5        # skip windows where the body was found in < 50% of frames

# Random Forest settings
ML_N_TREES = 200
ML_MAX_DEPTH = 12               # limits how detailed each tree gets (less overfitting)
ML_RANDOM_SEED = 42             # same data -> same model every time

# At prediction time: below this confidence the answer is "not sure".
ML_MIN_CONFIDENCE = 0.6

# ---------------------------------------------------------------------------
# Stage 10: vertical jump (see core/jump.py)
# ---------------------------------------------------------------------------
# Distances are fractions of the athlete's body height in the picture, so they
# work for any camera distance.
JUMP = {
    "air_start": 0.04,          # feet this far above the floor = clearly in the air
    "air_edge": 0.01,           # ...take-off / landing is where the feet cross this
    "min_flight_s": 0.15,       # shorter = a hop / noise, not a jump
    "max_flight_s": 1.2,        # longer = not a jump (stepped onto something?)
    "standing_knee_angle": 160, # knees straighter than this = standing tall
    "nose_to_foot_ratio": 0.92, # nose-to-floor distance is about 92% of a person's height
    # Form
    "landing_window_s": 0.4,    # look this long after landing for bent knees
    "max_landing_knee_angle": 160,
    "max_drift": 0.15,          # moving more than 15% of body height sideways = "jump straight up"
}
GRAVITY = 9.81  # m/s^2

# ---------------------------------------------------------------------------
# Stage 10: cheat detection -> "needs review" flag (see core/integrity.py)
# ---------------------------------------------------------------------------
# These never change the score. They only ask a coach to look at the video.
INTEGRITY = {
    # Video was cut / paused: a gap between frames much longer than normal.
    "max_frame_gap_s": 1.0,         # browser recordings sometimes skip ~0.3 s; a real cut is longer
    "frame_gap_factor": 3,          # ...and at least 3x the usual time between frames
    # A different person appears: the body suddenly jumps to another place / size.
    "switch_jump_ratio": 0.2,       # hip moves > 20% of the picture diagonal in one step
    "switch_stay_ratio": 0.15,      # ...and stays there (median before vs after)
    "switch_size_ratio": 1.6,       # or the body suddenly becomes 1.6x bigger / smaller
    "switch_context_frames": 10,
    # Every rep impossibly fast (fast-forwarded video?): needs at least this many reps.
    "min_reps_for_speed_check": 3,
    # Jump
    "max_jump_cm": 100,             # higher than world-class = not believable
    # Flight-time height vs. how far the hips rose (needs the athlete's height).
    # Slow motion makes flight time longer, so the flight-time height becomes far too big.
    "max_jump_ratio": 1.8,
    "min_jump_ratio": 0.4,
}

REVIEW_MESSAGES = {
    "exercise_mismatch": "The movement looks like {predicted}, not {selected} (model {confidence:.0%} sure).",
    "video_gap": "The video jumps {gap:.1f}s at {time:.1f}s - it may have been cut or paused.",
    "person_changed": "The person in the video seems to change at {time:.1f}s.",
    "reps_too_fast": "Reps are faster than humanly likely ({seconds:.2f}s each) - the video may be sped up.",
    "jump_too_high": "A {height:.0f} cm jump is higher than believable.",
    "live_check_failed": "Official test: the start signal wasn't done - asked: {command} {asked} times, the AI saw {seen}. The video may not have been recorded live.",
    "jump_timing_mismatch": "Flight time and body movement don't agree ({flight:.0f} cm vs {body:.0f} cm) - the video may be slowed down or sped up.",
}

# "Lying down" = the shoulder-to-hip line is tilted more than this from vertical.
# (Used by "start_lying" above: standing up or kneeling never starts a sit-up / push-up.)
LYING_TORSO_TILT = 50

# ---------------------------------------------------------------------------
# Live official test: the random start signal (see core/liveness.py)
# ---------------------------------------------------------------------------
# The app gives ONE random command at the start of the recording, e.g.
# "raise one hand 2 times" or "clap 3 times". A video recorded earlier can't know
# the command, so seeing it done proves the video was recorded live, just now.
# The backend sends the action, the count and how long the signal part lasts.
LIVENESS = {
    "extra_seconds": 1.0,    # also look a little after the signal time (people are slow)
    "min_up_seconds": 0.15,  # hands must stay up this long to count (ignores flicker)
    # Claps: distance between the wrists, measured in torso lengths (shoulder to hip).
    "clap_together": 0.3,    # closer than this = hands together
    "clap_apart": 0.5,       # further than this = hands apart again (ready for the next clap)
    # Facing the camera: shoulder width (left to right) at least this many torso lengths.
    # Side-on the shoulders overlap (~0.1); facing the camera they are ~0.7.
    "min_facing": 0.4,
    "min_knee_angle": 150,   # standing straight: knees at least this straight (squatting isn't)
    "clap_max_seconds": 0.25, # a clap = hands from apart to together within this time
}
# How each action is written in the "needs review" message.
SIGNAL_COMMANDS = {
    "both_hands": "raise both hands",
    "one_hand": "raise one hand",
    "clap": "clap",
}
