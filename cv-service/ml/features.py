"""
Turns body keypoints into numbers ("features") the Random Forest can learn from.

Two steps:
1. Per FRAME: 7 body measurements that don't depend on where the camera is or
   how big the person is (angles and ratios, not raw pixel positions).
2. Per WINDOW (e.g. 3 seconds): summary statistics of each measurement
   (mean, std, min, max, range). One window = one training example.

Why windows? One frame isn't enough: the bottom of a squat and sitting on a chair
look the same. A few seconds show the MOVEMENT, which is what tells exercises apart.
"""

import math
import warnings

import numpy as np

import config
from core.angles import best_side_points, calculate_angle

# The 7 per-frame measurements (in this order).
FRAME_FEATURES = [
    "elbow_angle",        # shoulder-elbow-wrist: changes a lot in push-ups
    "hip_angle",          # shoulder-hip-knee: changes a lot in sit-ups and squats
    "knee_angle",         # hip-knee-ankle: changes a lot in squats
    "torso_tilt",         # 0 = upright, 90 = lying flat
    "leg_tilt",           # hip-to-ankle line: 0 = standing, 90 = lying
    "wrist_below_shoulder",  # wrist height relative to the shoulder, in torso lengths
    "hip_above_ankle",       # how high the hip is above the ankle, in torso lengths
]
STATS = ["mean", "std", "min", "max", "range"]

# Names of the final window features, e.g. "knee_angle_range".
FEATURE_NAMES = [f"{feature}_{stat}" for feature in FRAME_FEATURES for stat in STATS]


def _tilt_from_vertical(top, bottom):
    """Angle between the line top->bottom and a vertical line (0..90 degrees)."""
    dx, dy = abs(bottom[0] - top[0]), abs(bottom[1] - top[1])
    if dx == 0 and dy == 0:
        return None
    return math.degrees(math.atan2(dx, dy))


def frame_features(landmarks, width, height):
    """The 7 measurements for one frame. Missing values are NaN (e.g. body part not visible)."""
    values = [math.nan] * len(FRAME_FEATURES)
    if landmarks is None:
        return values

    def angle(names):
        points = best_side_points(landmarks, names, width, height)
        return calculate_angle(*points) if points else None

    values[0] = angle(("SHOULDER", "ELBOW", "WRIST"))
    values[1] = angle(("SHOULDER", "HIP", "KNEE"))
    values[2] = angle(("HIP", "KNEE", "ANKLE"))

    # Ratios are divided by the torso length, so a child far away and an adult
    # close to the camera give the same numbers. In images y grows DOWNWARDS.
    body = best_side_points(landmarks, ("SHOULDER", "HIP", "ANKLE"), width, height)
    if body:
        shoulder, hip, ankle = body
        values[3] = _tilt_from_vertical(shoulder, hip)
        values[4] = _tilt_from_vertical(hip, ankle)
        torso_length = math.dist(shoulder, hip)
        if torso_length > 0:
            values[6] = (ankle[1] - hip[1]) / torso_length

    arm = best_side_points(landmarks, ("SHOULDER", "HIP", "WRIST"), width, height)
    if arm:
        shoulder, hip, wrist = arm
        torso_length = math.dist(shoulder, hip)
        if torso_length > 0:
            values[5] = (wrist[1] - shoulder[1]) / torso_length

    return [math.nan if v is None else float(v) for v in values]


def _window_stats(rows):
    """mean/std/min/max/range of each column, ignoring NaN. rows: array (frames, 7)."""
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", RuntimeWarning)  # a column may be all NaN: result NaN
        mean = np.nanmean(rows, axis=0)
        std = np.nanstd(rows, axis=0)
        low = np.nanmin(rows, axis=0)
        high = np.nanmax(rows, axis=0)
    stats = np.stack([mean, std, low, high, high - low], axis=1)  # (7, 5)
    return stats.reshape(-1)  # same order as FEATURE_NAMES


def video_windows(keypoints):
    """
    Cut a video's keypoints into overlapping windows.
    Returns (X, start_times): X has one row of FEATURE_NAMES values per window.
    """
    frames = keypoints["frames"]
    if not frames:
        return np.empty((0, len(FEATURE_NAMES))), []

    width, height = keypoints["width"], keypoints["height"]
    per_frame = np.array([frame_features(f["landmarks"], width, height) for f in frames])
    times = np.array([f["time_ms"] / 1000 for f in frames])
    found = np.array([f["landmarks"] is not None for f in frames])

    window, step = config.ML_WINDOW_SECONDS, config.ML_WINDOW_STEP_SECONDS
    duration = times[-1] - times[0]
    # A video shorter than one window is used as a single (shorter) window.
    starts = np.arange(times[0], times[-1] - window + 1e-9, step) if duration >= window else [times[0]]

    rows, kept_starts = [], []
    for start in starts:
        inside = (times >= start) & (times < start + window)
        if inside.sum() < 2 or found[inside].mean() < config.ML_MIN_VALID_RATIO:
            continue  # not enough of the body visible in this window
        rows.append(_window_stats(per_frame[inside]))
        kept_starts.append(round(float(start), 2))

    if not rows:
        return np.empty((0, len(FEATURE_NAMES))), []
    return np.array(rows), kept_starts
