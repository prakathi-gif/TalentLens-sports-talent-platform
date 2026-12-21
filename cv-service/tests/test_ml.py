"""The exercise classifier code (Stage 9). No video needed."""

import math
import os

import pytest

import config
from core.pose_extractor import LANDMARK_NAMES
from ml import exercise_classifier
from ml.features import FEATURE_NAMES, frame_features, video_windows

NAMES = ["elbow", "hip", "knee", "torso_tilt", "leg_tilt", "wrist", "hip_above_ankle"]


def body(points):
    """33 landmarks (0..1); the named parts get these positions on BOTH sides."""
    landmarks = [{"x": 0.5, "y": 0.5, "z": 0.0, "visibility": 0.0} for _ in LANDMARK_NAMES]
    for part, (x, y) in points.items():
        for side in ("LEFT", "RIGHT"):
            landmarks[LANDMARK_NAMES.index(f"{side}_{part}")] = {"x": x, "y": y, "z": 0.0, "visibility": 0.99}
    return landmarks


STANDING = body({"SHOULDER": (0.5, 0.3), "ELBOW": (0.5, 0.45), "WRIST": (0.5, 0.55),
                 "HIP": (0.5, 0.55), "KNEE": (0.5, 0.75), "ANKLE": (0.5, 0.95)})
LYING = body({"SHOULDER": (0.2, 0.8), "ELBOW": (0.25, 0.85), "WRIST": (0.3, 0.9),
              "HIP": (0.5, 0.8), "KNEE": (0.7, 0.8), "ANKLE": (0.9, 0.8)})

# 5 s at 30 fps, switching standing <-> lying every second
FRAMES = [{"frame": i, "time_ms": int(i * 1000 / 30), "num_people": 1,
           "landmarks": STANDING if (i // 30) % 2 == 0 else LYING} for i in range(150)]
KEYPOINTS = {"fps": 30, "width": 1000, "height": 1000, "frames": FRAMES}


def test_frame_features():
    f = dict(zip(NAMES, frame_features(STANDING, 1000, 1000)))
    assert f["torso_tilt"] < 5 and f["leg_tilt"] < 5                # upright
    assert round(f["knee"]) == 180 and f["hip_above_ankle"] > 1.5    # straight legs, hip high
    f = dict(zip(NAMES, frame_features(LYING, 1000, 1000)))
    assert f["torso_tilt"] > 85 and abs(f["hip_above_ankle"]) < 0.1  # lying flat
    assert all(math.isnan(v) for v in frame_features(None, 1000, 1000))  # no person -> all missing


def test_video_windows():
    X, starts = video_windows(KEYPOINTS)
    expected = int((FRAMES[-1]["time_ms"] / 1000 - config.ML_WINDOW_SECONDS) / config.ML_WINDOW_STEP_SECONDS) + 1
    assert X.shape == (expected, len(FEATURE_NAMES))
    assert starts[0] == 0 and starts[1] == config.ML_WINDOW_STEP_SECONDS


def test_no_person_no_windows():
    empty = {**KEYPOINTS, "frames": [{**fr, "landmarks": None} for fr in FRAMES]}
    assert video_windows(empty)[0].shape[0] == 0


def test_without_model_service_still_works(monkeypatch, tmp_path):
    monkeypatch.setattr(config, "EXERCISE_MODEL_PATH", str(tmp_path / "no-such-model.joblib"))
    monkeypatch.setattr(exercise_classifier, "_bundle", None)
    assert exercise_classifier.check_exercise(KEYPOINTS, "squat") is None


@pytest.mark.skipif(not os.path.exists(config.EXERCISE_MODEL_PATH), reason="no trained model (python -m ml.train)")
def test_with_trained_model(monkeypatch):
    monkeypatch.setattr(exercise_classifier, "_bundle", None)
    result = exercise_classifier.check_exercise(KEYPOINTS, "squat")
    assert set(result) >= {"predicted", "confidence", "matches_selected", "probabilities"}
    assert abs(sum(result["probabilities"].values()) - 1) < 0.01
