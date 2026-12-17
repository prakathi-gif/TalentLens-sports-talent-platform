"""
Downloads the MediaPipe pose model file into cv-service/models/.
Run once:  python download_model.py
"""

import os
import urllib.request

import config


def download_model():
    if os.path.exists(config.POSE_MODEL_PATH):
        print(f"Model already exists: {config.POSE_MODEL_PATH}")
        return

    os.makedirs(config.MODELS_DIR, exist_ok=True)
    print(f"Downloading {config.POSE_MODEL_URL} ...")
    urllib.request.urlretrieve(config.POSE_MODEL_URL, config.POSE_MODEL_PATH)
    size_mb = os.path.getsize(config.POSE_MODEL_PATH) / 1_000_000
    print(f"Saved to {config.POSE_MODEL_PATH} ({size_mb:.1f} MB)")


if __name__ == "__main__":
    download_model()
