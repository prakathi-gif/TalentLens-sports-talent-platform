"""
Video quality check - runs BEFORE scoring.

If the video isn't good enough to score fairly, we return a clear
"Please re-record because ..." message instead of a wrong rep count.
"""

import config
from core.angles import best_side_points


def check_video_quality(keypoints):
    """
    Returns:
      {"passed": True/False, "message": "...", "reasons": [...], "stats": {...}}
    """
    rules = config.QUALITY
    frames = keypoints["frames"]
    width, height = keypoints["width"], keypoints["height"]
    total = len(frames)
    reasons = []

    # 1. Long enough?
    duration_s = total / keypoints["fps"] if keypoints["fps"] else 0
    if duration_s < rules["min_duration_s"]:
        reasons.append(f"the video is too short ({duration_s:.1f}s). Record at least {rules['min_duration_s']} seconds.")

    # 2. Was a person found in enough frames?
    detected = [f for f in frames if f["landmarks"] is not None]
    detected_ratio = len(detected) / total if total else 0
    if detected_ratio < rules["min_detected_ratio"]:
        reasons.append(
            f"we could only see a person in {detected_ratio:.0%} of the video. "
            "Make sure you are clearly visible and the lighting is good."
        )

    # 3. Full body visible? (shoulder, hip, knee, ankle on at least one side, inside the frame)
    full_body = sum(1 for f in detected if _full_body_visible(f["landmarks"], width, height))
    full_body_ratio = full_body / len(detected) if detected else 0
    if detected and full_body_ratio < rules["min_full_body_ratio"]:
        reasons.append(
            "your full body is not in the frame. Step back so your head and feet are both visible."
        )

    # 4. Only one person?
    multi = sum(1 for f in frames if f.get("num_people", 1) > 1)
    multi_ratio = multi / total if total else 0
    if multi_ratio > rules["max_multi_person_ratio"]:
        reasons.append("more than one person is in the video. Only the athlete should be in the frame.")

    passed = len(reasons) == 0
    message = "Video quality OK." if passed else "Please re-record because " + " Also, ".join(reasons)

    return {
        "passed": passed,
        "message": message,
        "reasons": reasons,
        "stats": {
            "duration_s": round(duration_s, 1),
            "detected_ratio": round(detected_ratio, 2),
            "full_body_ratio": round(full_body_ratio, 2),
            "multi_person_ratio": round(multi_ratio, 2),
        },
    }


def _full_body_visible(landmarks, width, height):
    """True if shoulder, hip, knee and ankle (one side) are visible AND inside the picture."""
    points = best_side_points(landmarks, config.FULL_BODY_JOINTS, width, height)
    if points is None:
        return False
    return all(0 <= x <= width and 0 <= y <= height for x, y in points)
