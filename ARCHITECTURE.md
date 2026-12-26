# BOUNDARYVERSE architecture

```
Browser                                             FastAPI, one worker
 pages (HTML panels) ──┐                             ├─ REST: auth, matches, predictions, chat, ask, push
 MatchContext ─────────┼── REST snapshot ──────────► ├─ /ws: replay from DB, then live events
 one WebSocket ────────┘◄─ ball, score, chat, AI ─── ├─ simulator: one ball every 2.5 s
 worldStore ► one persistent 3D canvas               └─► PostgreSQL, Gemini, browser push services
```

## Rules the design protects

1. **The backend owns the score.** `balls` is the record. Scores, scorecards, strike, partnerships and results are all derived from it in `logic.py`. The frontend displays those numbers and never adds anything up.
2. **No delivery is lost or shown twice.** `seq` is unique per match and rises by one. The socket subscribes before it replays, and the client reconnects with the last `seq` it handled.
3. **AI only writes text.** No code path takes a value from Gemini into match state.

## 3D frontend

**One canvas for the whole app.** `App.jsx` mounts `World` once behind the router. Each page is a camera position in the same stadium with HTML panels in front, so moving between pages is a camera move, not a reload. Three.js is a separate lazy chunk; pages work before it arrives and without it.

| File | Role |
| --- | --- |
| `context/GraphicsContext.jsx` | Quality tiers, WebGL detection, reduced motion |
| `context/MatchContext.jsx` | The one REST snapshot and socket shared by every page and the scene |
| `world/worldStore.js` | Small external store: pages write what to show, the scene reads it. Page updates never re-render the canvas |
| `world/matchPlay.js` | Turns a recorded delivery into choreography and owns the playback clock. No Three.js, so it runs under Node tests |
| `world/cameras.js` | Six match cameras, a station per page, the landing fly-through |
| `world/rig.js` | Procedural cricketer: joint values solved into matrices, two-bone IK for hands on the bat |
| `components/3d/SceneShell.jsx` | Canvas, adaptive resolution, error boundary, context-loss recovery |
| `components/3d/StadiumScene.jsx` | Turf, pitch, creases, wickets, rope, LED boards, three-tier stands, crowd, big screens |
| `components/3d/StadiumLighting.jsx` | Sky, floodlight towers, shadows |
| `components/3d/CricketPlayers.jsx` | Batters, bowler, keeper, nine fielders, two umpires and what each does during a ball |
| `components/3d/CricketBall3D.jsx` | Match ball with trail, and the stitched leather ball |
| `components/3d/CameraController.jsx` | Transitions, following the ball, manual orbit limits, framing beside panels |
| `components/3d/Interactive3DWidgets.jsx` | Prediction plinths, podium, over bars, AI orb, fan placards, players' gate |
| `components/Ground2D.jsx` | SVG overhead view using the same choreography |

The ground is modelled in metres. All geometry and textures are generated in code; there are no third-party 3D assets, and no physics engine, because the outcome is already decided when the ball is drawn.

**What is a visual choice.** The backend records runs, extras and wickets, not where the ball went or how a batter was out. Shot direction and bowled-or-caught are derived from the delivery's `seq`, so every viewer sees the same thing. They are not match data and appear in no text or statistic.

**Performance.** Crowd, players, stitches and lamps are `InstancedMesh`. Per-frame code allocates almost nothing. Only the current page's exhibit is mounted. Auto quality first lowers resolution, then drops a tier. Measured at 1440x860 on a 2x display with Intel UHD 630 integrated graphics: 60 fps on Auto, 53 on High.

**Fallbacks.** No WebGL, a lost context or a scene error all lead to the 2D ground. With reduced motion, cameras cut instead of gliding and idle movement stops. Every 3D control has an HTML equivalent and every chart has a table.

## Backend

- **`sim.py`** bowls to a deadline of `SIM_INTERVAL_SECONDS`, under a per-match lock with `SELECT ... FOR UPDATE`. A failed step is retried. Overs settle predictions when complete. The demo runs match after match; `demo_matches` maps the slug `demo` to the current one, and only the last three cycles are listed.
- **`main.py`** holds the routes. Predictions take the same lock as the simulator, so an over cannot start between the check and the insert. An over that is never bowled is reported as `not_bowled`.
- **`ai.py`** wraps Gemini with a timeout, backoff on 429 and 5xx, and a non-AI path for every caller. Prompts carry compact JSON of recorded data and forbid details that are not recorded.
- **`push.py`** sends wicket alerts, described below.

Socket events: `ball`, `score`, `over_complete`, `innings_transition`, `match_rollover`, `ai_commentary`, `ball_ai_commentary`, `chat`, `chat_error`, `ping`, `pong`.

## Data model

```mermaid
erDiagram
    teams ||--o{ players : has
    teams ||--o{ matches : "plays as A or B"
    matches ||--o| demo_matches : "is a demo cycle"
    matches ||--o{ innings : has
    teams ||--o{ innings : bats
    matches ||--o{ balls : records
    innings ||--o{ balls : contains
    players ||--o{ balls : "faces or bowls"
    matches ||--o{ over_commentaries : has
    matches ||--o{ wicket_events : raises
    users ||--o{ predictions : makes
    matches ||--o{ predictions : receives
    users ||--o{ chat_messages : writes
    matches ||--o{ chat_messages : has
    users |o--o{ push_subscriptions : "may own"
```

| Table | Main fields | Rules |
| --- | --- | --- |
| `users` | `username`, `email`, `password_hash`, `role` | Username and email are unique |
| `teams` | `name`, `short_name` | Name is unique |
| `players` | `team_id`, `name`, `role` | |
| `matches` | `team_a_id`, `team_b_id`, `status`, `title`, `venue`, `format`, `overs_limit`, `result_text`, `scheduled_at` | |
| `demo_matches` | `cycle`, `match_id` | One row per demo cycle; `demo` means the newest |
| `innings` | `match_id`, `number`, `batting_team_id`, `target` | Unique `match_id, number` |
| `balls` | `match_id`, `innings_id`, `seq`, `over`, `striker_id`, `bowler_id`, `bat_runs`, `extra_runs`, `extra_type`, `wicket`, `commentary`, `ai_commentary` | Unique `match_id, seq`. The record every score comes from |
| `over_commentaries` | `match_id`, `innings_number`, `over`, `text`, `source` | One per over |
| `predictions` | `user_id`, `match_id`, `innings_number`, `over`, `choice`, `points` | One per user per over. `choice` is `0-5`, `6-10` or `11+`; empty `points` means pending |
| `chat_messages` | `user_id`, `match_id`, `text` | Up to 300 characters |
| `push_subscriptions` | `user_id` (optional), `endpoint`, `p256dh`, `auth`, `last_event_id` | Endpoint is unique |
| `wicket_events` | `match_id`, `seq`, `payload`, `status`, `sent` | Unique `match_id, seq`. Status is `pending`, `sent` or `skipped` |

There is no score column. Totals are worked out from `balls`, so they cannot disagree with it.

## Wicket alerts

```
bowl() ─ one transaction ─► balls + wicket_events ─► dispatcher ─ claims, encrypts, signs ─► push service ─► sw.js
```

- **An alert exists exactly when the wicket does.** `bowl()` writes the event in the same transaction as the ball, for the demo match only.
- **One alert per wicket per browser**, enforced four times: the event is unique per match and ball; each subscription is claimed with an atomic `UPDATE` before anything is sent, so a restart or second worker finds nothing left to claim; retries carry the same push `Topic`; and the notification `tag` replaces rather than repeats. The trade-off is that a crash in the instant between claiming and sending loses that alert instead of repeating it.
- **No old news.** Events older than two minutes are skipped after a restart, and new subscriptions start after the latest wicket.
- Addresses the push service reports as gone (404 or 410) are deleted. Timeouts, 429 and 5xx are retried twice.
- Subscription addresses come from the browser, so the server only accepts HTTPS addresses of the Google, Mozilla, Microsoft and Apple push services. Otherwise it could be told to call internal hosts.

## Offline

Two stores with separate jobs:

| Store | Holds | Written by |
| --- | --- | --- |
| Cache Storage, one cache per build | App shell: HTML, scripts, styles, fonts, icons (about 650 kB) | `sw/sw.js`, file list added by `vite.config.js` |
| `localStorage`, `boundaryverse_saved_*` | Last three matches: score, innings, player figures, balls, and the sync time | `lib/offlineStore.js`, called by `MatchContext` |

- **The service worker never handles `/api` or `/ws`.** Match data is saved by the page with its time, so stale data cannot arrive looking like a fresh response, and no private response is ever cached. Saved records contain public match data only.
- **One flag, `offline`,** in `MatchContext` is true when the device has no connection, the server does not answer, or the socket has been reconnecting for six seconds. It drives the notice, replaces every "Live" label, changes the stadium screens and disables actions. `apiFetch` also refuses to send anything but reads while offline.
- **The saved score always matches its scorecard.** Saves happen every five seconds from a whole match response, and balls newer than it are left out.
- Pages are requested from the network first, with a four second limit. Hashed assets are served from the cache. A new version takes over once all tabs of the old one are closed, so an open page never loses its files.
- The 3D engine is not in the initial download. Devices that use 3D save it on their first visit and keep the stadium offline; on others the 2D ground is shown.

## Voice

`hooks/useSpeech.js` wraps the browser's Web Speech API. Recognition only fills in the question box; sending is a separate, deliberate step through the same `ask()` and `/api/matches/{id}/ask` as typing, so grounding, rate limits and fallback are identical. Read-aloud speaks the answer sentence by sentence and turns "148/3" into "148 for 3".

## Security

- bcrypt passwords, HS256 JWTs, and roles read from the database on each request, not from the token.
- Failed logins are throttled and take the same time whether or not the email exists.
- Chat, questions and AI commentary are rate-limited. User text is validated, stripped of control characters and always rendered as text.
- API keys stay on the server. CORS allows only listed origins.
- The JWT is kept in `localStorage`, as before. That is readable by any script on the page, so HTML from users or AI is never rendered.

## Trade-offs

| Decision | Gain | Cost |
| --- | --- | --- |
| Work out every score from `balls` | Scores and scorecards always agree | More work on each read than a stored total |
| One worker, state in memory | Simple and free to run; events stay in order | Cannot scale out without the changes below |
| Simulated matches, not a live data feed | Always something live; no licence or paid API | Not real cricket results |
| AI writes text only, with a fallback | A Gemini failure never affects a match | AI cannot power features that change the game |
| Shot direction derived from `seq` | Every viewer sees the same animation | Direction and type of dismissal are not real data |
| Claim an alert before sending it | No duplicate alerts | A crash at that instant loses the alert |
| JWT in `localStorage` | Simple across two domains | Readable by any script on the page, so HTML from users is never rendered |
| Nothing is queued while offline | No predictions sent after an over has locked | Offline is read-only |
| Free hosting plans | No cost | The API sleeps when idle, and the demo pauses with it |

## Why one worker, and what Redis would change

Broadcasts, rate limits and the simulator live in process memory. A second worker would have its own copy: fans connected to it would miss events and limits would double. The Dockerfile and `render.yaml` therefore pin one worker.

Redis was evaluated and left out: it adds a paid service and a failure mode, and one async worker is enough at this size. To scale out:

1. `sim.publish` publishes to a Redis channel per match; each worker relays it to its own sockets. Nothing else changes for clients: Pub/Sub may drop messages, but the socket already refills any `seq` gap from the database.
2. Rate buckets become Redis sorted sets.
3. The simulator runs in one place, as its own process or behind a Redis lease.
