"""The FastAPI service. The server does NOT need to be running: TestClient calls the app directly."""

import os

import pytest
from fastapi.testclient import TestClient

import config
from main import app

client = TestClient(app)
SAMPLE = os.path.join(config.BASE_DIR, "samples", "situps.mp4")


def analyze(test_type="situp", files=None, headers=None):
    return client.post("/analyze", data={"test_type": test_type}, files=files, headers=headers)


def test_health():
    r = client.get("/health")
    assert r.status_code == 200 and r.json()["status"] == "ok"
    assert r.json()["model_loaded"] is True, "Pose model missing - run: python download_model.py"


@pytest.mark.parametrize("test_type, file, status, error", [
    ("situp", None, 400, "invalid_request"),                          # no video
    ("burpee", ("a.mp4", b"x", "video/mp4"), 400, "invalid_test_type"),
    ("situp", ("a.txt", b"hello", "text/plain"), 400, "invalid_file_type"),
    ("situp", ("a.mp4", b"", "video/mp4"), 400, "empty_file"),
    ("situp", ("broken.mp4", os.urandom(50_000), "video/mp4"), 422, "unreadable_video"),
])
def test_bad_requests(test_type, file, status, error):
    r = analyze(test_type, files={"video": file} if file else None)
    assert r.status_code == status and r.json()["error"] == error, r.text


@pytest.mark.skipif(not os.path.exists(SAMPLE), reason="sample video not on this computer (not in Git)")
def test_real_video():
    with open(SAMPLE, "rb") as fh:
        r = analyze(files={"video": ("situps.mp4", fh, "video/mp4")})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["status"] == "ok" and body["rep_count"] == 2
    # The annotated video can be downloaded from the URL we returned.
    video_path = body["annotated_video_url"].split("/videos/")[1]
    assert client.get(f"/videos/{video_path}").status_code == 200


def test_api_key(monkeypatch):
    # Online a key is set: only callers with the right X-API-Key get in.
    monkeypatch.setattr(config, "API_KEY", "test-secret")
    assert client.get("/health").status_code == 200                       # health stays public
    r = analyze("squat")
    assert r.status_code == 401 and r.json()["error"] == "unauthorized"
    assert analyze("squat", headers={"X-API-Key": "wrong"}).status_code == 401
    assert client.get("/videos/x.mp4").status_code == 401
    r = analyze("squat", headers={"X-API-Key": "test-secret"})
    assert r.status_code == 400 and r.json()["error"] == "invalid_request"  # key OK -> normal check
