"""
Runs MediaPipe Pose on every frame of a video and returns the keypoints.

Output format (a plain dict, easy to save as JSON):
{
  "fps": 30.0,
  "width": 1280,
  "height": 720,
  "frames": [
    {"frame": 0, "time_ms": 0, "num_people": 1,
     "landmarks": [{"x":..,"y":..,"z":..,"visibility":..}, ... 33 items]},
    {"frame": 1, "time_ms": 33, "num_people": 0, "landmarks": None},   # None = no person found
    ...
  ]
}
x and y are normalised (0..1) by MediaPipe; multiply by width/height for pixels.
"""

import os

import cv2
import mediapipe as mp
from mediapipe.tasks.python import BaseOptions
from mediapipe.tasks.python import vision

import config

# The 33 body points MediaPipe Pose returns, in order.
# Defined here (not imported) so the code works across MediaPipe versions.
LANDMARK_NAMES = [
    "NOSE", "LEFT_EYE_INNER", "LEFT_EYE", "LEFT_EYE_OUTER",
    "RIGHT_EYE_INNER", "RIGHT_EYE", "RIGHT_EYE_OUTER", "LEFT_EAR", "RIGHT_EAR",
    "MOUTH_LEFT", "MOUTH_RIGHT", "LEFT_SHOULDER", "RIGHT_SHOULDER",
    "LEFT_ELBOW", "RIGHT_ELBOW", "LEFT_WRIST", "RIGHT_WRIST",
    "LEFT_PINKY", "RIGHT_PINKY", "LEFT_INDEX", "RIGHT_INDEX",
    "LEFT_THUMB", "RIGHT_THUMB", "LEFT_HIP", "RIGHT_HIP",
    "LEFT_KNEE", "RIGHT_KNEE", "LEFT_ANKLE", "RIGHT_ANKLE",
    "LEFT_HEEL", "RIGHT_HEEL", "LEFT_FOOT_INDEX", "RIGHT_FOOT_INDEX",
]
# Landmark index by name, e.g. LANDMARK_INDEX["LEFT_HIP"] == 23
LANDMARK_INDEX = {name: i for i, name in enumerate(LANDMARK_NAMES)}


def create_landmarker():
    """Create a MediaPipe PoseLandmarker in VIDEO mode (uses tracking between frames)."""
    if not os.path.exists(config.POSE_MODEL_PATH):
        raise FileNotFoundError(
            f"Pose model not found at {config.POSE_MODEL_PATH}. "
            "Run: python download_model.py"
        )

    options = vision.PoseLandmarkerOptions(
        base_options=BaseOptions(model_asset_path=config.POSE_MODEL_PATH),
        running_mode=vision.RunningMode.VIDEO,
        num_poses=config.MAX_PEOPLE_TO_DETECT,
        min_pose_detection_confidence=config.MIN_DETECTION_CONFIDENCE,
        min_tracking_confidence=config.MIN_TRACKING_CONFIDENCE,
    )
    return vision.PoseLandmarker.create_from_options(options)


def _body_size(person_landmarks):
    """Area of the box around a person's landmarks (normalised units)."""
    xs = [lm.x for lm in person_landmarks]
    ys = [lm.y for lm in person_landmarks]
    return (max(xs) - min(xs)) * (max(ys) - min(ys))


def extract_keypoints(video_path):
    """Read the video frame by frame and return keypoints for each frame."""
    if not os.path.exists(video_path):
        raise FileNotFoundError(f"Video not found: {video_path}")

    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        raise ValueError(f"Could not open video: {video_path}")

    # Browser recordings (MediaRecorder .webm) often report a wrong frame rate,
    # e.g. 1000 fps. If the reported value isn't believable, we measure the real
    # frame rate from each frame's timestamp instead (see the end of this function).
    reported_fps = cap.get(cv2.CAP_PROP_FPS)
    fps_is_valid = config.MIN_VALID_FPS <= reported_fps <= config.MAX_VALID_FPS
    fallback_fps = reported_fps if fps_is_valid else 30.0

    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))

    frames = []
    frame_index = 0
    last_time_ms = -1

    with create_landmarker() as landmarker:
        while True:
            ok, frame_bgr = cap.read()
            if not ok:
                break  # end of video

            # MediaPipe expects RGB images; OpenCV reads BGR.
            frame_rgb = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2RGB)
            mp_image = mp.Image(image_format=mp.ImageFormat.SRGB, data=frame_rgb)

            # The frame's real timestamp from the file; if missing, work it out from the fps.
            position_ms = cap.get(cv2.CAP_PROP_POS_MSEC)
            if position_ms > 0 or frame_index == 0:
                time_ms = int(round(position_ms))
            else:
                time_ms = int(frame_index * 1000 / fallback_fps)
            # MediaPipe VIDEO mode needs timestamps that always increase.
            time_ms = max(time_ms, last_time_ms + 1)
            last_time_ms = time_ms

            result = landmarker.detect_for_video(mp_image, time_ms)

            people = result.pose_landmarks  # one list of 33 points per person found
            landmarks = None
            if people:
                # If more than one person is found, the athlete is the biggest one in frame.
                athlete = max(people, key=_body_size)
                landmarks = [
                    {"x": lm.x, "y": lm.y, "z": lm.z, "visibility": lm.visibility}
                    for lm in athlete
                ]

            frames.append({
                "frame": frame_index,
                "time_ms": time_ms,
                "num_people": len(people),
                "landmarks": landmarks,
            })
            frame_index += 1

    cap.release()

    fps = fallback_fps
    if not fps_is_valid and len(frames) >= 2:
        # Real average fps = number of frame gaps / time between first and last frame.
        duration_s = (frames[-1]["time_ms"] - frames[0]["time_ms"]) / 1000
        if duration_s > 0:
            fps = (len(frames) - 1) / duration_s

    return {"fps": fps, "width": width, "height": height, "frames": frames}
