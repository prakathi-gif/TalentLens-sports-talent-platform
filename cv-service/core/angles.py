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


def best_side_points(landmarks, names, width, height):
    """
    Pixel coordinates of body parts like ("SHOULDER", "HIP", "KNEE").

    Tries the LEFT and RIGHT side of the body and uses the side the camera
    sees better (higher visibility). Returns a list of (x, y) or None.
    """
    if landmarks is None:
        return None

    best_points, best_visibility = None, -1.0
    for side in ("LEFT", "RIGHT"):
        points = [landmarks[LANDMARK_INDEX[f"{side}_{name}"]] for name in names]
        visibility = min(p["visibility"] for p in points)
        if visibility >= config.MIN_LANDMARK_VISIBILITY and visibility > best_visibility:
            # Convert normalised coords to pixels so angles aren't stretched
            # by a non-square video (e.g. 1280x720).
            best_points = [(p["x"] * width, p["y"] * height) for p in points]
            best_visibility = visibility
    return best_points


def joint_angle_for_frame(landmarks, joint, width, height):
    """Angle for a joint like ("SHOULDER", "HIP", "KNEE") on one frame, or None."""
    points = best_side_points(landmarks, joint, width, height)
    if points is None:
        return None
    return calculate_angle(*points)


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
