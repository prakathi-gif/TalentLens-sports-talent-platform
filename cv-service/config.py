"""
All tunable settings for the CV service live here.
Change numbers in this file instead of editing the logic.
"""

import os

# ---------------------------------------------------------------------------
# Pose model
# ---------------------------------------------------------------------------
# MediaPipe offers three pose models: "lite" (fastest), "full", "heavy" (most accurate).
POSE_MODEL_VARIANT = "full"

MODELS_DIR = os.path.join(os.path.dirname(__file__), "models")
POSE_MODEL_PATH = os.path.join(MODELS_DIR, f"pose_landmarker_{POSE_MODEL_VARIANT}.task")
POSE_MODEL_URL = (
    "https://storage.googleapis.com/mediapipe-models/pose_landmarker/"
    f"pose_landmarker_{POSE_MODEL_VARIANT}/float16/latest/"
    f"pose_landmarker_{POSE_MODEL_VARIANT}.task"
)

# Confidence values MediaPipe uses to decide if a person is detected/tracked (0..1).
MIN_DETECTION_CONFIDENCE = 0.5
MIN_TRACKING_CONFIDENCE = 0.5

# ---------------------------------------------------------------------------
# Angle calculation
# ---------------------------------------------------------------------------
# A joint is only used if MediaPipe's "visibility" score for it is at least this.
MIN_LANDMARK_VISIBILITY = 0.5

# Average the angle over this many frames to remove jitter (1 = no smoothing).
SMOOTHING_WINDOW = 5

# ---------------------------------------------------------------------------
# Rep counting thresholds (degrees)
# ---------------------------------------------------------------------------
# Every exercise uses the same idea:
#   - "start" position: the joint angle is LARGE  (above start_angle)
#   - "peak"  position: the joint angle is SMALL  (below peak_angle)
#   One rep = start -> peak -> back to start.
# The gap between the two thresholds stops tiny wobbles from counting as reps.
EXERCISES = {
    "situp": {
        # Hip angle = shoulder - hip - knee.
        # Lying flat on the back ~ 130-180 deg. Sitting up ~ 50-70 deg.
        "joint": ("SHOULDER", "HIP", "KNEE"),
        "start_angle": 115,  # lying back down: hip angle above this
        "peak_angle": 75,    # sat up: hip angle below this
    },
}
