"""
Rep counting with a simple two-state machine.

States:
  "start" - athlete is in the starting position (joint angle is large)
  "peak"  - athlete reached the hard part of the rep (joint angle is small)

A rep is counted when the athlete goes start -> peak -> start.

Example for sit-ups (hip angle):
  lying (150 deg) -> sits up (60 deg) -> lies back (150 deg)  = 1 rep
"""


def count_reps(angles, start_angle, peak_angle):
    """
    Count reps from a list of per-frame angles (None = no data for that frame).

    Returns a list of reps, each:
      {"rep": 1, "start_frame": 12, "end_frame": 55, "min_angle": 58.3}
    min_angle is the deepest angle reached (useful for form feedback later).
    """
    reps = []
    state = None            # unknown until we first see the start position
    rep_start_frame = None  # last frame the athlete was still in the start position
    min_angle = None

    for frame, angle in enumerate(angles):
        if angle is None:
            continue  # skip frames where the joint wasn't visible

        if state is None:
            # Wait until the athlete is in the start position before counting.
            if angle > start_angle:
                state = "start"
                rep_start_frame = frame
            continue

        if state == "start":
            if angle > start_angle:
                # Still resting: move the rep start forward, forget any half-movement.
                rep_start_frame = frame
                min_angle = None
            else:
                # Moving towards the peak.
                min_angle = angle if min_angle is None else min(min_angle, angle)
                if angle < peak_angle:
                    state = "peak"

        elif state == "peak":
            min_angle = min(min_angle, angle)
            if angle > start_angle:
                # Back to the start position: one full rep done.
                reps.append({
                    "rep": len(reps) + 1,
                    "start_frame": rep_start_frame,
                    "end_frame": frame,
                    "min_angle": round(min_angle, 1),
                })
                state = "start"
                rep_start_frame = frame
                min_angle = None

    return reps

