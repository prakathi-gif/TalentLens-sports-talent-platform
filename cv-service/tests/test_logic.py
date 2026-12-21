"""Angles, rep counting and form checks. No video needed."""

import config
from core.angles import calculate_angle
from core.form_checks import check_pushup, check_squat
from core.pose_extractor import LANDMARK_NAMES
from core.rep_counter import count_reps


def fake_frame(points):
    """One frame: LEFT-side joints at the given (x, y) pixels, everything else invisible."""
    landmarks = [{"x": 0, "y": 0, "z": 0, "visibility": 0.0} for _ in LANDMARK_NAMES]
    for name, (x, y) in points.items():
        landmarks[LANDMARK_NAMES.index(f"LEFT_{name}")] = {"x": x / 1000, "y": y / 1000, "z": 0, "visibility": 1.0}
    return {"landmarks": landmarks}


def test_angles():
    assert round(calculate_angle((1, 0), (0, 0), (0, 1))) == 90   # right angle
    assert round(calculate_angle((-1, 0), (0, 0), (1, 0))) == 180  # straight line
    assert calculate_angle((0, 0), (0, 0), (1, 1)) is None         # undefined


def test_three_full_reps():
    one_rep = [150, 140, 120, 100, 80, 65, 60, 65, 80, 100, 120, 140, 150]
    reps = count_reps(one_rep * 3, start_angle=115, peak_angle=75)
    assert len(reps) == 3
    assert reps[0]["min_angle"] == 60


def test_half_rep_not_counted():
    assert count_reps([150, 120, 100, 90, 100, 120, 150], 115, 75) == []


def test_missing_frames_skipped():
    assert len(count_reps([150, 120, None, 70, None, 120, 150], 115, 75)) == 1


def test_situp_only_starts_lying_down():
    # standing 175 -> sitting down 70 -> lying 150 -> sit-up 60 -> lying 150
    angles = [175] * 10 + [70] * 10 + [150] * 10 + [60] * 10 + [150] * 10
    lying = [False] * 20 + [True] * 30
    assert len(count_reps(angles, 115, 75)) == 2                   # without the rule: getting down counts
    assert len(count_reps(angles, 115, 75, can_start=lying)) == 1  # with it: only the real sit-up


def test_pushup_form():
    rules = config.EXERCISES["pushup"]["form"]
    straight = fake_frame({"SHOULDER": (300, 500), "HIP": (550, 500), "ANKLE": (800, 500)})
    sagging = fake_frame({"SHOULDER": (300, 500), "HIP": (550, 600), "ANKLE": (800, 500)})
    raised = fake_frame({"SHOULDER": (300, 500), "HIP": (550, 400), "ANKLE": (800, 500)})
    deep = {"min_angle": 85}
    assert check_pushup(deep, [straight], 1000, 1000, rules) == []
    assert check_pushup(deep, [sagging], 1000, 1000, rules) == ["pushup_hips_sagging"]
    assert check_pushup(deep, [raised], 1000, 1000, rules) == ["pushup_hips_raised"]
    assert check_pushup({"min_angle": 105}, [straight], 1000, 1000, rules) == ["pushup_not_low_enough"]


def test_squat_form():
    rules = config.EXERCISES["squat"]["form"]
    upright = fake_frame({"SHOULDER": (500, 300), "HIP": (520, 600)})
    leaning = fake_frame({"SHOULDER": (800, 450), "HIP": (500, 600)})
    assert check_squat({"min_angle": 90}, [upright], 1000, 1000, rules) == []
    assert check_squat({"min_angle": 115}, [upright], 1000, 1000, rules) == ["squat_not_deep_enough"]
    assert check_squat({"min_angle": 90}, [leaning], 1000, 1000, rules) == ["squat_leaning_forward"]
