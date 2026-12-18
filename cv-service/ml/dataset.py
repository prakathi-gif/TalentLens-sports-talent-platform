"""
Builds the training data from videos in dataset/<label>/.

  dataset/
    situp/   video1.mp4, video2.webm, ...
    pushup/  ...
    squat/   ...
    other/   (optional) standing, walking, stretching...

MediaPipe is slow, so each video's keypoints are saved in dataset/.cache the first
time. The next run re-uses them (unless the video file changed).
"""

import os

import numpy as np

import config
from core.pose_extractor import extract_keypoints
from ml.features import video_windows

LANDMARK_COUNT = 33


def find_videos():
    """List of (label, path) for every video in the dataset folders."""
    videos = []
    for label in config.ML_LABELS:
        folder = os.path.join(config.DATASET_DIR, label)
        if not os.path.isdir(folder):
            continue
        for name in sorted(os.listdir(folder)):
            if os.path.splitext(name)[1].lower() in config.ALLOWED_VIDEO_EXTENSIONS:
                videos.append((label, os.path.join(folder, name)))
    return videos


def _cache_path(label, video_path):
    # The file size + modified time are part of the name: a changed video gets a new cache file.
    stat = os.stat(video_path)
    name = f"{os.path.basename(video_path)}.{stat.st_size}.{int(stat.st_mtime)}.npz"
    return os.path.join(config.DATASET_CACHE_DIR, label, name)


def _save_keypoints(path, keypoints):
    frames = keypoints["frames"]
    points = np.full((len(frames), LANDMARK_COUNT, 4), np.nan, dtype=np.float32)
    for i, frame in enumerate(frames):
        if frame["landmarks"]:
            points[i] = [[p["x"], p["y"], p["z"], p["visibility"]] for p in frame["landmarks"]]
    os.makedirs(os.path.dirname(path), exist_ok=True)
    np.savez_compressed(
        path, points=points,
        times=np.array([f["time_ms"] for f in frames]),
        size=np.array([keypoints["width"], keypoints["height"]]),
        fps=np.array([keypoints["fps"]]),
    )


def _load_keypoints(path):
    """Rebuild the same dict extract_keypoints() returns."""
    data = np.load(path)
    frames = []
    for i, (row, time_ms) in enumerate(zip(data["points"], data["times"])):
        landmarks = None
        if not np.isnan(row[0, 0]):
            landmarks = [{"x": float(x), "y": float(y), "z": float(z), "visibility": float(v)} for x, y, z, v in row]
        frames.append({"frame": i, "time_ms": int(time_ms), "num_people": int(landmarks is not None), "landmarks": landmarks})
    width, height = (int(v) for v in data["size"])
    return {"fps": float(data["fps"][0]), "width": width, "height": height, "frames": frames}


def get_keypoints(label, video_path):
    """Keypoints for one video, from the cache if possible."""
    cache = _cache_path(label, video_path)
    if os.path.exists(cache):
        return _load_keypoints(cache)
    print(f"  running MediaPipe on {label}/{os.path.basename(video_path)} (first time only)...")
    keypoints = extract_keypoints(video_path)
    _save_keypoints(cache, keypoints)
    return keypoints


def build_dataset():
    """
    Returns X (windows x features), y (label per window), groups (video name per
    window) and a per-video summary. `groups` lets us test on videos the model has
    never seen (windows from one video are very similar, so they must stay together).
    """
    X_parts, y, groups, summary = [], [], [], []
    for label, path in find_videos():
        X_video, _starts = video_windows(get_keypoints(label, path))
        video_id = f"{label}/{os.path.basename(path)}"
        summary.append({"video": video_id, "label": label, "windows": len(X_video)})
        if len(X_video) == 0:
            continue
        X_parts.append(X_video)
        y += [label] * len(X_video)
        groups += [video_id] * len(X_video)

    X = np.vstack(X_parts) if X_parts else np.empty((0, 0))
    return X, np.array(y), np.array(groups), summary
