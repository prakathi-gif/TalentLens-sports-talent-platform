"""
Checks for the live start signal (core/liveness.py) and "reps only start lying down".
No video needed: a stick person is made up frame by frame.
Run:  python test_live.py
"""

from core.integrity import check_integrity
from core.liveness import check_live_signal, count_signal_actions
from core.pose_extractor import LANDMARK_NAMES
from core.rep_counter import count_reps

FPS = 30.0

# Wrist positions (left, right) for each pose, on a 1000x1000 video.
WRISTS = {
    "rest": ((420, 580), (580, 580)),        # hands hanging by the hips
    "both": ((430, 220), (570, 220)),        # both hands above the head
    "one": ((430, 220), (580, 580)),         # one hand up, the other down
    "clap": ((495, 450), (505, 450)),        # hands together in front of the chest
}


def person(pose="rest", wrists=None):
    """Standing, facing the camera, with the hands in one of the WRISTS poses."""
    points = {"NOSE": (500, 300),
              "LEFT_SHOULDER": (430, 370), "RIGHT_SHOULDER": (570, 370),
              "LEFT_HIP": (450, 560), "RIGHT_HIP": (550, 560),
              "LEFT_KNEE": (455, 730), "RIGHT_KNEE": (545, 730),
              "LEFT_ANKLE": (455, 900), "RIGHT_ANKLE": (545, 900)}
    points["LEFT_WRIST"], points["RIGHT_WRIST"] = wrists or WRISTS[pose]
    landmarks = [{"x": 0, "y": 0, "z": 0, "visibility": 0.0} for _ in LANDMARK_NAMES]
    for name, (x, y) in points.items():
        landmarks[LANDMARK_NAMES.index(name)] = {"x": x / 1000, "y": y / 1000, "z": 0, "visibility": 1.0}
    return landmarks


def video(frames):
    return {"fps": FPS, "width": 1000, "height": 1000,
            "frames": [{"frame": i, "time_ms": int(i * 1000 / FPS), "num_people": 1, "landmarks": lm}
                       for i, lm in enumerate(frames)]}


def repeat(pose, n, hold=12, rest=12):
    """Do `pose` n times, resting in between."""
    return ([person()] * rest + [person(pose)] * hold) * n + [person()] * rest


def counts(frames):
    return count_signal_actions(video(frames), 8)


# --- Each action is counted, and not mixed up with the others ---
assert counts(repeat("both", 3) + [person()] * 200) == {"both_hands": 3, "one_hand": 0, "clap": 0}
assert counts(repeat("one", 2)) == {"both_hands": 0, "one_hand": 2, "clap": 0}
assert counts(repeat("clap", 3, hold=3)) == {"both_hands": 0, "one_hand": 0, "clap": 3}
print("both hands / one hand / claps counted separately: OK")

# Raising the hands one after the other (one goes up first) is still ONE "both hands" raise.
staggered = [person()] * 12 + [person("one")] * 5 + [person("both")] * 10 + [person()] * 12
assert counts(staggered)["both_hands"] == 1 and counts(staggered)["one_hand"] == 0
print("hands going up a little apart = both hands: OK")

# Slowly bringing the hands together (e.g. arms held out in front) is not a clap.
slow = [person()] * 12 + [person(wrists=((420 + 2 * i, 460), (580 - 2 * i, 460))) for i in range(41)] + [person()] * 12
assert counts(slow)["clap"] == 0
print("hands slowly coming together is not a clap: OK")

# A 1-frame flicker of the hands is not a raise.
flicker = [person()] * 30 + [person("both")] + [person()] * 30
assert counts(flicker)["both_hands"] == 0
print("1-frame flicker ignored: OK")

# Actions AFTER the signal time (e.g. arm swings while jumping) are not counted.
late = [person()] * int(10 * FPS) + repeat("both", 3) + repeat("clap", 2)
assert counts(late) == {"both_hands": 0, "one_hand": 0, "clap": 0}
print("actions after the signal ignored: OK")

# --- Pass / fail, and the "needs review" flag ---
assert check_live_signal(video(repeat("one", 2)), "one_hand", asked=2, seconds=8)["passed"]
assert check_live_signal(video(repeat("clap", 1)), "clap", asked=1, seconds=8)["passed"]
wrong_action = check_live_signal(video(repeat("both", 2)), "clap", asked=2, seconds=8)
assert not wrong_action["passed"] and wrong_action["seen"] == 0     # did a different action
failed = check_live_signal(video(repeat("both", 1)), "both_hands", asked=3, seconds=8)
assert not failed["passed"] and failed["seen"] == 1
review = check_integrity(video(repeat("both", 1)),
                         {"exercise": "squat", "reps": [], "exercise_check": None, "live_check": failed})
assert [r["code"] for r in review["reasons"]] == ["live_check_failed"], review
print("wrong action / wrong number flagged: OK", review["reasons"][0]["message"])

# --- Sit-ups: standing up (large hip angle, NOT lying) must not start a rep ---
# hip angle: standing 175 -> sitting down 70 -> lying 150 -> sit-up 60 -> lying 150
angles = [175] * 10 + [70] * 10 + [150] * 10 + [60] * 10 + [150] * 10
lying = [False] * 20 + [True] * 30
assert len(count_reps(angles, 115, 75)) == 2                 # without the rule: getting down counts as a rep
assert len(count_reps(angles, 115, 75, can_start=lying)) == 1  # with it: only the real sit-up
print("getting down to the floor is not a sit-up: OK")

print("\nAll live signal checks passed.")
