"""
Checks for the live start signal (core/liveness.py) and "reps only start lying down".
No video needed: a stick person is made up frame by frame.
Run:  python test_live.py
"""

from core.integrity import check_integrity
from core.liveness import check_live_signal, count_hand_raises
from core.pose_extractor import LANDMARK_NAMES
from core.rep_counter import count_reps

FPS = 30.0


def person(hands_up=False):
    """Standing side-on (pixels on a 1000x1000 video); hands either above the head or down by the hips."""
    points = {"NOSE": (500, 300), "SHOULDER": (500, 370), "HIP": (500, 560), "KNEE": (505, 730), "ANKLE": (500, 900)}
    points["WRIST"] = (510, 220) if hands_up else (510, 580)
    landmarks = [{"x": 0, "y": 0, "z": 0, "visibility": 0.0} for _ in LANDMARK_NAMES]
    for name, (x, y) in points.items():
        for n in ([name] if name == "NOSE" else [f"LEFT_{name}", f"RIGHT_{name}"]):
            landmarks[LANDMARK_NAMES.index(n)] = {"x": x / 1000, "y": y / 1000, "z": 0, "visibility": 1.0}
    return landmarks


def video(frames):
    return {"fps": FPS, "width": 1000, "height": 1000,
            "frames": [{"frame": i, "time_ms": int(i * 1000 / FPS), "num_people": 1, "landmarks": lm}
                       for i, lm in enumerate(frames)]}


def raises(n, up_frames=12, down_frames=12):
    return ([person()] * down_frames + [person(True)] * up_frames) * n + [person()] * down_frames


# --- Counting hand raises in the start signal ---
assert count_hand_raises(video(raises(3) + [person()] * 200), 8) == 3
assert count_hand_raises(video(raises(2)), 8) == 2
print("hand raises counted: OK")

# A 1-frame flicker of the hands is not a raise.
flicker = [person()] * 30 + [person(True)] + [person()] * 30
assert count_hand_raises(video(flicker), 8) == 0
print("1-frame flicker ignored: OK")

# Raises AFTER the signal time (e.g. arm swings while jumping) are not counted.
late = [person()] * int(10 * FPS) + raises(3)
assert count_hand_raises(video(late), 8) == 0
print("raises after the signal ignored: OK")

# --- Pass / fail, and the "needs review" flag ---
assert check_live_signal(video(raises(3)), asked=3, seconds=8)["passed"]
failed = check_live_signal(video(raises(1)), asked=3, seconds=8)
assert not failed["passed"] and failed["seen"] == 1
review = check_integrity(video(raises(1)), {"exercise": "squat", "reps": [], "exercise_check": None, "live_check": failed})
assert [r["code"] for r in review["reasons"]] == ["live_check_failed"], review
print("wrong number of raises flagged: OK", review["reasons"][0]["message"])

# --- Sit-ups: standing up (large hip angle, NOT lying) must not start a rep ---
# hip angle: standing 175 -> sitting down 70 -> lying 150 -> sit-up 60 -> lying 150
angles = [175] * 10 + [70] * 10 + [150] * 10 + [60] * 10 + [150] * 10
lying = [False] * 20 + [True] * 30
assert len(count_reps(angles, 115, 75)) == 2                 # without the rule: getting down counts as a rep
assert len(count_reps(angles, 115, 75, can_start=lying)) == 1  # with it: only the real sit-up
print("getting down to the floor is not a sit-up: OK")

print("\nAll live signal checks passed.")
