"""Vertical jump (core/jump.py) and cheat checks (core/integrity.py). A made-up stick person, no video."""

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
    """One frame. up = pixels off the floor, bend = 0..1 knee bend, shift_x = move sideways."""
    landmarks = [{"x": 0, "y": 0, "z": 0, "visibility": 0.0} for _ in LANDMARK_NAMES]
    for name, (x, y) in STAND.items():
        if name == "KNEE":
            x += 120 * bend   # knee comes forward
        if name in ("HIP", "SHOULDER", "NOSE"):
            y += 60 * bend    # upper body goes down
        point = {"x": (x + shift_x) / W, "y": (y - up) / H, "z": 0, "visibility": 1.0}
        for n in ([name] if name == "NOSE" else [f"LEFT_{name}", f"RIGHT_{name}"]):
            landmarks[LANDMARK_NAMES.index(n)] = point
    return landmarks


def jump_frames(flight_s):
    """Stand 1 s, dip, fly for flight_s, land with bent knees, stand again."""
    frames = [frame() for _ in range(30)]
    frames += [frame(bend=b / 6) for b in range(7)]          # going down
    frames += [frame(bend=1 - b / 3) for b in range(4)]      # pushing up
    v0 = config.GRAVITY * flight_s / 2 * 100                 # take-off speed in cm/s
    for i in range(1, round(flight_s * FPS) + 1):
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
    return jumps, check_integrity(keypoints, {"exercise": "jump", "reps": jumps, "exercise_check": None})


def codes(review):
    return [r["code"] for r in review["reasons"]]


NORMAL = video(jump_frames(0.5) * 3 + [frame()] * 30)


def test_flight_time_formula():
    assert abs(flight_height_cm(0.5) - 30.66) < 0.05   # 0.5 s in the air = about 30.7 cm


def test_three_normal_jumps():
    jumps, review = analyse(NORMAL)
    assert len(jumps) == 3
    for j in jumps:
        assert 26 <= j["height_cm"] <= 34                     # from flight time
        assert 20 <= j["height_by_body_cm"] <= 40             # cross-check from the hips
        assert j["good_form"], j["feedback"]
    assert not review["needs_review"]


def test_without_athlete_height():
    jumps, review = analyse(NORMAL, height=None)
    assert len(jumps) == 3 and jumps[0]["height_by_body_cm"] is None and not review["needs_review"]


def test_stiff_landing_feedback():
    jumps, _ = analyse(video(jump_frames(0.5)[:-10] + [frame()] * 20))
    assert config.FORM_MESSAGES["jump_stiff_landing"] in jumps[0]["feedback"]


def test_slow_motion_flagged():
    # Every frame shown twice -> flight time doubles -> needs review
    slow = [lm for lm in jump_frames(0.5) * 3 for _ in range(2)] + [frame()] * 60
    _, review = analyse(video(slow))
    assert "jump_timing_mismatch" in codes(review)


def test_cut_video_flagged():
    cut = video([frame()] * 120)
    for f in cut["frames"][60:]:
        f["time_ms"] += 2000                                  # a 2-second hole
    assert codes(analyse(cut)[1]) == ["video_gap"]


def test_person_change_flagged():
    swap = video([frame()] * 60 + [frame(shift_x=-450)] * 60)
    assert codes(analyse(swap)[1]) == ["person_changed"]


def test_one_glitchy_frame_ignored():
    glitch = video([frame()] * 60 + [frame(shift_x=-450)] + [frame()] * 60)
    assert not analyse(glitch)[1]["needs_review"]


def test_fast_reps_and_wrong_exercise_flagged():
    fast_reps = [{"start_time_s": i * 0.3, "end_time_s": i * 0.3 + 0.3} for i in range(10)]
    result = {"exercise": "situp", "reps": fast_reps,
              "exercise_check": {"predicted": "squat", "matches_selected": False,
                                 "selected_is_known": True, "confidence": 0.95}}
    assert codes(check_integrity(video([frame()] * 120), result)) == ["exercise_mismatch", "reps_too_fast"]
