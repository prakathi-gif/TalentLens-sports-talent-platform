"""
The full analysis pipeline for one video. This is the single function the
FastAPI service (Stage 3) will call.

  video -> keypoints -> quality check -> angles -> reps -> form feedback -> annotated video
  (+ Stage 9: my trained model checks which exercise is actually in the video)
  (+ Stage 10: vertical jump measurement, and cheat checks -> "needs review")
  (+ official tests: the live start signal "raise both hands N times" is checked)
"""

import math
import os

import config
from core.angles import best_side_points, joint_angle_for_frame, smooth
from core.annotator import create_annotated_video
from core.form_checks import check_rep_form
from core.integrity import check_integrity
from core.jump import measure_jumps
from core.liveness import check_live_signal
from core.pose_extractor import extract_keypoints
from core.quality_check import check_video_quality
from core.rep_counter import count_reps
from ml.exercise_classifier import check_exercise


def _is_lying(landmarks, width, height):
    """True if the shoulder-hip line is closer to horizontal than vertical (lying down)."""
    points = best_side_points(landmarks, ("SHOULDER", "HIP"), width, height) if landmarks else None
    if points is None:
        return False
    (sx, sy), (hx, hy) = points
    tilt = math.degrees(math.atan2(abs(sx - hx), abs(sy - hy)))  # 0 = upright, 90 = lying flat
    return tilt > config.LYING_TORSO_TILT


def analyze_video(video_path, exercise, annotated_path=None, keypoints=None, athlete_height_cm=None,
                  challenge_action=None, challenge_count=None, challenge_seconds=None):
    """
    Analyse one exercise video.

    annotated_path:    where to save the annotated video (None = don't create one).
    keypoints:         pass pre-extracted keypoints to skip running MediaPipe again.
    athlete_height_cm: optional; lets the jump test double-check its height in cm.
    challenge_action / challenge_count / challenge_seconds: official tests only - the start
                       signal the athlete was asked to do (e.g. "clap 2 times" in the first S seconds).
    """
    if exercise not in config.EXERCISES:
        raise ValueError(f"Unknown exercise '{exercise}'. Options: {list(config.EXERCISES)}")

    if keypoints is None:
        keypoints = extract_keypoints(video_path)

    result = {
        "exercise": exercise,
        "video": {
            "fps": keypoints["fps"],
            "width": keypoints["width"],
            "height": keypoints["height"],
            "frame_count": len(keypoints["frames"]),
        },
    }

    # 1. Quality check first - don't score a video we can't trust.
    quality = check_video_quality(keypoints)
    result["quality"] = quality
    if not quality["passed"]:
        result.update({"status": "rejected", "rep_count": 0, "good_rep_count": 0,
                       "reps": [], "summary_feedback": [], "annotated_video": None,
                       "exercise_check": None, "best_jump_cm": None, "review": None,
                       "live_check": None})
        return result

    # Official test: did the athlete do the random start signal? (None for practice tests)
    result["live_check"] = None
    signal_end_s = 0
    if challenge_action and challenge_count:
        result["live_check"] = check_live_signal(keypoints, challenge_action, challenge_count, challenge_seconds)
        signal_end_s = challenge_seconds + config.LIVENESS["extra_seconds"]

    # Stage 9: does the movement look like the chosen exercise? (None if no model trained)
    result["exercise_check"] = check_exercise(keypoints, exercise)

    # 2. Main joint angle for every frame, smoothed.
    settings = config.EXERCISES[exercise]
    width, height, fps = keypoints["width"], keypoints["height"], keypoints["fps"]
    raw_angles = [joint_angle_for_frame(f["landmarks"], settings["joint"], width, height)
                  for f in keypoints["frames"]]
    angles = smooth(raw_angles, config.SMOOTHING_WINDOW)
    # The start signal part isn't part of the test: don't count reps there.
    signal_frames = int(signal_end_s * fps)
    count_angles = [None] * signal_frames + angles[signal_frames:]

    # 3. Count reps (or jumps), then check the form of each one.
    best_jump_cm = None
    if settings.get("kind") == "jump":
        reps, result["jump_measurement"] = measure_jumps(keypoints, athlete_height_cm)
        reps = [j for j in reps if j["start_time_s"] >= signal_end_s]   # ignore the start signal part
        for number, jump in enumerate(reps, start=1):
            jump["rep"] = number
        best_jump_cm = max((j["height_cm"] for j in reps), default=None)
    else:
        # Sit-ups / push-ups: a rep can only start while lying down.
        can_start = None
        if settings.get("start_lying"):
            can_start = [_is_lying(f["landmarks"], width, height) for f in keypoints["frames"]]
        reps = count_reps(count_angles, settings["start_angle"], settings["peak_angle"], can_start)
        for rep in reps:
            rep["start_time_s"] = round(rep["start_frame"] / fps, 2)
            rep["end_time_s"] = round(rep["end_frame"] / fps, 2)
            rep["feedback"] = check_rep_form(exercise, rep, keypoints["frames"], width, height)
            rep["good_form"] = len(rep["feedback"]) == 0

    # 4. Summary: each problem once, with how many reps had it.
    summary = {}
    for rep in reps:
        for msg in rep["feedback"]:
            summary[msg] = summary.get(msg, 0) + 1
    summary_feedback = [{"message": m, "reps_affected": n} for m, n in summary.items()]

    # 5. Annotated video.
    if annotated_path:
        create_annotated_video(video_path, annotated_path, keypoints, angles, reps, exercise)

    result.update({
        "status": "ok",
        "rep_count": len(reps),
        "good_rep_count": sum(1 for r in reps if r["good_form"]),
        "reps": reps,
        "best_jump_cm": best_jump_cm,      # jump test only (the score), else None
        "summary_feedback": summary_feedback,
        "annotated_video": os.path.abspath(annotated_path) if annotated_path else None,
        "angles": [None if a is None else round(a, 1) for a in angles],
    })

    # 6. Cheat checks (Stage 10): never change the score, only ask a coach to look.
    result["review"] = check_integrity(keypoints, result)
    return result
