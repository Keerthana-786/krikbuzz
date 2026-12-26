# BOUNDARYVERSE

**Step Inside the Game.** A cricket platform that takes place inside a full-screen 3D stadium. Every ball of a live, simulated T20 is recorded by the backend, sent over WebSockets and played out on the field by animated players, while fans predict overs, chat and question the match.

React 18, Three.js (React Three Fiber, drei), Framer Motion, Tailwind 4, FastAPI, SQLAlchemy, PostgreSQL, Google Gemini.

All matches are simulated and labelled as such. The 3D scene only displays what the backend recorded; it never calculates a score.

## What is in it

| Page | What it does |
| --- | --- |
| Home `/` | Fly-through of the ground as you scroll: live score, matches, big moments, featured players, videos |
| Live `/match/demo` | Six cameras with orbit, zoom and pan, full-stadium mode, scoreboard, ball-by-ball feed with AI commentary, scorecard, overs, admin start/pause |
| Predictions | Pick 0-5, 6-10 or 11+ on 3D plinths or buttons. 10 points for the right range, 3 for the next one |
| Leaderboard | 3D podium, per match or all time |
| Analytics | 3D bars per over, score progression, innings comparison, partnerships, and tables of every figure |
| Fan chat | Live chat; the latest messages appear on placards in the stand |
| Ask the Match | Questions answered only from the match record |
| Cricket Cinema | YouTube videos by category in the official player |

## Run it locally

You need Docker, Python 3.12+ and Node 20+.

```bash
docker compose up -d
```

```bash
cd backend
python -m venv .venv
source .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env           # set JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD
uvicorn app.main:app --port 8000
```

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. The demo match starts with the server and a new one follows about 15 seconds after each result. Sign in with the admin account to pause or start it from the live page.

`docker compose down -v` deletes the database: the compose file uses an anonymous volume.

## Settings

Backend (`backend/.env`, see `backend/.env.example`):

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL URL. `postgres://` and `postgresql://` are both accepted |
| `JWT_SECRET` | Signing key, 32+ random characters |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Admin account created on first start |
| `CORS_ORIGINS` | Comma-separated frontend origins |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Optional. Without them, AI features fall back (see below) |
| `YOUTUBE_API_KEY`, `YOUTUBE_VIDEO_URLS` | Optional, see Cricket Cinema |
| `SIM_INTERVAL_SECONDS` | Seconds per ball, default 2.5, capped at 2.9 |
| `DEMO_AUTOSTART`, `DEMO_BREAK_SECONDS` | Start the demo with the server (1), pause between matches (15) |
| `CHAT_RATE_LIMIT_MAX`, `CHAT_RATE_LIMIT_WINDOW` | 5 messages per 10 seconds per user |
| `ASK_RATE_LIMIT_MAX`, `AI_COMMENTARY_PER_MINUTE` | 8 questions per user per minute; 8 AI ball reactions per minute in total |

Frontend (`frontend/.env`): `VITE_API_URL` and `VITE_WS_URL`. Leave both empty locally; Vite proxies to port 8000.

## Cricket Cinema

Set one of these on the backend. Keys never reach the browser.

- **`YOUTUBE_API_KEY`**: a YouTube Data API v3 key. Featured, highlights, news and stadium videos come from the uploads of verified official channels; coaching and analysis use search. Results are cached for six hours to stay inside the free daily quota.
- **`YOUTUBE_VIDEO_URLS`**: your own list, for example `highlights|https://www.youtube.com/watch?v=VIDEO_ID,batting|https://youtu.be/VIDEO_ID`.

With neither, the page offers links to official channels and a box to play any YouTube link. Videos use the official IFrame player on `youtube-nocookie.com`, never autoplay, and show a "Watch on YouTube" link when the owner has disabled embedding.

## How AI is used

| Feature | With Gemini | Without it, or if it fails |
| --- | --- | --- |
| Reactions to fours, sixes and wickets; over summaries | Written from the recorded delivery, only while someone is watching | Over summaries fall back to plain text; balls keep their standard line |
| Ask the Match | Answers from the match's own data, and says so when the data has no answer | Current scoreboard, labelled as such |
| Chat moderation | Checked after a word filter | Word filter only, and the page says so |

AI output is text only. Nothing it returns can change a score, a player or a result.

## API

Interactive docs are at `/docs` on the backend. `{id}` is a match number or `demo`.

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/api/health` | Public | Status, and whether AI is configured |
| POST | `/api/auth/signup`, `/api/auth/login` | Public | Returns a JWT. Repeated failed logins are throttled |
| GET | `/api/auth/me` | User | Profile and prediction record |
| GET | `/api/matches`, `/api/matches/{id}` | Public | Match list; full detail with scorecards, overs and partnerships |
| GET | `/api/matches/{id}/balls?since=` | Public | Deliveries after a sequence number |
| GET, POST | `/api/matches/{id}/predictions` | User | Own predictions; submit `{over, choice, innings?}` |
| GET | `/api/matches/{id}/leaderboard`, `/api/leaderboard` | Public | Match and all-time standings |
| GET, POST | `/api/matches/{id}/chat` | Read public, write user | History; send a message |
| POST | `/api/matches/{id}/ask` | User | `{question}` |
| POST | `/api/matches/{id}/simulate`, `/pause` | Admin | Control the simulator |
| GET | `/api/videos?category=` | Public | Cricket Cinema videos |
| WS | `/ws?matchId=&since=` | Public, chat needs a token | Replay, then live events |

## Tests

```bash
cd backend && python -m pytest
```

```bash
cd frontend && npm test && npm run build
```

Backend tests always use a temporary SQLite file and refuse to run against anything else, so they cannot touch your development database. Frontend tests cover the choreography: outcomes match the recorded delivery, bursts after a reconnection are handled, and fielders stay inside the rope.

## Deploy

**Backend and PostgreSQL on Render.** Push to GitHub and create a Blueprint from `render.yaml`. Set `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `CORS_ORIGINS` (your Vercel URL) and any Gemini or YouTube values. Keep one worker; `ARCHITECTURE.md` explains why.

**Frontend on Vercel.** Import the repository with root directory `frontend`. Build `npm run build`, output `dist`. Set `VITE_API_URL=https://your-backend.onrender.com` and `VITE_WS_URL=wss://your-backend.onrender.com`.

On Render's free plan the service sleeps when idle and the demo pauses with it. It resumes from the last recorded ball.

The database and Render service still carry the project's original name internally. Renaming them would create new, empty ones, so do it only when you are ready to move the data.
