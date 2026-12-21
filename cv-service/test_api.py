"""
Quick checks for the FastAPI service. The server does NOT need to be running:
FastAPI's TestClient calls the app directly.
Run:  python test_api.py
(Stage 12 turns these into proper pytest tests.)
"""

import os

from fastapi.testclient import TestClient

from main import app

client = TestClient(app)
SAMPLE = os.path.join("samples", "situps.mp4")

# --- /health ---
r = client.get("/health")
assert r.status_code == 200 and r.json()["status"] == "ok", r.text
assert r.json()["model_loaded"] is True, "Pose model missing - run: python download_model.py"
print("GET /health: OK", r.json())

# --- Bad requests ---
r = client.post("/analyze", data={"test_type": "situp"})
assert r.status_code == 400 and r.json()["error"] == "invalid_request", r.text
print("missing video -> 400 invalid_request: OK")

r = client.post("/analyze", data={"test_type": "burpee"}, files={"video": ("a.mp4", b"x", "video/mp4")})
assert r.status_code == 400 and r.json()["error"] == "invalid_test_type", r.text
print("unknown test type -> 400 invalid_test_type: OK")

r = client.post("/analyze", data={"test_type": "situp"}, files={"video": ("a.txt", b"hello", "text/plain")})
assert r.status_code == 400 and r.json()["error"] == "invalid_file_type", r.text
print("wrong file type -> 400 invalid_file_type: OK")

r = client.post("/analyze", data={"test_type": "situp"}, files={"video": ("a.mp4", b"", "video/mp4")})
assert r.status_code == 400 and r.json()["error"] == "empty_file", r.text
print("empty file -> 400 empty_file: OK")

r = client.post("/analyze", data={"test_type": "situp"},
                files={"video": ("broken.mp4", os.urandom(50_000), "video/mp4")})
assert r.status_code == 422 and r.json()["error"] == "unreadable_video", r.text
print("corrupted video -> 422 unreadable_video: OK")

# --- A real video ---
if os.path.exists(SAMPLE):
    with open(SAMPLE, "rb") as fh:
        r = client.post("/analyze", data={"test_type": "situp"}, files={"video": ("situps.mp4", fh, "video/mp4")})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["status"] == "ok" and body["rep_count"] == 2, body
    assert os.path.exists(body["annotated_video_path"])
    # The annotated video can be downloaded from the URL we returned.
    video_path = body["annotated_video_url"].split("/videos/")[1]
    assert client.get(f"/videos/{video_path}").status_code == 200
    print(f"real sit-up video -> 200, {body['rep_count']} reps, annotated video served: OK")
else:
    print(f"(skipped real video test: {SAMPLE} not found)")

# Stage 11: with a key set (online), only callers with the right X-API-Key get in.
import config
config.API_KEY = "test-secret"
assert client.get("/health").status_code == 200                      # health stays public
r = client.post("/analyze", data={"test_type": "squat"})
assert r.status_code == 401 and r.json()["error"] == "unauthorized", r.text
r = client.post("/analyze", data={"test_type": "squat"}, headers={"X-API-Key": "wrong"})
assert r.status_code == 401
assert client.get("/videos/x.mp4").status_code == 401
r = client.post("/analyze", data={"test_type": "squat"}, headers={"X-API-Key": "test-secret"})
assert r.status_code == 400 and r.json()["error"] == "invalid_request"  # key OK -> normal check (no video)
config.API_KEY = ""
print("API key: no key / wrong key -> 401, right key -> allowed, /health public: OK")

print("\nAll API checks passed.")
