"""
The full analysis pipeline for one video. This is the single function the
FastAPI service (Stage 3) will call.

  video -> keypoints -> quality check -> angles -> reps -> form feedback -> annotated video
  (+ Stage 9: my trained model checks which exercise is actually in the video)
  (+ Stage 10: vertical jump measurement, and cheat checks -> "needs review")
"""

import os

import config
from core.angles import joint_angle_for_frame, smooth
from core.annotator import create_annotated_video
from core.form_checks import check_rep_form
from core.integrity import check_integrity
from core.jump import measure_jumps
from core.pose_extractor import extract_keypoints
from core.quality_check import check_video_quality
from core.rep_counter import count_reps
from ml.exercise_classifier import check_exercise


def analyze_video(video_path, exercise, annotated_path=None, keypoints=None, athlete_height_cm=None):
    """
    Analyse one exercise video.

    annotated_path:    where to save the annotated video (None = don't create one).
    keypoints:         pass pre-extracted keypoints to skip running MediaPipe again.
    athlete_height_cm: optional; lets the jump test double-check its height in cm.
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
                       "exercise_check": None, "best_jump_cm": None, "review": None})
        return result

    # Stage 9: does the movement look like the chosen exercise? (None if no model trained)
    result["exercise_check"] = check_exercise(keypoints, exercise)

    # 2. Main joint angle for every frame, smoothed.
    settings = config.EXERCISES[exercise]
    width, height, fps = keypoints["width"], keypoints["height"], keypoints["fps"]
    raw_angles = [joint_angle_for_frame(f["landmarks"], settings["joint"], width, height)
                  for f in keypoints["frames"]]
    angles = smooth(raw_angles, config.SMOOTHING_WINDOW)

    # 3. Count reps (or jumps), then check the form of each one.
    best_jump_cm = None
    if settings.get("kind") == "jump":
        reps, result["jump_measurement"] = measure_jumps(keypoints, athlete_height_cm)
        best_jump_cm = max((j["height_cm"] for j in reps), default=None)
    else:
        reps = count_reps(angles, settings["start_angle"], settings["peak_angle"])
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
