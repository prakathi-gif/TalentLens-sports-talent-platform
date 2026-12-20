"""
Creates the annotated output video:
  - skeleton overlay (lines between joints + joint dots)
  - live rep counter and the current joint angle
  - feedback for each rep, shown for a moment right after the rep ends
"""

import os

import cv2
import imageio_ffmpeg

import config
from core.pose_extractor import LANDMARK_INDEX

# Which joints to connect with lines (a simple stick figure).
SKELETON = [
    ("LEFT_SHOULDER", "RIGHT_SHOULDER"),
    ("LEFT_SHOULDER", "LEFT_ELBOW"), ("LEFT_ELBOW", "LEFT_WRIST"),
    ("RIGHT_SHOULDER", "RIGHT_ELBOW"), ("RIGHT_ELBOW", "RIGHT_WRIST"),
    ("LEFT_SHOULDER", "LEFT_HIP"), ("RIGHT_SHOULDER", "RIGHT_HIP"),
    ("LEFT_HIP", "RIGHT_HIP"),
    ("LEFT_HIP", "LEFT_KNEE"), ("LEFT_KNEE", "LEFT_ANKLE"),
    ("RIGHT_HIP", "RIGHT_KNEE"), ("RIGHT_KNEE", "RIGHT_ANKLE"),
    ("LEFT_ANKLE", "LEFT_FOOT_INDEX"), ("RIGHT_ANKLE", "RIGHT_FOOT_INDEX"),
]

# Colours are BGR (OpenCV order).
GREEN = (80, 200, 80)
RED = (60, 60, 230)
WHITE = (255, 255, 255)
BLACK = (0, 0, 0)
YELLOW = (0, 220, 255)


def _open_writer(path, fps, width, height):
    """
    Start an ffmpeg process that encodes the frames we send it as H.264 MP4.
    (OpenCV's own writer makes huge files on Windows and can't do H.264 on Linux.)
    """
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    writer = imageio_ffmpeg.write_frames(
        path,
        (width, height),
        fps=fps,
        pix_fmt_in="bgr24",        # OpenCV frames are BGR
        codec="libx264",
        quality=None,              # we set quality with CRF below instead
        macro_block_size=2,        # H.264 needs even width/height; pads if needed
        output_params=["-crf", str(config.VIDEO_CRF), "-preset", "veryfast",
                       "-movflags", "+faststart"],  # faststart = video can play while downloading
    )
    writer.send(None)  # start the ffmpeg process
    return writer


def _draw_skeleton(img, landmarks, width, height):
    def pixel(name):
        lm = landmarks[LANDMARK_INDEX[name]]
        if lm["visibility"] < config.MIN_LANDMARK_VISIBILITY:
            return None
        return int(lm["x"] * width), int(lm["y"] * height)

    thickness = max(2, width // 300)
    for a, b in SKELETON:
        pa, pb = pixel(a), pixel(b)
        if pa and pb:
            cv2.line(img, pa, pb, WHITE, thickness, cv2.LINE_AA)
    for name in {n for pair in SKELETON for n in pair}:
        p = pixel(name)
        if p:
            cv2.circle(img, p, thickness + 2, GREEN, -1, cv2.LINE_AA)


def _draw_text_box(img, lines, origin, scale, colors):
    """Draw lines of text on a dark box so they're readable on any background."""
    x, y = origin
    thick = max(1, int(scale * 2))
    line_h = int(32 * scale)
    widths = [cv2.getTextSize(t, cv2.FONT_HERSHEY_SIMPLEX, scale, thick)[0][0] for t in lines]
    box_w = max(widths) + 20
    box_h = line_h * len(lines) + 12
    overlay = img.copy()
    cv2.rectangle(overlay, (x, y), (x + box_w, y + box_h), BLACK, -1)
    cv2.addWeighted(overlay, 0.6, img, 0.4, 0, img)
    for i, (text, color) in enumerate(zip(lines, colors)):
        cv2.putText(img, text, (x + 10, y + line_h * (i + 1)), cv2.FONT_HERSHEY_SIMPLEX,
                    scale, color, thick, cv2.LINE_AA)


def _wrap(text, max_chars):
    """Split a long message into short lines for the video."""
    words, lines, current = text.split(), [], ""
    for word in words:
        if len(current) + len(word) + 1 > max_chars:
            lines.append(current)
            current = word
        else:
            current = f"{current} {word}".strip()
    lines.append(current)
    return lines


def create_annotated_video(video_path, output_path, keypoints, angles, reps, exercise):
    """Write a copy of the video with skeleton, rep counter and feedback drawn on it."""
    fps, width, height = keypoints["fps"], keypoints["width"], keypoints["height"]
    frames = keypoints["frames"]
    label = config.EXERCISES[exercise]["label"]
    feedback_frames = int(config.FEEDBACK_DISPLAY_SECONDS * fps)
    scale = max(0.5, width / 1000)  # text size grows with the video size
    max_chars = max(20, int(width / (18 * scale)))

    # rep_end_frame -> rep, so we know when to bump the counter / show feedback
    reps_by_end = {r["end_frame"]: r for r in reps}

    cap = cv2.VideoCapture(video_path)
    writer = _open_writer(output_path, fps, width, height)

    count = 0
    last_rep = None        # most recent finished rep (for feedback display)
    last_rep_frame = -10**9

    for i in range(len(frames)):
        ok, img = cap.read()
        if not ok:
            break

        landmarks = frames[i]["landmarks"]
        if landmarks is not None:
            _draw_skeleton(img, landmarks, width, height)

        if i in reps_by_end:
            count += 1
            last_rep, last_rep_frame = reps_by_end[i], i

        # Top-left: exercise, rep count, current angle (jump: last jump height)
        if exercise == "jump":
            value = f"Last: {last_rep['height_cm']:.0f} cm" if last_rep else "Last: -"
            counter = f"Jumps: {count}"
        else:
            angle = angles[i] if i < len(angles) else None
            value = "Angle: " + ("-" if angle is None else f"{angle:.0f} deg")
            counter = f"Reps: {count}"
        _draw_text_box(img, [label, counter, value], (10, 10), scale, [WHITE, YELLOW, WHITE])

        # Bottom: feedback for the rep that just finished
        if last_rep is not None and i - last_rep_frame < feedback_frames:
            if last_rep["feedback"]:
                lines = [f"{'Jump' if exercise == 'jump' else 'Rep'} {last_rep['rep']}:"] + [l for msg in last_rep["feedback"] for l in _wrap(msg, max_chars)]
                colors = [RED] * len(lines)
            else:
                lines, colors = [f"{'Jump' if exercise == 'jump' else 'Rep'} {last_rep['rep']}: Good form!"], [GREEN]
            box_h = int(32 * scale) * len(lines) + 12
            _draw_text_box(img, lines, (10, height - box_h - 10), scale, colors)

        writer.send(img)

    cap.release()
    writer.close()  # finish the file
    return output_path
