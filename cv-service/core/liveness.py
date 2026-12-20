"""
Live start signal check (official tests).

At the start of an official recording the app says: "Raise both hands above your
head N times" (N is random, chosen by the backend just before recording). This
counts how many times the hands went up during that signal part of the video.

  Only while STANDING upright (lying with hands behind the head is not a raise).
  hands UP   = a visible wrist is higher than the nose
  hands DOWN = every visible wrist is lower than the shoulders
  one raise  = DOWN -> UP (held for a moment) -> DOWN ...

y in the picture grows DOWNWARDS, so "higher" means a smaller y.
"""

import config
from core.pose_extractor import LANDMARK_INDEX


def _visible(landmarks, name):
    lm = landmarks[LANDMARK_INDEX[name]]
    return lm if lm["visibility"] >= config.MIN_LANDMARK_VISIBILITY else None


def _hands_position(landmarks):
    """'up', 'down' or None (in between / not visible)."""
    nose = _visible(landmarks, "NOSE")
    wrists = [w for side in ("LEFT", "RIGHT") if (w := _visible(landmarks, f"{side}_WRIST"))]
    shoulders = [s for side in ("LEFT", "RIGHT") if (s := _visible(landmarks, f"{side}_SHOULDER"))]
    hips = [h for side in ("LEFT", "RIGHT") if (h := _visible(landmarks, f"{side}_HIP"))]
    knees = [k for side in ("LEFT", "RIGHT") if (k := _visible(landmarks, f"{side}_KNEE"))]
    if nose is None or not wrists or not shoulders or not hips or not knees:
        return None
    # Standing: torso AND thigh both point downwards (closer to vertical than horizontal).
    # Sitting up during a sit-up fails this (the thigh is bent up), and so does lying down.
    s, h, k = shoulders[0], hips[0], knees[0]
    if (h["y"] - s["y"]) <= abs(h["x"] - s["x"]) or (k["y"] - h["y"]) <= abs(k["x"] - h["x"]):
        return None
    if any(w["y"] < nose["y"] for w in wrists):
        return "up"
    if all(w["y"] > max(s["y"] for s in shoulders) for w in wrists):
        return "down"
    return None


def count_hand_raises(keypoints, seconds):
    """How many times the hands were raised above the head in the first `seconds` of the video."""
    fps = keypoints["fps"]
    last = int((seconds + config.LIVENESS["extra_seconds"]) * fps)
    min_up = max(1, int(config.LIVENESS["min_up_seconds"] * fps))

    raises, state, up_frames = 0, "down", 0
    for frame in keypoints["frames"][:last]:
        position = _hands_position(frame["landmarks"]) if frame["landmarks"] else None
        if position == "up":
            up_frames += 1
            if state == "down" and up_frames >= min_up:
                raises += 1           # counted once per raise
                state = "up"
        elif position == "down":
            state, up_frames = "down", 0
    return raises


def check_live_signal(keypoints, asked, seconds):
    seen = count_hand_raises(keypoints, seconds)
    return {"asked": asked, "seen": seen, "passed": seen == asked, "signal_seconds": seconds}
