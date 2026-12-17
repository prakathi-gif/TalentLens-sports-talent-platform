"""
Rep counting with a simple two-state machine.

States:
  "start" - athlete is in the starting position (joint angle is large)
  "peak"  - athlete reached the hard part of the rep (joint angle is small)

A rep is counted when the athlete goes start -> peak -> start.

Example for sit-ups (hip angle):
  lying (150 deg) -> sits up (60 deg) -> lies back (150 deg)  = 1 rep
"""

import config
from core.angles import joint_angle_for_frame, smooth


def count_reps(angles, start_angle, peak_angle):
    """
    Count reps from a list of per-frame angles (None = no data for that frame).

    Returns a list of reps, each:
      {"rep": 1, "start_frame": 12, "end_frame": 55, "min_angle": 58.3}
    min_angle is the deepest angle reached (useful for form feedback later).
    """
    reps = []
    state = None            # unknown until we first see the start position
    rep_start_frame = None  # last frame the athlete was still in the start position
    min_angle = None

    for frame, angle in enumerate(angles):
        if angle is None:
            continue  # skip frames where the joint wasn't visible

        if state is None:
            # Wait until the athlete is in the start position before counting.
            if angle > start_angle:
                state = "start"
                rep_start_frame = frame
            continue

        if state == "start":
            if angle > start_angle:
                # Still resting: move the rep start forward, forget any half-movement.
                rep_start_frame = frame
                min_angle = None
            else:
                # Moving towards the peak.
                min_angle = angle if min_angle is None else min(min_angle, angle)
                if angle < peak_angle:
                    state = "peak"

        elif state == "peak":
            min_angle = min(min_angle, angle)
            if angle > start_angle:
                # Back to the start position: one full rep done.
                reps.append({
                    "rep": len(reps) + 1,
                    "start_frame": rep_start_frame,
                    "end_frame": frame,
                    "min_angle": round(min_angle, 1),
                })
                state = "start"
                rep_start_frame = frame
                min_angle = None

    return reps



def analyze_exercise(keypoints, exercise):
    """
    Full pipeline for one exercise: keypoints -> angles -> smoothed angles -> reps.
    `keypoints` is the output of pose_extractor.extract_keypoints().
    """
    if exercise not in config.EXERCISES:
        raise ValueError(f"Unknown exercise '{exercise}'. Options: {list(config.EXERCISES)}")

    settings = config.EXERCISES[exercise]
    width, height = keypoints["width"], keypoints["height"]

    raw_angles = [
        joint_angle_for_frame(f["landmarks"], settings["joint"], width, height)
        for f in keypoints["frames"]
    ]
    angles = smooth(raw_angles, config.SMOOTHING_WINDOW)

    reps = count_reps(angles, settings["start_angle"], settings["peak_angle"])

    fps = keypoints["fps"]
    for rep in reps:
        rep["start_time_s"] = round(rep["start_frame"] / fps, 2)
        rep["end_time_s"] = round(rep["end_frame"] / fps, 2)

    return {
        "exercise": exercise,
        "rep_count": len(reps),
        "reps": reps,
        "angles": [None if a is None else round(a, 1) for a in angles],
    }
