"""
Joint angle helpers.
"""

import numpy as np

import config
from core.pose_extractor import LANDMARK_INDEX


def calculate_angle(a, b, c):
    """
    Angle at point b (in degrees, 0..180) formed by points a-b-c.
    Each point is (x, y). Example: shoulder-hip-knee gives the hip angle.
    """
    a, b, c = np.array(a, dtype=float), np.array(b, dtype=float), np.array(c, dtype=float)
    ba = a - b  # vector from b to a
    bc = c - b  # vector from b to c

    norm_product = np.linalg.norm(ba) * np.linalg.norm(bc)
    if norm_product == 0:
        return None  # two points are on top of each other; angle undefined

    cosine = np.dot(ba, bc) / norm_product
    cosine = np.clip(cosine, -1.0, 1.0)  # avoid tiny rounding errors outside [-1, 1]
    return float(np.degrees(np.arccos(cosine)))


def joint_angle_for_frame(landmarks, joint, width, height):
    """
    Angle for a joint like ("SHOULDER", "HIP", "KNEE") on one frame.

    Tries the LEFT and RIGHT side of the body and uses the side the camera
    sees better (higher visibility). Returns None if neither side is visible.
    """
    if landmarks is None:
        return None

    best_angle, best_visibility = None, -1.0

    for side in ("LEFT", "RIGHT"):
        points = [landmarks[LANDMARK_INDEX[f"{side}_{name}"]] for name in joint]
        visibility = min(p["visibility"] for p in points)
        if visibility < config.MIN_LANDMARK_VISIBILITY or visibility <= best_visibility:
            continue

        # Convert normalised coords to pixels so the angle isn't stretched
        # by a non-square video (e.g. 1280x720).
        a, b, c = [(p["x"] * width, p["y"] * height) for p in points]
        angle = calculate_angle(a, b, c)
        if angle is not None:
            best_angle, best_visibility = angle, visibility

    return best_angle


def smooth(values, window):
    """
    Moving average that skips None values.
    Returns a list the same length as `values` (None where there is no data).
    """
    if window <= 1:
        return list(values)

    smoothed = []
    half = window // 2
    for i, value in enumerate(values):
        if value is None:
            smoothed.append(None)
            continue
        nearby = [v for v in values[max(0, i - half): i + half + 1] if v is not None]
        smoothed.append(sum(nearby) / len(nearby))
    return smoothed
