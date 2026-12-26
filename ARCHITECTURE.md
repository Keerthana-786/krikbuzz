# BOUNDARYVERSE — Architecture

```
React 18 + Three.js (R3F / Drei / Framer Motion)  ──REST + WebSocket──►  FastAPI (1 worker)  ──SQLAlchemy──►  PostgreSQL
                                                                                  │
                                                                                  ├──HTTPS──►  Gemini REST API
                                                                                  └──HTTPS──►  YouTube Data API v3
```

## 3D Frontend Architecture (`frontend/src/components/3d/`)
- **Design System & Adaptive Quality (`GraphicsContext.jsx`, `SceneShell.jsx`)**:
  - Automatic WebGL capability check, `prefers-reduced-motion` detection, and 2D fallback (`Default2DFallback`) for unsupported devices.
  - Quality presets (`Low`, `Medium`, `High`, `Ultra`, `2D Fallback`) dynamically scale DPR, shadows, instanced spectators (`140`–`1600`), floodlights, and particle density.
- **3D Cricket Stadium (`StadiumScene.jsx`, `StadiumLighting.jsx`, `CameraController.jsx`)**:
  - Oval turf with mowed rings, 22-yard pitch, creases, 3D stumps/bails (scatter animation on wicket), boundary rope, LED ad boards, 3-tier stands, roof canopy, 4 floodlight towers (`StadiumLighting`), instanced animated spectators, and giant 3D stadium scoreboard.
  - 6 camera modes (`Aerial`, `Broadcast`, `Pitch`, `Bowler`, `Batsman`, `Boundary`) with smooth `lerp` transitions and `OrbitControls` (`CameraController`).
- **3D Players & Ball (`CricketPlayers.jsx`, `CricketBall3D.jsx`)**:
  - Procedural articulated 3D rigs (striker, non-striker, bowler, wicketkeeper, 2 umpires, 9 outfield/infield fielders = 11) and 3D seam cricket ball driven strictly by WebSocket ball events (`FOUR`, `SIX`, `WICKET`, `DOT`, `1/2/3`, `wide`).
  - *Limitation*: Uses procedural articulated geometry and keyframe/frame-loop animations rather than external motion-captured GLTF/GLB skeletal assets; 3D visuals never alter official backend scores.
- **3D Interactive Widgets (`Interactive3DWidgets.jsx`, `AmbientCricketBg.jsx`)**:
  - 3D floating prediction pods (`0-5`, `6-10`, `11+`), 3D Gold/Silver/Bronze championship podium, 3D holographic Gemini AI orb, rotatable 3D over-by-over analytics bars (`/analytics`), and ambient 3D stadium-night backdrop for Chat/Auth/Profile.

## Core Design Principles
1. **Event-Sourced Cricket State (`logic.py`)**: Every ball is stored persistently in `balls` with a monotonically increasing `seq` unique per match (`UNIQUE(match_id, seq)`). Total score, wickets, overs, run rate, strike rotation, extras, batting/bowling scorecards, fall of wickets, and match results are all computed purely from ball records.
2. **2-Innings Simulation Engine (`sim.py`)**:
   - One delivery every `SIM_INTERVAL_SECONDS` (default `2.5s`, <= 3s requirement).
   - Guarded by per-match `asyncio.Lock`, `SELECT ... FOR UPDATE` on PostgreSQL, `MAX(seq) + 1`, and unique constraint rollback on collision.
   - Automatically transitions from Innings 1 to Innings 2 with `target = inn1_runs + 1`, and completes on target chase, 10 wickets, or `overs_limit`.
   - Settles `predictions` for `(match_id, innings_number, over)` only when the over completes.
3. **Zero-Gap WebSocket Recovery (`/ws?matchId={id}&since={seq}`)**:
   - Client subscribes to the match queue **before** replaying missed rows from the DB so no ball emitted during handshake can be lost.
   - Reconnects automatically with exponential backoff and strict client-side `seq` deduplication.
   - Event types: `ball`, `score`, `chat`, `chat_error`, `ai_commentary`, `ball_ai_commentary`, `innings_transition`, `ping`, `pong`.
4. **Fan Chat Moderation & Rate Limiting**:
   - Supports both `POST /api/matches/{id}/chat` and WebSocket `{type: "chat", token, text}` through the exact same `_process_chat` pipeline.
   - Sliding-window rate limiter enforces max `5` messages per `10` seconds per user (`429`).
   - Fast regex profanity check + Gemini AI moderation rejects abusive content (`422`) before persistence.
5. **Grounded Gemini AI (`ai.py`)**:
   - **Ask the Match**: Builds structured JSON from PostgreSQL (`batting_scorecard`, `bowling_scorecard`, `fall_of_wickets`, `overs_summary`, `recent_deliveries`). Returns an honest unavailable message when Gemini is unconfigured or errors — never fabricates statistics.
   - **AI Commentary**: Generates persisted over summaries (`over_commentaries`) and key-delivery reactions (wickets, 4s, 6s) broadcast live over WebSockets.

## Database Schema
- `users`: auth credentials (`bcrypt`), `role` (`user` | `admin`)
- `teams` 1—n `players`
- `matches` references two `teams` (`team_a_id`, `team_b_id`), metadata, `status`, `overs_limit`, `result_text`
- `innings`: `UNIQUE(match_id, number)`, `batting_team_id`, `target`
- `balls`: `UNIQUE(match_id, seq)`, links to `match`, `innings`, `striker`, `bowler`, runs, extras, wicket, commentary, `ai_commentary`
- `over_commentaries`: `UNIQUE(match_id, innings_number, over)`, persisted AI over summaries
- `predictions`: `UNIQUE(user_id, match_id, innings_number, over)`, `CHECK(choice in ('0-5','6-10','11+'))`, nullable `points`
- `chat_messages`: persistent per-match chat history indexed by `match_id` and `user_id`

## Scaling Note
Run **1 uvicorn worker** for the built-in in-memory pub/sub and simulator loop. To scale horizontally across multiple workers/pods, swap `sim.publish` and `_rate_buckets` to Redis Pub/Sub + sorted sets and run the simulator as a dedicated worker process.
