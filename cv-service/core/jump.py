"""
Vertical jump measurement (Stage 10). Side view, whole body in the frame.

  1. Find the floor: where the feet are most of the time (the median foot height).
  2. A jump = the feet are clearly above the floor for a short time (the "flight").
  3. Jump height from the FLIGHT TIME - physics, no measuring tape needed:
         h = g * t^2 / 8
     The body rises for t/2 seconds and falls for t/2 seconds. Falling for t/2
     seconds covers g * (t/2)^2 / 2 = g * t^2 / 8 metres.
  4. Cross-check (only if the athlete's height is known): how many cm the hips
     rose, measured in pixels. If this and the flight-time height disagree a lot,
     the video was probably slowed down or sped up (see core/integrity.py).

y in the picture grows DOWNWARDS, so "higher" means a smaller y.
"""

import statistics

import config
from core.angles import joint_angle_for_frame
from core.pose_extractor import LANDMARK_INDEX

FOOT_POINTS = ("ANKLE", "HEEL", "FOOT_INDEX")
KNEE = ("HIP", "KNEE", "ANKLE")


def _visible(landmarks, name):
    lm = landmarks[LANDMARK_INDEX[name]]
    return lm if lm["visibility"] >= config.MIN_LANDMARK_VISIBILITY else None


def _foot_y(landmarks, height):
    """Lowest visible point of the feet (largest y), in pixels."""
    ys = [lm["y"] * height for side in ("LEFT", "RIGHT") for part in FOOT_POINTS
          if (lm := _visible(landmarks, f"{side}_{part}"))]
    return max(ys) if ys else None


def _hip(landmarks, width, height):
    """Middle of the visible hips, in pixels."""
    hips = [lm for side in ("LEFT", "RIGHT") if (lm := _visible(landmarks, f"{side}_HIP"))]
    if not hips:
        return None
    return (sum(h["x"] for h in hips) / len(hips) * width, sum(h["y"] for h in hips) / len(hips) * height)


def _person_height_px(landmarks, foot_y, height):
    """The person's full height in pixels (from nose to feet, scaled up to the top of the head)."""
    nose = _visible(landmarks, "NOSE")
    if nose is None or foot_y is None:
        return None
    return (foot_y - nose["y"] * height) / config.JUMP["nose_to_foot_ratio"]


def flight_height_cm(flight_s):
    return config.GRAVITY * flight_s ** 2 / 8 * 100


def _find_flights(lift, fps):
    """[(first_air_frame, last_air_frame), ...] where the feet were off the floor."""
    rules = config.JUMP
    flights, i, n = [], 0, len(lift)
    while i < n:
        if lift[i] is None or lift[i] <= rules["air_start"]:
            i += 1
            continue
        # Clearly in the air: widen to where the feet were just off the floor.
        start = i
        while start > 0 and lift[start - 1] is not None and lift[start - 1] > rules["air_edge"]:
            start -= 1
        end = i
        while end + 1 < n and lift[end + 1] is not None and lift[end + 1] > rules["air_edge"]:
            end += 1
        flight_s = (end - start + 1) / fps
        if rules["min_flight_s"] <= flight_s <= rules["max_flight_s"]:
            flights.append((start, end))
        i = end + 1
    return flights


def measure_jumps(keypoints, athlete_height_cm=None):
    """
    Returns (jumps, info).
      jumps: list like the reps of other tests, plus flight_time_s and height_cm
      info:  floor / scale values used (handy for debugging and the integrity check)
    """
    frames, fps = keypoints["frames"], keypoints["fps"]
    width, height = keypoints["width"], keypoints["height"]
    rules = config.JUMP

    foot = [_foot_y(f["landmarks"], height) if f["landmarks"] else None for f in frames]
    known = [y for y in foot if y is not None]
    if not known:
        return [], {"floor_y": None, "person_height_px": None}
    floor = statistics.median(known)

    # Person height in pixels, from frames where they stand on the floor.
    sizes = [_person_height_px(f["landmarks"], y, height) for f, y in zip(frames, foot)
             if y is not None and abs(floor - y) < 0.02 * height]
    sizes = [s for s in sizes if s and s > 0]
    person_px = statistics.median(sizes) if sizes else None
    if not person_px:
        return [], {"floor_y": round(floor, 1), "person_height_px": None}

    # How high the feet are above the floor, as a fraction of body height.
    lift = [None if y is None else (floor - y) / person_px for y in foot]
    knee = [joint_angle_for_frame(f["landmarks"], KNEE, width, height) if f["landmarks"] else None
            for f in frames]
    hips = [_hip(f["landmarks"], width, height) if f["landmarks"] else None for f in frames]

    # Hip height when standing tall (feet down, knees straight): the start for the hip-rise check.
    standing_hip = [h[1] for h, l, k in zip(hips, lift, knee)
                    if h and l is not None and l < rules["air_edge"] and k and k > rules["standing_knee_angle"]]
    hip_floor = statistics.median(standing_hip) if standing_hip else None
    cm_per_px = athlete_height_cm / person_px if athlete_height_cm else None

    jumps = []
    for start, end in _find_flights(lift, fps):
        flight_s = (end - start + 1) / fps
        jump = {
            "rep": len(jumps) + 1,
            "start_frame": start,                     # take-off
            "end_frame": end,                         # last frame in the air
            "start_time_s": round(start / fps, 2),
            "end_time_s": round(end / fps, 2),
            "flight_time_s": round(flight_s, 3),
            "height_cm": round(flight_height_cm(flight_s), 1),
            "height_by_body_cm": None,
            # Deepest knee bend in the second before take-off (the dip before jumping).
            "min_angle": _min_value(knee[max(0, start - int(fps)):start]),
        }
        # Cross-check: how far the hips rose above standing height.
        top = [h[1] for h in hips[start:end + 1] if h]
        if cm_per_px and hip_floor is not None and top:
            jump["height_by_body_cm"] = round((hip_floor - min(top)) * cm_per_px, 1)

        jump["feedback"] = _jump_form(jump, knee, hips, fps, person_px)
        jump["good_form"] = len(jump["feedback"]) == 0
        jumps.append(jump)

    info = {"floor_y": round(floor, 1), "person_height_px": round(person_px, 1),
            "cm_per_px": round(cm_per_px, 4) if cm_per_px else None}
    return jumps, info


def _jump_form(jump, knee, hips, fps, person_px):
    rules = config.JUMP
    problems = []
    landing = jump["end_frame"] + 1

    # 1. Soft landing: knees should bend soon after landing.
    after = _min_value(knee[landing:landing + int(rules["landing_window_s"] * fps) + 1])
    if after is not None and after > rules["max_landing_knee_angle"]:
        problems.append("jump_stiff_landing")

    # 2. Straight up: land about where you took off.
    takeoff_hip = hips[jump["start_frame"]]
    landing_hip = hips[min(landing, len(hips) - 1)]
    if takeoff_hip and landing_hip and abs(landing_hip[0] - takeoff_hip[0]) / person_px > rules["max_drift"]:
        problems.append("jump_moved")

    return [config.FORM_MESSAGES[p] for p in problems]


def _min_value(values):
    values = [v for v in values if v is not None]
    return round(min(values), 1) if values else None
