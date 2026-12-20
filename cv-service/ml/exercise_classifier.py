"""
Uses the trained model to check WHICH exercise is in a video.

    check_exercise(keypoints, selected="squat") ->
      {"predicted": "pushup", "confidence": 0.91, "matches_selected": False,
       "probabilities": {"pushup": 0.91, "situp": 0.06, "squat": 0.03}, "windows": 24, ...}

Returns None if no model has been trained yet (python -m ml.train), so the
service still works without it.
"""

import logging
import os

import joblib
import numpy as np

import config
from ml.features import FEATURE_NAMES, video_windows

log = logging.getLogger("cv-service")
_bundle = None   # the loaded model, kept in memory after the first use
_loaded_mtime = None


def load_model():
    """Load the model file (again only if it changed, e.g. after re-training)."""
    global _bundle, _loaded_mtime
    if not os.path.exists(config.EXERCISE_MODEL_PATH):
        return None
    mtime = os.path.getmtime(config.EXERCISE_MODEL_PATH)
    if _bundle is None or mtime != _loaded_mtime:
        bundle = joblib.load(config.EXERCISE_MODEL_PATH)
        if bundle["feature_names"] != FEATURE_NAMES:
            log.warning("Exercise model was trained with different features - retrain it (python -m ml.train).")
            return None
        _bundle, _loaded_mtime = bundle, mtime
        log.info("Exercise model loaded (trained %s)", bundle["trained_at"])
    return _bundle


def model_info():
    """Short description for the /health endpoint."""
    bundle = load_model()
    if bundle is None:
        return None
    return {"labels": bundle["labels"], "trained_at": bundle["trained_at"], "evaluation": bundle["evaluation"]}


def check_exercise(keypoints, selected):
    bundle = load_model()
    if bundle is None:
        return None

    X, _starts = video_windows(keypoints)
    if len(X) == 0:
        return None

    model = bundle["model"]
    # Average each label's probability over all windows of the video.
    probabilities = model.predict_proba(X).mean(axis=0)
    best = int(np.argmax(probabilities))
    predicted, confidence = str(model.classes_[best]), float(probabilities[best])
    sure = confidence >= config.ML_MIN_CONFIDENCE
    # A label the model never learned (e.g. "jump" before there are jump videos) can't be checked.
    known = selected in bundle["labels"]

    return {
        "predicted": predicted if sure else None,       # None = the model isn't sure
        "best_guess": predicted,
        "confidence": round(confidence, 3),
        "matches_selected": (predicted == selected) if (sure and known) else None,
        "selected_is_known": known,
        "probabilities": {str(label): round(float(p), 3) for label, p in zip(model.classes_, probabilities)},
        "windows": len(X),
        "model_trained_at": bundle["trained_at"],
    }
