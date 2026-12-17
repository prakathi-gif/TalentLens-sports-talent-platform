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
        "form": {
            "max_peak_angle": 100,       # knee angle must get below this (thighs ~parallel)
            "max_torso_lean_angle": 50,  # torso angle from vertical must stay below this
        },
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
# "avc1" = H.264, which plays in web browsers. Falls back to "mp4v" if unavailable.
VIDEO_CODECS = ["avc1", "mp4v"]
FEEDBACK_DISPLAY_SECONDS = 1.5  # how long a rep's feedback stays on screen

