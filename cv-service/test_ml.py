"""
Quick self-check for the Stage 9 model code. No video needed.
Run:  python test_ml.py
"""

import math
import os
import tempfile

import config
from core.pose_extractor import LANDMARK_NAMES
from ml import exercise_classifier
from ml.features import FEATURE_NAMES, frame_features, video_windows


def body(points):
    """33 landmarks (normalised 0..1); the named LEFT/RIGHT parts get these positions."""
    landmarks = [{"x": 0.5, "y": 0.5, "z": 0.0, "visibility": 0.0} for _ in LANDMARK_NAMES]
    for part, (x, y) in points.items():
        for side in ("LEFT", "RIGHT"):
            landmarks[LANDMARK_NAMES.index(f"{side}_{part}")] = {"x": x, "y": y, "z": 0.0, "visibility": 0.99}
    return landmarks


standing = body({"SHOULDER": (0.5, 0.3), "ELBOW": (0.5, 0.45), "WRIST": (0.5, 0.55),
                 "HIP": (0.5, 0.55), "KNEE": (0.5, 0.75), "ANKLE": (0.5, 0.95)})
lying = body({"SHOULDER": (0.2, 0.8), "ELBOW": (0.25, 0.85), "WRIST": (0.3, 0.9),
              "HIP": (0.5, 0.8), "KNEE": (0.7, 0.8), "ANKLE": (0.9, 0.8)})

# --- Per-frame measurements ---
f = dict(zip(["elbow", "hip", "knee", "torso_tilt", "leg_tilt", "wrist", "hip_above_ankle"],
             frame_features(standing, 1000, 1000)))
assert f["torso_tilt"] < 5 and f["leg_tilt"] < 5, f                 # standing = upright
assert round(f["knee"]) == 180 and f["hip_above_ankle"] > 1.5, f    # straight legs, hip high
f = dict(zip(["elbow", "hip", "knee", "torso_tilt", "leg_tilt", "wrist", "hip_above_ankle"],
             frame_features(lying, 1000, 1000)))
assert f["torso_tilt"] > 85 and abs(f["hip_above_ankle"]) < 0.1, f  # lying flat
assert all(math.isnan(v) for v in frame_features(None, 1000, 1000))  # no person -> all missing
print("frame_features: OK")

# --- Windows: 5 s at 30 fps, standing <-> lying every second ---
frames = [{"frame": i, "time_ms": int(i * 1000 / 30), "num_people": 1,
           "landmarks": standing if (i // 30) % 2 == 0 else lying} for i in range(150)]
keypoints = {"fps": 30, "width": 1000, "height": 1000, "frames": frames}
X, starts = video_windows(keypoints)
expected = int((frames[-1]["time_ms"] / 1000 - config.ML_WINDOW_SECONDS) / config.ML_WINDOW_STEP_SECONDS) + 1
assert X.shape == (expected, len(FEATURE_NAMES)), X.shape
assert starts[0] == 0 and starts[1] == config.ML_WINDOW_STEP_SECONDS
print(f"video_windows: OK ({X.shape[0]} windows x {X.shape[1]} features)")

# Windows where nobody is visible are skipped.
empty = {"fps": 30, "width": 1000, "height": 1000,
         "frames": [{**fr, "landmarks": None} for fr in frames]}
assert video_windows(empty)[0].shape[0] == 0
print("video_windows (no person): OK")

# --- No trained model -> check_exercise returns None (the service still works) ---
real_path = config.EXERCISE_MODEL_PATH
config.EXERCISE_MODEL_PATH = os.path.join(tempfile.gettempdir(), "no-such-model.joblib")
exercise_classifier._bundle = None
assert exercise_classifier.check_exercise(keypoints, "squat") is None
config.EXERCISE_MODEL_PATH = real_path
exercise_classifier._bundle = None
print("check_exercise without a model: OK")

# --- With the trained model (if it exists) the answer has the right shape ---
if os.path.exists(real_path):
    result = exercise_classifier.check_exercise(keypoints, "squat")
    assert set(result) >= {"predicted", "confidence", "matches_selected", "probabilities"}, result
    assert abs(sum(result["probabilities"].values()) - 1) < 0.01
    print("check_exercise with the trained model: OK", {k: result[k] for k in ("best_guess", "confidence")})
else:
    print("check_exercise with the trained model: skipped (run python -m ml.train first)")

print("\nAll checks passed.")
