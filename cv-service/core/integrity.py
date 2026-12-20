"""
Cheat detection (Stage 10): looks for signs that a result can't be trusted.

It never changes the score. If something looks wrong, the result gets
"needs_review": true with readable reasons, and a coach checks the video.

Checks:
  exercise_mismatch    - my trained model (Stage 9) sees a different exercise
  video_gap            - a big jump in the frame timestamps (video cut or paused)
  person_changed       - the body suddenly moves to another place / size (someone else?)
  reps_too_fast        - every rep faster than a human can do it (sped-up video?)
  jump_too_high        - a jump higher than believable
  jump_timing_mismatch - flight time and hip movement disagree (slowed-down video?)
  live_check_failed    - official test: the random start signal wasn't done (old / not live video?)
"""

import math
import statistics

import config
from core.pose_extractor import LANDMARK_INDEX


def check_integrity(keypoints, result):
    """Returns {"needs_review": bool, "reasons": [{"code", "message"}, ...]}."""
    reasons = []

    def flag(code, **values):
        reasons.append({"code": code, "message": config.REVIEW_MESSAGES[code].format(**values)})

    live = result.get("live_check")
    if live and not live["passed"]:
        flag("live_check_failed", command=config.SIGNAL_COMMANDS[live["action"]],
             asked=live["asked"], seen=live["seen"])
    _check_exercise(result, flag)
    _check_gaps(keypoints, flag)
    _check_person_change(keypoints, flag)
    if result["exercise"] == "jump":
        _check_jumps(result, flag)
    else:
        _check_rep_speed(result, flag)

    return {"needs_review": len(reasons) > 0, "reasons": reasons}


def _label(exercise):
    return config.EXERCISES[exercise]["label"].lower() if exercise in config.EXERCISES else "a different activity"


def _check_exercise(result, flag):
    check = result.get("exercise_check")
    # Only when the model is sure AND knows the chosen exercise.
    if check and check["selected_is_known"] and check["matches_selected"] is False:
        flag("exercise_mismatch", predicted=_label(check["predicted"]),
             selected=_label(result["exercise"]), confidence=check["confidence"])


def _check_gaps(keypoints, flag):
    rules = config.INTEGRITY
    times = [f["time_ms"] / 1000 for f in keypoints["frames"]]
    steps = [b - a for a, b in zip(times, times[1:])]
    if len(steps) < 2:
        return
    usual = statistics.median(steps)
    limit = max(rules["max_frame_gap_s"], rules["frame_gap_factor"] * usual)
    for i, step in enumerate(steps):
        if step > limit:
            flag("video_gap", gap=step, time=times[i])
            return  # one reason is enough


def _body(landmarks, width, height):
    """Middle of the hips and the torso length (shoulder to hip), in pixels."""
    def mid(names):
        pts = [landmarks[LANDMARK_INDEX[n]] for n in names]
        return (sum(p["x"] for p in pts) / 2 * width, sum(p["y"] for p in pts) / 2 * height)
    hip = mid(("LEFT_HIP", "RIGHT_HIP"))
    shoulder = mid(("LEFT_SHOULDER", "RIGHT_SHOULDER"))
    return hip, math.dist(hip, shoulder)


def _check_person_change(keypoints, flag):
    rules = config.INTEGRITY
    width, height = keypoints["width"], keypoints["height"]
    diagonal = math.hypot(width, height)
    k = rules["switch_context_frames"]

    # (frame, hip point, torso length) for every frame with a person
    seen = [(i, *_body(f["landmarks"], width, height))
            for i, f in enumerate(keypoints["frames"]) if f["landmarks"]]

    for j in range(k, len(seen) - k):
        (f0, hip0, _), (f1, hip1, _) = seen[j - 1], seen[j]
        if f1 - f0 > 3:
            continue  # the person was missing for a while; that's the gap check's job
        if math.dist(hip0, hip1) / diagonal < rules["switch_jump_ratio"]:
            # No sudden move: still check for a sudden change in body size.
            before = statistics.median(s[2] for s in seen[j - k:j])
            after = statistics.median(s[2] for s in seen[j:j + k])
            if min(before, after) == 0 or max(before, after) / min(before, after) < rules["switch_size_ratio"]:
                continue
        else:
            # A sudden move: does the body STAY in the new place? (not a 1-frame glitch)
            before = _median_point([s[1] for s in seen[j - k:j]])
            after = _median_point([s[1] for s in seen[j:j + k]])
            if math.dist(before, after) / diagonal < rules["switch_stay_ratio"]:
                continue
        flag("person_changed", time=keypoints["frames"][f1]["time_ms"] / 1000)
        return


def _median_point(points):
    return statistics.median(p[0] for p in points), statistics.median(p[1] for p in points)


def _check_rep_speed(result, flag):
    reps = result["reps"]
    if len(reps) < config.INTEGRITY["min_reps_for_speed_check"]:
        return
    typical = statistics.median(r["end_time_s"] - r["start_time_s"] for r in reps)
    if typical < config.EXERCISES[result["exercise"]]["min_rep_seconds"]:
        flag("reps_too_fast", seconds=typical)


def _check_jumps(result, flag):
    rules = config.INTEGRITY
    jumps = result["reps"]
    if not jumps:
        return
    best = max(j["height_cm"] for j in jumps)
    if best > rules["max_jump_cm"]:
        flag("jump_too_high", height=best)

    # Compare the two height measurements, jump by jump (both must exist).
    pairs = [(j["height_cm"], j["height_by_body_cm"]) for j in jumps if j["height_by_body_cm"]]
    if pairs:
        flight = statistics.median(p[0] for p in pairs)
        body = statistics.median(p[1] for p in pairs)
        ratio = flight / body if body > 0 else math.inf
        if ratio > rules["max_jump_ratio"] or ratio < rules["min_jump_ratio"]:
            flag("jump_timing_mismatch", flight=flight, body=body)
