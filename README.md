# BOUNDARYVERSE

**Step Inside the Game.** A cricket platform that takes place inside a full-screen 3D stadium. Every ball of a live, simulated T20 is recorded by the backend, sent over WebSockets and played out on the field by animated players, while fans predict overs, chat and question the match.

React 18, Three.js (React Three Fiber, drei), Framer Motion, Tailwind 4, FastAPI, SQLAlchemy, PostgreSQL, Google Gemini.

All matches are simulated and labelled as such. The 3D scene only displays what the backend recorded; it never calculates a score.

| | |
| --- | --- |
| Live site | https://krikbuzz-live-3d.web.app |
| API docs | https://krikbuzz-live-api-nws9.onrender.com/docs |
| Architecture | [ARCHITECTURE.md](ARCHITECTURE.md) |

The API runs on a free plan that sleeps when idle, so the first visit can take about a minute.

Contents: [Features](#what-is-in-it) · [Status](#feature-status) · [Test logins](#test-logins) · [Setup](#run-it-locally) · [Settings](#settings) · [API](#api) · [Tests](#tests) · [Deploy](#deploy) · [AI usage log](#ai-usage-log)

## What is in it

| Page | What it does |
| --- | --- |
| Home `/` | Fly-through of the ground as you scroll: live score, matches, big moments, featured players, alerts and install |
| Live `/match/demo` | Six cameras with orbit, zoom and pan, full-stadium mode, scoreboard, ball-by-ball feed with AI commentary, scorecard, overs, admin start/pause |
| Predictions | Pick 0-5, 6-10 or 11+ on 3D plinths or buttons. 10 points for the right range, 3 for the next one |
| Leaderboard | 3D podium, per match or all time |
| Analytics | 3D bars per over, score progression, innings comparison, partnerships, and tables of every figure |
| Fan chat | Live chat; the latest messages appear on placards in the stand |
| Ask the Match | Typed or spoken questions, answered only from the match record, optionally read aloud |

Three extras work across the app: **push notifications for wickets**, an **installable app with an offline scorecard**, and **voice questions**. Each has a section below.

## Feature status

As of 26 December 2026. "Tested" means covered by the automated tests; "live" means seen working on the deployed site.

| Feature | Status | Notes |
| --- | --- | --- |
| Continuous live match, scoring, WebSocket feed | Done | Tested, live |
| 3D stadium and 2D fallback | Done | 3D seen live; the choreography is tested, the rendering is not |
| Scorecard, analytics, partnerships | Done | Tested, live |
| AI commentary on fours, sixes and wickets | Done | Tested with a stand-in for Gemini; live with real Gemini |
| Sign-up and login | Done | Tested; sign-up not yet checked on the live site |
| Over predictions and leaderboards | Done | Tested; submitting not yet checked on the live site |
| Fan chat and moderation | Done | Tested; posting not yet checked on the live site |
| Ask the Match, typed | Done | Tested; asking not yet checked on the live site |
| Ask the Match, by voice | Done | Text handling is tested; speech depends on the browser |
| Admin start and pause | Done | Tested; needs an admin account on the server |
| Installable app and offline scorecard | Partly verified | Saved scorecards are tested; offline mode not yet confirmed on the live site |
| Wicket push alerts | Built, off on the live site | Tested; the live server has no VAPID keys yet |

## Test logins

| Role | Email | Password |
| --- | --- | --- |
| Fan | Create one on the Sign in page | Any 8 to 72 characters; no email confirmation |
| Admin (can start and pause the match) | TODO | TODO |

Everything except predictions, chat, Ask the Match and the admin controls works without an account.

Locally, the admin account is whatever you set as `ADMIN_EMAIL` and `ADMIN_PASSWORD`.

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
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Wicket alerts. Without all three, alerts are off |
| `SIM_INTERVAL_SECONDS` | Seconds per ball, default 2.5, capped at 2.9 |
| `DEMO_AUTOSTART`, `DEMO_BREAK_SECONDS` | Start the demo with the server (1), pause between matches (15) |
| `CHAT_RATE_LIMIT_MAX`, `CHAT_RATE_LIMIT_WINDOW` | 5 messages per 10 seconds per user |
| `ASK_RATE_LIMIT_MAX`, `AI_COMMENTARY_PER_MINUTE` | 8 questions per user per minute; 8 AI ball reactions per minute in total |

Frontend (`frontend/.env`): `VITE_API_URL` and `VITE_WS_URL`. Leave both empty locally; Vite proxies to port 8000.

## Wicket alerts

Alerts use standard Web Push. Create a key pair once per deployment:

```bash
cd backend && python -m app.push
```

Put the three printed lines in `backend/.env` (or the Render environment), replace the address in `VAPID_SUBJECT` with a real contact (`mailto:` or `https://`), and restart the backend. The private key stays on the backend; browsers only ever get the public one. If you change the keys later, browsers renew their subscription the next time the app is opened.

Turn alerts on with the bell on the live page or in Settings. The browser asks for permission only after that click. Each wicket in the live demo match sends one notification with the player, team, score, over and match, and a click opens that match. No other delivery sends anything. The demo runs all day, so expect a wicket every minute or so while alerts are on.

| Browser | Alerts |
| --- | --- |
| Chrome, Edge, Firefox on desktop and Android | Yes |
| Safari on macOS 13 or later | Yes |
| iPhone and iPad, iOS 16.4 or later | Only after adding the app to the Home Screen |

Push and offline mode need HTTPS. `localhost` is exempt, a phone opening `http://192.168...` is not.

## Install and use offline

- **Chrome or Edge, desktop and Android:** Settings, then Install BOUNDARYVERSE.
- **iPhone and iPad:** in Safari, Share, then Add to Home Screen.
- **Safari on Mac (Sonoma or later):** File, then Add to Dock.

Without a connection the app still opens and shows the last score, scorecard, player figures and ball-by-ball feed, under the notice "Offline – Showing last synchronized score." with the time of the last sync. Nothing is labelled live until the server answers again; then everything refreshes by itself. The three most recently opened matches are kept.

Predictions, chat and questions are switched off while offline. Nothing is queued, because an over would already have locked by the time it was sent.

Offline mode is part of the production build. To try it locally:

```bash
cd frontend && npm run build && npm run preview
```

## Voice questions

On Ask the Match, press the microphone and speak. Your words appear in the question box, where you can edit them before pressing Ask. They go to the same endpoint as typed questions. The speaker button reads answers aloud; it starts muted.

| Browser | Speaking a question | Reading aloud |
| --- | --- | --- |
| Chrome, Edge | Yes | Yes |
| Safari on macOS and iOS | Yes, with Siri or Dictation enabled | Yes |
| Firefox and others without the Web Speech API | No, the page says so and typing works as usual | Yes |

Speech is turned into text by the browser, and some browsers, including Chrome, send the audio to their own service to do it. BOUNDARYVERSE never receives audio.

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
| GET | `/api/push/config` | Public | Whether alerts are on, and the public key |
| POST | `/api/push/subscribe`, `/api/push/unsubscribe` | Public, linked to the user if signed in | Wicket alert subscriptions |
| WS | `/ws?matchId=&since=` | Public, chat needs a token | Replay, then live events |

## Tests

```bash
cd backend && python -m pytest
```

```bash
cd frontend && npm test && npm run build
```

Backend tests always use a temporary SQLite file and refuse to run against anything else, so they cannot touch your development database. Frontend tests cover the choreography: outcomes match the recorded delivery, bursts after a reconnection are handled, and fielders stay inside the rope. They also cover the saved scorecards and the speech text. Push tests run the real encryption and signing against a stand-in push service.

## Deploy

**Backend and PostgreSQL on Render.** Push to GitHub and create a Blueprint from `render.yaml`. Set `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `CORS_ORIGINS` (your frontend URL) and any Gemini and VAPID values. Keep one worker; `ARCHITECTURE.md` explains why.

**Frontend on Firebase Hosting.** `firebase.json` holds the hosting rules and `.firebaserc` the project. Put your backend address in `frontend/.env.production`, then:

```bash
cd frontend && npm run build && cd .. && firebase deploy --only hosting
```

Pushing to GitHub does not update the Firebase site; run the command again. `frontend/vercel.json` is included if you prefer Vercel: use root directory `frontend`, and set `VITE_API_URL` and `VITE_WS_URL` there.

On Render's free plan the service sleeps when idle and the demo pauses with it. It resumes from the last recorded ball.

The database and Render service still carry the project's original name internally. Renaming them would create new, empty ones, so do it only when you are ready to move the data.

## AI usage log

This section covers AI used to **build** the project. For AI inside the app, see [How AI is used](#how-ai-is-used).

**Tool:** Claude Opus 5.6 in Claude Code. Commits it worked on carry a `Co-Authored-By: Claude` line.

| Date (2026, IST) | Commit | What AI was used for |
| --- | --- | --- |
| 26 Dec, 10:29 | `e8eceef` | In-progress work before the full-screen 3D rebuild |
| 26 Dec, 10:34 | `6b85374` | Backend: continuous demo, resilient simulator, rate limits, isolated tests |
| 26 Dec, 11:02 | `47edb38` | Frontend: full-screen 3D stadium, new layout and pages |
| 26 Dec, 11:10 | `f1e96c6` | Documentation, deployment settings, stricter AI commentary, 3D memory fix |
| 26 Dec, 12:54 | `c991bbb` | Wicket alerts, offline app, voice questions; removed the YouTube feed |
| 26 Dec, 18:37 | `5f7453e` | Corrected batter totals in AI commentary, with a test |
| 26 Dec, 18:58 | `61a5a15` | Render plan and Python version; set up the Render service and database |
| 26 Dec, 19:56 | `fb915f1` | Firebase project, hosting settings and deployment |
| 26 Dec, evening | Git history | Changed the author name and email on seven earlier commits, at the owner's request |
| 26 Dec, evening | Documentation | Feature status, test logins, this log, and the data model in `ARCHITECTURE.md` |

The first commit, `0b4f65d`, has no AI line, so this log makes no claim about it.

**How it was checked:** the backend and frontend test suites, a production build, and opening each main page of the live site.
