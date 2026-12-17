"""
Form checks: simple, readable rules run on each counted rep.

Each check function receives:
  rep        - the rep dict from count_reps() (start_frame, end_frame, min_angle)
  rep_frames - the keypoint frames between start_frame and end_frame
  width, height - video size in pixels
  rules      - the "form" settings for that exercise from config.py
and returns a list of problem codes (empty list = good rep).
Codes are turned into readable messages using config.FORM_MESSAGES.
"""

import config
from core.angles import best_side_points, calculate_angle, joint_angle_for_frame


def _angles(rep_frames, joint, width, height):
    """All visible angles for a joint across the frames of one rep."""
    values = [joint_angle_for_frame(f["landmarks"], joint, width, height) for f in rep_frames]
    return [v for v in values if v is not None]


# ---------------------------------------------------------------------------
# Sit-ups
# ---------------------------------------------------------------------------
def check_situp(rep, rep_frames, width, height, rules):
    problems = []

    # 1. Did they sit up high enough? (hip angle at the top of the rep)
    if rep["min_angle"] > rules["max_peak_angle"]:
        problems.append("situp_not_high_enough")

    # 2. Knees should stay bent (use the median so one noisy frame doesn't matter).
    knee_angles = sorted(_angles(rep_frames, ("HIP", "KNEE", "ANKLE"), width, height))
    if knee_angles and knee_angles[len(knee_angles) // 2] > rules["max_knee_angle"]:
        problems.append("situp_legs_straight")

    return problems


# ---------------------------------------------------------------------------
# Push-ups
# ---------------------------------------------------------------------------
def _hip_offset_from_body_line(points):
    """
    How far the hip is below (+) or above (-) the straight line from shoulder to ankle,
    in pixels. Image y grows downwards, so "below" means a larger y value.
    """
    (sx, sy), (hx, hy), (ax, ay) = points
    if ax == sx:
        return 0.0  # body is vertical; not a push-up position
    line_y_at_hip = sy + (ay - sy) * (hx - sx) / (ax - sx)
    return hy - line_y_at_hip


def check_pushup(rep, rep_frames, width, height, rules):
    problems = []

    # 1. Did they go low enough? (elbow angle at the bottom)
    if rep["min_angle"] > rules["max_peak_angle"]:
        problems.append("pushup_not_low_enough")

    # 2. Is the body straight? Find the frame where shoulder-hip-ankle bends the most.
    worst_angle, worst_points = 180.0, None
    for f in rep_frames:
        points = best_side_points(f["landmarks"], ("SHOULDER", "HIP", "ANKLE"), width, height)
        if points is None:
            continue
        angle = calculate_angle(*points)
        if angle is not None and angle < worst_angle:
            worst_angle, worst_points = angle, points

    if worst_points is not None and worst_angle < rules["min_body_line_angle"]:
        # Hip below the line = sagging, above the line = raised (piking).
        if _hip_offset_from_body_line(worst_points) > 0:
            problems.append("pushup_hips_sagging")
        else:
            problems.append("pushup_hips_raised")

    return problems


# ---------------------------------------------------------------------------
# Squats
# ---------------------------------------------------------------------------
def _torso_lean(points):
    """Angle (deg) between the hip->shoulder line and straight up. 0 = fully upright."""
    shoulder, hip = points
    point_above_hip = (hip[0], hip[1] - 100)  # any point straight above the hip
    return calculate_angle(shoulder, hip, point_above_hip)


def check_squat(rep, rep_frames, width, height, rules):
    problems = []

    # 1. Deep enough? (knee angle at the bottom)
    if rep["min_angle"] > rules["max_peak_angle"]:
        problems.append("squat_not_deep_enough")

    # 2. Too much forward lean? Use the largest lean during the rep.
    leans = []
    for f in rep_frames:
        points = best_side_points(f["landmarks"], ("SHOULDER", "HIP"), width, height)
        if points is not None:
            lean = _torso_lean(points)
            if lean is not None:
                leans.append(lean)
    if leans and max(leans) > rules["max_torso_lean_angle"]:
        problems.append("squat_leaning_forward")

    return problems


# Which check function to use for each exercise.
CHECKS = {
    "situp": check_situp,
    "pushup": check_pushup,
    "squat": check_squat,
}


def check_rep_form(exercise, rep, frames, width, height):
    """Run the form rules for one rep. Returns a list of readable feedback messages."""
    rules = config.EXERCISES[exercise]["form"]
    rep_frames = frames[rep["start_frame"]: rep["end_frame"] + 1]
    codes = CHECKS[exercise](rep, rep_frames, width, height, rules)
    return [config.FORM_MESSAGES[code] for code in codes]
