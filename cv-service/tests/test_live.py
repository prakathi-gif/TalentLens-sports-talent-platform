"""The live start signal (core/liveness.py). A made-up stick person, no video."""

import pytest

from core.integrity import check_integrity
from core.liveness import check_live_signal, count_signal_actions
from core.pose_extractor import LANDMARK_NAMES

FPS = 30.0
NONE = {"both_hands": 0, "one_hand": 0, "clap": 0}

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


@pytest.mark.parametrize("frames, expected", [
    (repeat("both", 3) + [person()] * 200, {**NONE, "both_hands": 3}),
    (repeat("one", 2), {**NONE, "one_hand": 2}),
    (repeat("clap", 3, hold=3), {**NONE, "clap": 3}),
])
def test_each_action_counted_separately(frames, expected):
    assert counts(frames) == expected


def test_hands_up_one_after_the_other_is_both_hands():
    staggered = [person()] * 12 + [person("one")] * 5 + [person("both")] * 10 + [person()] * 12
    assert counts(staggered) == {**NONE, "both_hands": 1}


def test_slow_hands_together_is_not_a_clap():
    slow = [person()] * 12 + [person(wrists=((420 + 2 * i, 460), (580 - 2 * i, 460))) for i in range(41)]
    assert counts(slow + [person()] * 12)["clap"] == 0


def test_one_frame_flicker_ignored():
    assert counts([person()] * 30 + [person("both")] + [person()] * 30)["both_hands"] == 0


def test_actions_after_signal_time_ignored():
    late = [person()] * int(10 * FPS) + repeat("both", 3) + repeat("clap", 2)
    assert counts(late) == NONE


def test_right_action_passes():
    assert check_live_signal(video(repeat("one", 2)), "one_hand", asked=2, seconds=8)["passed"]
    assert check_live_signal(video(repeat("clap", 1)), "clap", asked=1, seconds=8)["passed"]


def test_wrong_action_fails():
    result = check_live_signal(video(repeat("both", 2)), "clap", asked=2, seconds=8)
    assert not result["passed"] and result["seen"] == 0


def test_wrong_count_needs_review():
    failed = check_live_signal(video(repeat("both", 1)), "both_hands", asked=3, seconds=8)
    assert not failed["passed"] and failed["seen"] == 1
    review = check_integrity(video(repeat("both", 1)),
                             {"exercise": "squat", "reps": [], "exercise_check": None, "live_check": failed})
    assert [r["code"] for r in review["reasons"]] == ["live_check_failed"]
