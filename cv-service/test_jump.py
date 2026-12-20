"""
Checks for the vertical jump (core/jump.py) and the cheat checks (core/integrity.py).
No video needed: a stick person is made up frame by frame.
Run:  python test_jump.py
"""

import config
from core.integrity import check_integrity
from core.jump import flight_height_cm, measure_jumps
from core.pose_extractor import LANDMARK_NAMES

FPS, W, H = 30.0, 1000, 1000
ATHLETE_CM = 170

# A person standing side-on, in pixels. Feet on the floor at y = 990.
STAND = {"NOSE": (500, 400), "SHOULDER": (500, 470), "HIP": (500, 650), "KNEE": (505, 820),
         "ANKLE": (500, 980), "HEEL": (490, 990), "FOOT_INDEX": (530, 990)}
PERSON_PX = (990 - 400) / config.JUMP["nose_to_foot_ratio"]
CM_PER_PX = ATHLETE_CM / PERSON_PX


def frame(up=0.0, bend=0.0, shift_x=0.0):
    """One frame. up = pixels lifted off the floor, bend = 0..1 knee bend, shift_x = move sideways."""
    landmarks = [{"x": 0, "y": 0, "z": 0, "visibility": 0.0} for _ in LANDMARK_NAMES]
    for name, (x, y) in STAND.items():
        if name == "KNEE":
            x += 120 * bend   # knee comes forward
        if name in ("HIP", "SHOULDER", "NOSE"):
            y += 60 * bend    # upper body goes down
        point = {"x": (x + shift_x) / W, "y": (y - up) / H, "z": 0, "visibility": 1.0}
        names = [name] if name == "NOSE" else [f"LEFT_{name}", f"RIGHT_{name}"]
        for n in names:
            landmarks[LANDMARK_NAMES.index(n)] = point
    return landmarks


def jump_frames(flight_s):
    """Stand 1 s, dip, fly for flight_s, land with bent knees, stand again."""
    frames = [frame() for _ in range(30)]
    frames += [frame(bend=b / 6) for b in range(7)]          # going down
    frames += [frame(bend=1 - b / 3) for b in range(4)]      # pushing up
    n = round(flight_s * FPS)
    v0 = config.GRAVITY * flight_s / 2 * 100                 # take-off speed in cm/s
    for i in range(1, n + 1):
        t = i / FPS - 0.5 / FPS                              # middle of the frame
        cm = v0 * t - config.GRAVITY * 100 * t * t / 2
        frames.append(frame(up=max(cm, 0) / CM_PER_PX))
    frames += [frame(bend=b / 4) for b in range(5)]          # soft landing
    frames += [frame(bend=1 - b / 4) for b in range(5)]
    return frames


def video(landmark_frames, fps=FPS):
    return {"fps": fps, "width": W, "height": H,
            "frames": [{"frame": i, "time_ms": int(i * 1000 / fps), "num_people": 1, "landmarks": lm}
                       for i, lm in enumerate(landmark_frames)]}


def analyse(keypoints, height=ATHLETE_CM):
    jumps, _ = measure_jumps(keypoints, height)
    result = {"exercise": "jump", "reps": jumps, "exercise_check": None}
    return jumps, check_integrity(keypoints, result)


# --- Physics formula: 0.5 s in the air = about 30.7 cm ---
assert abs(flight_height_cm(0.5) - 30.66) < 0.05
print("flight_height_cm: OK")

# --- Three normal jumps of 0.5 s ---
normal = video(jump_frames(0.5) * 3 + [frame()] * 30)
jumps, review = analyse(normal)
assert len(jumps) == 3, jumps
for j in jumps:
    assert 26 <= j["height_cm"] <= 34, j          # flight-time height
    assert j["height_by_body_cm"] is not None and 20 <= j["height_by_body_cm"] <= 40, j
    assert j["good_form"], j["feedback"]
assert not review["needs_review"], review
print("3 normal jumps: OK", [(j["height_cm"], j["height_by_body_cm"]) for j in jumps])

# --- Without the athlete's height: still measured, no cross-check ---
jumps, review = analyse(normal, height=None)
assert len(jumps) == 3 and jumps[0]["height_by_body_cm"] is None and not review["needs_review"]
print("no athlete height: OK")

# --- Stiff landing (knees stay straight) gets feedback ---
stiff = jump_frames(0.5)[:-10] + [frame()] * 20
jumps, _ = analyse(video(stiff))
assert config.FORM_MESSAGES["jump_stiff_landing"] in jumps[0]["feedback"], jumps
print("stiff landing feedback: OK")

# --- Slow motion: every frame shown twice -> flight time doubles -> needs review ---
slow = [lm for lm in jump_frames(0.5) * 3 for _ in range(2)] + [frame()] * 60
jumps, review = analyse(video(slow))
codes = [r["code"] for r in review["reasons"]]
assert "jump_timing_mismatch" in codes, (jumps, review)
print("slow-motion video flagged: OK", review["reasons"][0]["message"])

# --- Cut video: a 2-second hole in the timestamps ---
cut = video([frame()] * 120)
for f in cut["frames"][60:]:
    f["time_ms"] += 2000
_, review = analyse(cut)
assert [r["code"] for r in review["reasons"]] == ["video_gap"], review
print("cut video flagged: OK")

# --- Someone else appears: the body jumps 450 px sideways and stays there ---
swap = video([frame()] * 60 + [frame(shift_x=-450)] * 60)
_, review = analyse(swap)
assert [r["code"] for r in review["reasons"]] == ["person_changed"], review
print("person change flagged: OK")

# ...but a single glitchy frame is ignored.
glitch = video([frame()] * 60 + [frame(shift_x=-450)] + [frame()] * 60)
_, review = analyse(glitch)
assert not review["needs_review"], review
print("one-frame glitch ignored: OK")

# --- Reps impossibly fast, and the model seeing a different exercise ---
still = video([frame()] * 120)
fast_reps = [{"start_time_s": i * 0.3, "end_time_s": i * 0.3 + 0.3} for i in range(10)]
result = {"exercise": "situp", "reps": fast_reps,
          "exercise_check": {"predicted": "squat", "matches_selected": False,
                             "selected_is_known": True, "confidence": 0.95}}
codes = [r["code"] for r in check_integrity(still, result)["reasons"]]
assert codes == ["exercise_mismatch", "reps_too_fast"], codes
print("fast reps + wrong exercise flagged: OK")

print("\nAll jump + integrity checks passed.")
