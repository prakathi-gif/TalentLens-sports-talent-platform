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

print("\nAll checks passed.")
