"""
Stage 11: put the CV service online on Hugging Face Spaces (free, Docker).

What it does:
  1. creates the Space (a public Docker app) if it doesn't exist yet
  2. uploads only the files the service needs (code, Dockerfile, my trained model)
  3. saves CV_API_KEY as a Space secret (so only our backend can use the service)
Hugging Face then builds the Docker image and starts the service (takes ~5-10 minutes).

Needs (cmd, in the cv-service folder, venv active):
  pip install huggingface_hub                 (only on my PC, not in the Docker image)
  set HF_TOKEN=hf_...                         (a "write" token from huggingface.co/settings/tokens)
  set HF_SPACE=<your-hf-username>/talentlens-cv
  set CV_API_KEY=<a long random secret, the SAME value as in the backend on Render>
  python deploy_hf.py
Run it again after changing the CV code to upload the new version.
"""

import os
import sys

from huggingface_hub import HfApi

# The Space's settings page on Hugging Face reads this header from README.md.
SPACE_README = """---
title: TalentLens CV Service
emoji: 🏃
colorFrom: green
colorTo: blue
sdk: docker
app_port: 8000
pinned: false
short_description: AI rep counting and form checks for TalentLens
---

The AI part of TalentLens (MediaPipe pose + FastAPI). It is called by the TalentLens backend;
`/analyze` and `/videos` need the shared `X-API-Key`. Health check: `/health`.
"""

# Only these files go online (no venv, videos, dataset or tests).
FILES = [
    "Dockerfile",
    ".dockerignore",
    "requirements.txt",
    "config.py",
    "main.py",
    "download_model.py",
    "core/*.py",
    "ml/*.py",
    "models/exercise_classifier.joblib",
]


def need(name):
    value = os.getenv(name, "").strip()
    if not value:
        sys.exit(f"Please set {name} first (see the top of deploy_hf.py).")
    return value


def main():
    token, space, api_key = need("HF_TOKEN"), need("HF_SPACE"), need("CV_API_KEY")
    if not os.path.exists("models/exercise_classifier.joblib"):
        print("Note: models/exercise_classifier.joblib not found - the exercise check will be off online.")

    api = HfApi(token=token)
    api.create_repo(space, repo_type="space", space_sdk="docker", exist_ok=True)
    print(f"Space ready: https://huggingface.co/spaces/{space}")

    api.add_space_secret(space, "CV_API_KEY", api_key)
    print("Secret CV_API_KEY saved in the Space.")

    api.upload_file(path_or_fileobj=SPACE_README.encode(), path_in_repo="README.md",
                    repo_id=space, repo_type="space", commit_message="Space settings")
    api.upload_folder(folder_path=".", repo_id=space, repo_type="space", allow_patterns=FILES,
                      commit_message="Deploy TalentLens CV service")

    host = space.replace("/", "-").replace("_", "-").replace(".", "-").lower()
    print("\nUploaded. Hugging Face is now building it (about 5-10 minutes).")
    print(f"Watch the build:  https://huggingface.co/spaces/{space}")
    print(f"When it's ready:  https://{host}.hf.space/health")
    print(f"Use this as CV_SERVICE_URL on Render:  https://{host}.hf.space")


if __name__ == "__main__":
    main()
