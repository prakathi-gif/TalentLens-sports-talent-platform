# TalentLens – AI Sports Talent Assessment Platform

[![CI](https://github.com/prakathi-gif/TalentLens-sports-talent-platform/actions/workflows/ci.yml/badge.svg)](https://github.com/prakathi-gif/TalentLens-sports-talent-platform/actions/workflows/ci.yml)

**Live demo:** https://talent-lens-flax-three.vercel.app

Many athletes in small towns and villages never get a proper fitness assessment. With TalentLens,
an athlete records a fitness test on their phone. The AI counts the reps, checks the form, and
scores the result against others of the same age and gender. Coaches then see results they can
trust, so they can spot talent wherever it is.

## Features

**For athletes**
- Record a test live in the browser (phone or laptop) or upload a video.
- Tests: **sit-ups, push-ups, squats** (rep counting) and **vertical jump** (height in cm).
- Feedback on every rep, for example "Not deep enough" or "Hips sagging".
- An annotated video with a skeleton overlay and a rep counter.
- A percentile score compared with the same age group and gender.
- Live progress while the video is analysed, plus history and badges.

**For coaches**
- A leaderboard with filters (test, age group, gender, region), a shortlist, and analytics charts.
- A review queue for results the AI flagged as suspicious.
- **Coach verification:** an official or government email address (such as `@sai.gov.in` or
  `@gov.in`) gets a one-time link. Anyone else uploads an ID document for an admin to check.

**Trust and anti-cheating**
- **Video quality check** before scoring: the whole body is visible, there is one person, and the
  video is long enough.
- **Integrity checks:** a different person mid-video, gaps, impossibly fast reps, the wrong
  exercise, or a sped-up or slowed-down jump video.
- **Official live test:** the app asks for a random start signal (for example "clap 2 times" or
  "raise one hand 3 times"). The signal must be done standing and facing the camera. This proves
  the video was recorded live, not prepared earlier.
- **My own trained model** (Random Forest) recognises which exercise is in the video.
  Leave-one-video-out evaluation: 7 of 7 videos correct.

## Architecture

```mermaid
flowchart LR
    U["Athlete / Coach<br/>(browser or phone)"] --> F["Frontend<br/>React + Vite<br/>(Vercel)"]
    F -- "REST + JWT" --> B["Backend API<br/>Express + Socket.io<br/>(Render)"]
    B -. "live progress<br/>(Socket.io)" .-> F
    B --> M[("MongoDB Atlas")]
    B -- "add job" --> Q[("Redis<br/>BullMQ queue")]
    Q --> W["Worker<br/>(in the backend)"]
    W -- "video + X-API-Key" --> C["CV service<br/>FastAPI + MediaPipe<br/>(Render, Docker)"]
    W --> S[("Cloudinary<br/>videos + coach IDs")]
    B --> E["Brevo<br/>emails"]
```

1. The athlete uploads a video. The backend saves it and puts a job in the **queue**, so the
   website never waits on a slow request.
2. The **worker** sends the video to the **CV service**. MediaPipe finds 33 body points in each
   frame. Joint angles then count reps and check form, and the integrity checks run.
3. The worker saves the result and the annotated video, and tells the browser through **Socket.io**.

## Tech stack

| Part | Technology |
|---|---|
| CV service | Python, FastAPI, MediaPipe Pose, OpenCV, NumPy, scikit-learn, ffmpeg |
| Backend | Node.js, Express 5, Socket.io, BullMQ, Multer, JWT, bcrypt, helmet |
| Frontend | React 19, Vite, Tailwind CSS v4, React Router, Recharts |
| Data and files | MongoDB (Mongoose), Redis, Cloudinary |
| DevOps | Docker, Docker Compose, Render Blueprint, Vercel |

## Project structure

```
talentlens/
├── cv-service/      Python AI service
│   ├── core/        pose, angles, rep counting, form checks, jump, quality, integrity, live signal
│   ├── ml/          features, training and evaluation of the exercise classifier
│   └── main.py      FastAPI app (/analyze, /health, /docs)
├── backend/         Express API + queue worker
│   ├── src/routes/  auth, athletes, uploads, jobs and results, coach, reviews, challenges, verification
│   ├── src/services/ scoring, badges, analytics, mailer, storage, CV client
│   └── scripts/     smoke test, demo data, coach admin tool
├── frontend/        React app (athlete and coach pages)
├── docker-compose.yml   the whole app on one computer
└── render.yaml          online deployment (Blueprint)
```

## Run it on your computer

### Option A: Docker (easiest)
Needs Docker Desktop.
```
copy backend\.env.example backend\.env
```
Put a long random value after `JWT_SECRET=` in `backend\.env`, then run:
```
docker compose up --build -d
```
Open http://localhost:8080. To stop it, run `docker compose down`.

### Option B: Run each part yourself
Needs Python 3.12, Node.js 20 or newer, MongoDB, and Redis. The commands below are for Windows
Command Prompt. On macOS or Linux, activate the venv with `source venv/bin/activate` instead.

**1. CV service**
```
cd cv-service
python -m venv venv
venv\Scripts\activate.bat
pip install -r requirements.txt
python download_model.py
python main.py
```

**2. Backend** (in a new window)
```
cd backend
copy .env.example .env
npm install
npm run dev
```
Set `JWT_SECRET` in `.env` before you start it.

**3. Frontend** (in a new window)
```
cd frontend
npm install
npm run dev
```
Open http://localhost:5173.

Optional: run `npm run seed` in `backend` to add demo athletes and results.

## Tests

GitHub Actions runs every test on each push ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)):
pytest for the CV service, Jest + Supertest for the backend, and a build of the frontend.

**CV service: 39 pytest tests** (angles, rep counting, form checks, jump physics, cheat checks,
live signal, the ML features, and the API with its key check). They need no video.
```
cd cv-service
venv\Scripts\activate.bat
pip install -r requirements-dev.txt
python -m pytest
```

**Backend: 36 Jest tests.** Unit tests cover scoring, badges, email levels, tokens and input checks.
API tests use Supertest on the real routes with a separate test database (`talentlens_jest`), and
cover sign-up and login, roles, headers and CORS, challenges, and coach email verification.
They need MongoDB and Redis running.
```
cd backend
npm test
```

**End to end:** `npm run smoke` (in `backend`) runs 111 checks against the running app, from uploads
and the queue to Socket.io events and live tests. It needs all three services running.

## Deployment

| Part | Host |
|---|---|
| Frontend | Vercel (root directory `frontend`, env `VITE_API_URL`) |
| Backend, CV service, Redis | Render, created together from [`render.yaml`](render.yaml) |
| Database | MongoDB Atlas |
| Files | Cloudinary (coach ID documents are private and open only through a signed link that expires) |
| Email | Brevo HTTP API (Render's free plan blocks SMTP ports) |

Secrets are environment variables, never stored in Git. The CV service only accepts calls that
carry a shared `X-API-Key`, which Render generates.

## Security

- Passwords are hashed with bcrypt. Login uses JWT, with role checks (athlete or coach).
- Login, sign-up and uploads are rate limited. File type and size are checked.
- helmet sets safe HTTP headers. CORS allows only the website's own address.
- Email-link tokens are random. Only their SHA-256 hash is stored; they are one-time and expire
  after 30 minutes.

## Limitations and next steps

- Free hosting is slow: a few minutes per video, and the app sleeps when unused.
- The exercise classifier was trained on a small set of videos; more data would make it stronger.
- Next: more training videos for the classifier, and a paid plan for faster analysis.
