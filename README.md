# BOUNDARYVERSE — "Step Inside the Game."

An immersive, full-screen 3D AI-powered cricket platform built with Three.js, React Three Fiber, `@react-three/drei`, Framer Motion, FastAPI, PostgreSQL, SQLAlchemy, WebSockets, and Google Gemini AI.

## Features
- **Immersive 3D Stadium & Broadcast Match Centre**: Full-screen Three.js / React Three Fiber 3D cricket stadium (`StadiumScene`, `StadiumLighting`, `CameraController`, `CricketPlayers`, `CricketBall3D`) with 6 camera modes (`Aerial`, `Broadcast`, `Pitch`, `Bowler`, `Batsman`, `Boundary`), fullscreen stadium toggle, 11 fielders, 2 umpires, wicketkeeper, batters, bowler, instanced spectators, and real-time 3D ball trajectories synced to WebSocket deliveries.
- **Cricket Cinema (`/cinema`)**: Privacy-enhanced YouTube embeds (`youtube-nocookie.com`) across Featured, Highlights, Analysis, Batting/Bowling Tutorials, News, and Stadium categories using `YOUTUBE_API_KEY` (server-side only) or manual `YOUTUBE_VIDEO_URLS`, plus graceful fallback & official channel links.
- **Demo Match ID (`demo`)**: Supports both `/api/matches/demo` / `/ws?matchId=demo` and numeric match IDs.
- **Adaptive 3D Quality & Accessibility**: `Low`, `Medium`, `High`, `Ultra`, and `2D Fallback` presets, automatic WebGL detection, `prefers-reduced-motion` support, and accessible 2D numeric alternatives.
- **Live Scorecards & 3D Analytics (`/analytics`)**: Real-time scoreboard, run rate, target chase & RRR, batting/bowling scorecards, fall of wickets, and rotatable 3D over-by-over run bars.
- **3D Over Predictions & Podium Leaderboard**: Interactive floating 3D prediction pods (`0-5`, `6-10`, `11+`) locked when the over begins (+10 exact / +3 adjacent) and a 3D Gold/Silver/Bronze championship podium.
- **2-Innings Cricket Simulator**: Async delivery engine (~2.5s per ball), persisted sequentially with race-condition locking (`asyncio.Lock` + PostgreSQL row lock + unique `(match_id, seq)`).
- **Zero-Gap WebSocket Reconnection**: Clients reconnect with `?matchId={id}&since={lastSeq}` to replay every missed delivery in strict sequence order before resuming live updates.
- **3D Fan Lounge & Moderated Chat**: Real-time WebSocket chat with persistent history, sliding-window rate limiting (**max 5 messages / 10s per user**), fast profanity filter, and Gemini AI moderation.
- **3D Holographic Ask the Match AI**: Interactive 3D Gemini AI orb with dynamic match-status suggestions, voice-input-ready Web Speech support, bulleted stat answers, Clear Chat, Retry, and strict PostgreSQL grounding.
- **Authentication & RBAC**: Bcrypt password hashing, HS256 JWT tokens, protected routes, user achievement badges & stats, and admin-only simulator controls (`POST /api/matches/{id}/simulate` & `/pause`).

## Local Setup

### 1. Database (PostgreSQL via Docker)
```bash
docker compose up -d
```

### 2. Backend (FastAPI)
```bash
cd backend
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env             # configure JWT_SECRET, ADMIN_*, GEMINI_*
uvicorn app.main:app --reload --port 8000
```
API docs: http://localhost:8000/docs

### 3. Frontend (React + Vite + Tailwind)
```bash
cd frontend
npm install
npm run dev
```
Open: http://localhost:5173

To run the live demo match: sign in with your `ADMIN_EMAIL` / `ADMIN_PASSWORD`, open **Live Match**, and click **Start Simulator** (or call `POST /api/matches/1/simulate` with `Authorization: Bearer <token>`).

## Automated Testing
```bash
cd backend
python -m pytest tests/test_core.py -v
python -m pytest tests/test_comprehensive.py -v
```
Tests run against isolated SQLite databases and cover auth, RBAC, API contracts, score calculation, 2-innings simulation, WebSocket replay/broadcast, prediction locking & scoring, leaderboard ranking, chat rate limiting & moderation, and Gemini AI guardrails.

## Required API Contracts
| Method | Endpoint | Auth | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Health & AI status check |
| `POST` | `/api/auth/signup` | Public | Register user (`{username, email, password}`) |
| `POST` | `/api/auth/login` | Public | Login (`{email, password}`) |
| `GET` | `/api/auth/me` | User | Authenticated user profile & stats |
| `GET` | `/api/matches` | Public | List matches with live scores |
| `GET` | `/api/matches/{id}` | Public | Full match detail, scorecards & over commentary |
| `GET` | `/api/matches/{id}/balls?since={seq}` | Public | Retrieve deliveries after `seq` |
| `WS` | `/ws?matchId={id}&since={seq}` | Public (chat requires token) | Real-time stream + replay + live chat |
| `GET` | `/api/matches/{id}/predictions` | User | Current user's predictions for a match |
| `POST` | `/api/matches/{id}/predictions` | User | Submit `{over, choice}` (optional `innings`) |
| `GET` | `/api/matches/{id}/leaderboard` | Public | Match rankings (`rank, username, points, correct`) |
| `GET` | `/api/matches/{id}/chat` | Public | Persistent chat history |
| `POST` | `/api/matches/{id}/chat` | User | Send moderated, rate-limited chat message |
| `POST` | `/api/matches/{id}/ask` | User | Ask Gemini AI using grounded DB stats |
| `POST` | `/api/matches/{id}/simulate` | Admin | Start/resume live match simulator |
| `POST` | `/api/matches/{id}/pause` | Admin | Pause live match simulator |

## Deployment

### Backend (Render) + PostgreSQL
1. Push repository to GitHub (never commit `.env`).
2. Use `render.yaml` Blueprint (or create a Web Service pointing to `backend/` with `uvicorn app.main:app --host 0.0.0.0 --port $PORT --workers 1` and a PostgreSQL database).
3. Set `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `GEMINI_API_KEY`, `GEMINI_MODEL`, and `CORS_ORIGINS` (your Vercel URL).
   - `postgres://` and `postgresql://` URLs are normalized automatically to `postgresql+psycopg://`.

### Frontend (Vercel)
1. Import repository in Vercel with Root Directory set to `frontend`.
2. Build command: `npm run build` · Output directory: `dist`.
3. Set environment variables:
   - `VITE_API_URL=https://<your-render-service>.onrender.com`
   - `VITE_WS_URL=wss://<your-render-service>.onrender.com`
4. `frontend/vercel.json` handles SPA route rewrites automatically.
