"""
Quick self-check for the angle + rep-counting logic. No video needed.
Run:  python test_logic.py
(Stage 12 turns these into proper pytest tests.)
"""

from core.angles import calculate_angle
from core.rep_counter import count_reps

# --- Angle function ---
assert round(calculate_angle((1, 0), (0, 0), (0, 1))) == 90   # right angle
assert round(calculate_angle((-1, 0), (0, 0), (1, 0))) == 180  # straight line
assert calculate_angle((0, 0), (0, 0), (1, 1)) is None         # undefined
print("calculate_angle: OK")

# --- Rep counter: simulate a sit-up hip angle going 150 -> 60 -> 150, three times ---
one_rep = [150, 140, 120, 100, 80, 65, 60, 65, 80, 100, 120, 140, 150]
angles = one_rep * 3
reps = count_reps(angles, start_angle=115, peak_angle=75)
assert len(reps) == 3, reps
assert reps[0]["min_angle"] == 60
print("count_reps (3 full reps): OK", reps)

# A half rep (never goes below the peak threshold) must NOT count.
half_rep = [150, 120, 100, 90, 100, 120, 150]
assert len(count_reps(half_rep, 115, 75)) == 0
print("count_reps (half rep ignored): OK")

# Missing frames (None) in the middle are skipped.
with_gaps = [150, 120, None, 70, None, 120, 150]
assert len(count_reps(with_gaps, 115, 75)) == 1
print("count_reps (missing frames): OK")

# --- Form checks with fake body positions (pixel coords on a 1000x1000 video) ---
from core.form_checks import check_pushup, check_squat
from core.pose_extractor import LANDMARK_NAMES
import config


def fake_frame(points):
    """Build one frame: LEFT-side joints at the given (x, y), everything else invisible."""
    landmarks = [{"x": 0, "y": 0, "z": 0, "visibility": 0.0} for _ in LANDMARK_NAMES]
    for name, (x, y) in points.items():
        landmarks[LANDMARK_NAMES.index(f"LEFT_{name}")] = {"x": x / 1000, "y": y / 1000, "z": 0, "visibility": 1.0}
    return {"landmarks": landmarks}


pushup_rules = config.EXERCISES["pushup"]["form"]
deep_rep = {"min_angle": 85}
straight = fake_frame({"SHOULDER": (300, 500), "HIP": (550, 500), "ANKLE": (800, 500)})
sagging = fake_frame({"SHOULDER": (300, 500), "HIP": (550, 600), "ANKLE": (800, 500)})  # hip lower
raised = fake_frame({"SHOULDER": (300, 500), "HIP": (550, 400), "ANKLE": (800, 500)})   # hip higher
assert check_pushup(deep_rep, [straight], 1000, 1000, pushup_rules) == []
assert check_pushup(deep_rep, [sagging], 1000, 1000, pushup_rules) == ["pushup_hips_sagging"]
assert check_pushup(deep_rep, [raised], 1000, 1000, pushup_rules) == ["pushup_hips_raised"]
assert check_pushup({"min_angle": 105}, [straight], 1000, 1000, pushup_rules) == ["pushup_not_low_enough"]
print("push-up form checks: OK")

squat_rules = config.EXERCISES["squat"]["form"]
upright = fake_frame({"SHOULDER": (500, 300), "HIP": (520, 600)})   # torso almost vertical
leaning = fake_frame({"SHOULDER": (800, 450), "HIP": (500, 600)})   # torso tipped forward
assert check_squat({"min_angle": 90}, [upright], 1000, 1000, squat_rules) == []
assert check_squat({"min_angle": 115}, [upright], 1000, 1000, squat_rules) == ["squat_not_deep_enough"]
assert check_squat({"min_angle": 90}, [leaning], 1000, 1000, squat_rules) == ["squat_leaning_forward"]
print("squat form checks: OK")

print("\nAll checks passed.")
