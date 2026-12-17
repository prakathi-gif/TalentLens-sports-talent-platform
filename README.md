# TalentLens – AI Sports Talent Assessment Platform

A full-stack computer vision web app based on **Smart India Hackathon 2025, problem statement SIH25073**
(Ministry of Youth Affairs & Sports / Sports Authority of India):
*"AI-Powered Mobile Platform for Democratizing Sports Talent Assessment."*

Athletes in rural and remote areas often can't get a standardised fitness assessment. With TalentLens,
an athlete records a fitness test on their phone. AI checks and scores the video, and coaches and
officials see verified results so they can spot talent.

## Features (so far)
- **Automatic rep counting** for sit-ups, push-ups and squats using MediaPipe Pose and joint angles
- **Form feedback per rep**, e.g. "Not deep enough" or "Body not straight – hips sagging"
- **Video quality check** before scoring: full body visible, one person, enough frames
- **Annotated video** with a skeleton overlay and a live rep counter
- **Percentile score** compared with others of the same age group and gender
- **Leaderboard** with filters (test, age group, gender, region) and a **coach shortlist**
- **Live progress updates** while a video is being analysed (Socket.io)

## Architecture
```
React app  ->  Express API (Node.js)  ->  job queue + worker  ->  FastAPI CV service (Python)
           <-  live updates (Socket.io)                            MediaPipe Pose + OpenCV
```

## Tech stack
| Part | Technology |
|---|---|
| CV service | Python, FastAPI, MediaPipe Pose, OpenCV, NumPy, ffmpeg |
| Backend | Node.js, Express, Multer, Socket.io |
| Frontend | React (Vite), Tailwind CSS, React Router, Recharts *(in progress)* |
| Data | JSON files behind a data-access layer, moving to MongoDB |

## Progress
- [x] CV core: pose keypoints, joint angles, rep counting
- [x] Push-ups and squats, form feedback, quality check, annotated video
- [x] FastAPI CV service
- [x] Express backend: REST API, job queue, Socket.io, percentile scoring
- [ ] React frontend (athlete and coach)
- [ ] MongoDB and JWT authentication
- [ ] BullMQ + Redis, Docker Compose
- [ ] Custom-trained form classifier
- [ ] Vertical jump and cheat detection
- [ ] Deployment

*A full README with setup steps, API docs and screenshots will be added when the project is complete.*
