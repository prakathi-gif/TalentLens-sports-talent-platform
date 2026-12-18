# TalentLens CV service (Python + MediaPipe + FastAPI)
FROM python:3.12-slim

# System libraries that OpenCV / MediaPipe need on Linux
RUN apt-get update \
    && apt-get install -y --no-install-recommends libgl1 libglib2.0-0 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
ENV PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1

# Install packages first: Docker caches this step until requirements.txt changes,
# so later rebuilds after code changes are fast.
COPY requirements.txt .
RUN pip install -r requirements.txt

COPY . .
# Download the pose model into the image, so the container works offline.
RUN python download_model.py

# Don't run as root: if someone broke in through the app, they would have few rights.
RUN useradd --create-home appuser \
    && mkdir -p output uploads \
    && chown -R appuser /app/output /app/uploads
USER appuser

# 0.0.0.0 = accept connections from other containers (127.0.0.1 would only allow itself)
ENV CV_HOST=0.0.0.0 CV_PORT=8000
EXPOSE 8000

# Docker checks this every 15 s; other services wait until it says "healthy".
HEALTHCHECK --interval=15s --timeout=5s --start-period=60s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=4)"

CMD ["python", "main.py"]
