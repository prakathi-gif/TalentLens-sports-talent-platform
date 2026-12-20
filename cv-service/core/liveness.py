"""
Live start signal check (official tests).

At the start of an official recording the app gives ONE random command, e.g.
"Raise one hand above your head 2 times" or "Clap your hands 3 times"
(chosen by the backend just before recording). This counts what the athlete
really did during that signal part of the video.

Everything is only checked while STANDING STRAIGHT and FACING THE CAMERA (both shoulders and both
wrists visible, shoulders wide apart). Lying with hands behind the head is not a raise, and
side-on (one arm hidden, wrists overlapping) is not read as "one hand" or "clap".
  hand UP     = a wrist is higher than the nose
  rest        = every visible wrist is lower than the shoulders
  one raise   = rest -> up (held for a moment) -> rest.  If BOTH wrists were up at some
                point it's a "both hands" raise, otherwise a "one hand" raise.
  clap        = hands apart -> wrists together in front of the chest

y in the picture grows DOWNWARDS, so "higher" means a smaller y.
"""

import math

import config
from core.pose_extractor import LANDMARK_INDEX

ACTIONS = ("both_hands", "one_hand", "clap")


def _point(landmarks, name, width, height):
    """(x, y) in pixels, or None if not visible."""
    lm = landmarks[LANDMARK_INDEX[name]]
    if lm["visibility"] < config.MIN_LANDMARK_VISIBILITY:
        return None
    return lm["x"] * width, lm["y"] * height


def _angle(a, b, c):
    """Angle at b (degrees) between b->a and b->c."""
    ab = (a[0] - b[0], a[1] - b[1])
    cb = (c[0] - b[0], c[1] - b[1])
    cos = (ab[0] * cb[0] + ab[1] * cb[1]) / (math.hypot(*ab) * math.hypot(*cb) or 1)
    return math.degrees(math.acos(max(-1.0, min(1.0, cos))))


def _body(landmarks, width, height):
    """The points we need, or None if the person isn't standing / not fully visible."""
    p = {name: _point(landmarks, name, width, height) for name in
         ("NOSE", "LEFT_WRIST", "RIGHT_WRIST", "LEFT_SHOULDER", "RIGHT_SHOULDER",
          "LEFT_HIP", "RIGHT_HIP", "LEFT_KNEE", "RIGHT_KNEE", "LEFT_ANKLE", "RIGHT_ANKLE")}
    hip = p["LEFT_HIP"] or p["RIGHT_HIP"]
    knee = p["LEFT_KNEE"] or p["RIGHT_KNEE"]
    if not all((p["NOSE"], p["LEFT_SHOULDER"], p["RIGHT_SHOULDER"], p["LEFT_WRIST"], p["RIGHT_WRIST"], hip, knee)):
        return None
    shoulder = p["LEFT_SHOULDER"]
    torso = math.dist(shoulder, hip)
    # Facing the camera: the shoulders look wide (side-on they overlap).
    if abs(p["LEFT_SHOULDER"][0] - p["RIGHT_SHOULDER"][0]) < config.LIVENESS["min_facing"] * torso:
        return None
    # Standing: torso AND thigh both point downwards (closer to vertical than horizontal).
    # Sitting up during a sit-up fails this (the thigh is bent up), and so does lying down.
    if (hip[1] - shoulder[1]) <= abs(hip[0] - shoulder[0]) or (knee[1] - hip[1]) <= abs(knee[0] - hip[0]):
        return None
    # Standing STRAIGHT: knees not bent (so squatting with the arms held out isn't a clap).
    legs = [(p[f"{s}_HIP"], p[f"{s}_KNEE"], p[f"{s}_ANKLE"]) for s in ("LEFT", "RIGHT")]
    knee_angles = [_angle(*leg) for leg in legs if all(leg)]
    if not knee_angles or min(knee_angles) < config.LIVENESS["min_knee_angle"]:
        return None
    return {"nose": p["NOSE"], "wrists": [p["LEFT_WRIST"], p["RIGHT_WRIST"]],
            "shoulders_y": max(p["LEFT_SHOULDER"][1], p["RIGHT_SHOULDER"][1]), "hip": hip, "torso": torso}


def count_signal_actions(keypoints, seconds):
    """How many both-hand raises, one-hand raises and claps happened in the first `seconds`."""
    settings = config.LIVENESS
    fps, width, height = keypoints["fps"], keypoints["width"], keypoints["height"]
    last = int((seconds + settings["extra_seconds"]) * fps)
    min_up = max(1, int(settings["min_up_seconds"] * fps))
    clap_frames = max(1, int(settings["clap_max_seconds"] * fps))

    counts = {action: 0 for action in ACTIONS}
    raising, up_frames, both_up = False, 0, False     # the hand raise in progress
    apart_at = None                                   # last frame with the hands apart (a clap needs it)

    def finish_raise():
        if up_frames >= min_up:
            counts["both_hands" if both_up else "one_hand"] += 1

    for i, frame in enumerate(keypoints["frames"][:last]):
        body = _body(frame["landmarks"], width, height) if frame["landmarks"] else None
        if body is None:
            continue
        wrists = body["wrists"]

        # --- hand raises ---
        up = [w for w in wrists if w[1] < body["nose"][1]]
        if up:
            raising = True
            up_frames += 1
            if len(up) == 2:
                both_up = True
        elif all(w[1] > body["shoulders_y"] for w in wrists):
            if raising:
                finish_raise()                        # counted when the hands come back down
            raising, up_frames, both_up = False, 0, False

        # --- claps: hands apart, then QUICKLY together in front of the chest ---
        gap = math.dist(wrists[0], wrists[1]) / body["torso"]
        chest_height = all(w[1] < body["hip"][1] - 0.25 * body["torso"] for w in wrists)
        if gap > settings["clap_apart"]:
            apart_at = i
        elif gap < settings["clap_together"] and chest_height and apart_at is not None:
            if i - apart_at <= clap_frames:           # slowly bringing the hands together isn't a clap
                counts["clap"] += 1
            apart_at = None

    if raising:
        finish_raise()                                # hands still up when the signal time ended
    return counts


def check_live_signal(keypoints, action, asked, seconds):
    counts = count_signal_actions(keypoints, seconds)
    seen = counts[action]
    return {"action": action, "asked": asked, "seen": seen, "passed": seen == asked,
            "seen_all": counts, "signal_seconds": seconds}
