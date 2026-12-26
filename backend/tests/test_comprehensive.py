import os
import sys
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

os.environ.update(
    DATABASE_URL="sqlite:///./test_suite.db",
    JWT_SECRET="s" * 48,
    ADMIN_EMAIL="admin@krikbuzz.test",
    ADMIN_PASSWORD="AdminPassword123!",
    GEMINI_API_KEY="",
    GEMINI_MODEL="",
    SIM_INTERVAL_SECONDS="0.05",
)
if os.path.exists("test_suite.db"):
    os.remove("test_suite.db")

from fastapi.testclient import TestClient
import pytest
from app import ai, logic, sim
from app.core import Session, engine
from app.main import app, seed
from app.models import Base


@pytest.fixture(scope="module", autouse=True)
def _clean_db_for_suite():
    """Ensure a fresh seeded database even when pytest runs multiple test files in one process."""
    Base.metadata.drop_all(engine)
    seed()
    sim.reset_rate_limits()
    yield


def _make_ball(bat_runs=0, extra_runs=0, extra_type=None, wicket=False, over=1, striker_id=1, bowler_id=7):
    return SimpleNamespace(
        bat_runs=bat_runs,
        extra_runs=extra_runs,
        extra_type=extra_type,
        wicket=wicket,
        over=over,
        striker_id=striker_id,
        bowler_id=bowler_id,
    )


def _signup(client, username, email, password="password123"):
    r = client.post("/api/auth/signup", json={"username": username, "email": email, "password": password})
    assert r.status_code == 201, r.text
    return r.json()


def _headers(tok):
    return {"Authorization": f"Bearer {tok}"}


def test_score_calculation_rules():
    # Mix of legal runs, wide, no-ball, wicket, and end-of-over strike rotation
    balls = [
        _make_ball(bat_runs=1),  # legal 1 -> swap (1,0)
        _make_ball(bat_runs=0, extra_runs=1, extra_type="wide"),  # wide +1 -> illegal, no swap (1,0)
        _make_ball(bat_runs=4),  # legal 2 -> 4 runs (1,0)
        _make_ball(bat_runs=2, extra_runs=1, extra_type="noball"),  # nb +3 -> illegal, even no swap (1,0)
        _make_ball(bat_runs=0, wicket=True),  # legal 3 -> wicket, striker becomes 2 (2,0)
        _make_ball(bat_runs=6),  # legal 4 -> 6 runs
        _make_ball(bat_runs=0),  # legal 5 -> dot
        _make_ball(bat_runs=0),  # legal 6 -> end of over swap (0,2)
    ]
    st = logic.state(balls, overs_limit=20)
    assert st["runs"] == 1 + 1 + 4 + 3 + 0 + 6
    assert st["extras"] == 2
    assert st["wickets"] == 1
    assert st["legal_balls"] == 6
    assert st["overs"] == "1.0"
    assert st["run_rate"] == 15.0
    assert st["fours"] == 1
    assert st["sixes"] == 1
    assert st["striker"] == 0
    assert st["non_striker"] == 2
    assert st["complete"] is False


def test_tenth_wicket_and_target_chase():
    ten_wkts = [_make_ball(wicket=True) for _ in range(10)]
    st = logic.state(ten_wkts)
    assert st["wickets"] == 10
    assert st["complete"] is True
    assert st["striker"] <= 10  # clamped safely

    chase = [_make_ball(bat_runs=6), _make_ball(bat_runs=6)]
    st_chase = logic.state(chase, overs_limit=20, target=10)
    assert st_chase["complete"] is True
    assert st_chase["target_reached"] is True
    assert st_chase["required_runs"] == 0


def test_prediction_scoring_matrix():
    assert [logic.points(c, 3) for c in logic.ORDER] == [10, 3, 0]
    assert [logic.points(c, 5) for c in logic.ORDER] == [10, 3, 0]
    assert [logic.points(c, 6) for c in logic.ORDER] == [3, 10, 3]
    assert [logic.points(c, 10) for c in logic.ORDER] == [3, 10, 3]
    assert [logic.points(c, 11) for c in logic.ORDER] == [0, 3, 10]
    assert [logic.points(c, 22) for c in logic.ORDER] == [0, 3, 10]


def test_match_result_strings():
    assert logic.match_result("Team A", "Team B", {"runs": 150}, {"runs": 151, "wickets": 6}) == "Team B won by 4 wickets"
    assert logic.match_result("Team A", "Team B", {"runs": 160}, {"runs": 148, "wickets": 8}) == "Team A won by 12 runs"
    assert logic.match_result("Team A", "Team B", {"runs": 140}, {"runs": 140, "wickets": 7}) == "Match tied"


def test_full_api_flow_and_contracts():
    sim.reset_rate_limits()
    with TestClient(app) as c:
        # 1. Health & seeded matches
        hr = c.get("/api/health")
        assert hr.status_code == 200
        assert hr.json()["status"] == "ok"

        matches = c.get("/api/matches").json()
        assert len(matches) == 4
        # Match 4 is pre-seeded as a completed recent result with real balls
        m4 = next(m for m in matches if m["id"] == 4)
        assert m4["status"] == "completed"
        assert m4["result_text"] is not None
        assert len(c.get("/api/matches/4/balls").json()) > 0

        # 2. Auth lifecycle & RBAC
        assert c.get("/api/auth/me").status_code == 401
        assert c.get("/api/auth/me", headers=_headers("bad.jwt.token")).status_code == 401

        u1 = _signup(c, "alice", "alice@test.com")
        u2 = _signup(c, "bob", "bob@test.com")
        assert c.post("/api/auth/signup", json={"username": "alice", "email": "alice2@test.com", "password": "password123"}).status_code == 409
        assert c.post("/api/auth/login", json={"email": "alice@test.com", "password": "wrongpassword"}).status_code == 401

        login_admin = c.post("/api/auth/login", json={"email": "admin@krikbuzz.test", "password": "AdminPassword123!"})
        assert login_admin.status_code == 200
        admin_tok = login_admin.json()["token"]

        me = c.get("/api/auth/me", headers=_headers(u1["token"]))
        assert me.status_code == 200
        assert me.json()["username"] == "alice"

        # Non-admin forbidden on simulate
        assert c.post("/api/matches/1/simulate", headers=_headers(u1["token"])).status_code == 403
        # Completed match returns 409 on simulate
        assert c.post("/api/matches/4/simulate", headers=_headers(admin_tok)).status_code == 409

        # 3. Predictions locking & settlement on Match 1
        h1, h2 = _headers(u1["token"]), _headers(u2["token"])
        assert c.post("/api/matches/1/predictions", json={"over": 1, "choice": "0-5"}, headers=h1).status_code == 201
        assert c.post("/api/matches/1/predictions", json={"over": 1, "choice": "6-10"}, headers=h2).status_code == 201
        # Duplicate prediction rejected
        assert c.post("/api/matches/1/predictions", json={"over": 1, "choice": "11+"}, headers=h1).status_code == 409

        # Before over 1 ends, points are pending (0 on leaderboard)
        with Session() as db:
            sim.bowl(db, 1, forced_outcome={"bat_runs": 1})  # seq 1, over 1 started
        assert c.post("/api/matches/1/predictions", json={"over": 1, "choice": "0-5"}, headers=_headers(admin_tok)).status_code == 409
        my_p = c.get("/api/matches/1/predictions", headers=h1).json()
        assert my_p[0]["status"] == "pending"
        assert my_p[0]["points"] is None

        # Finish over 1 deterministically with total 4 runs -> '0-5' wins (10 pts), '6-10' closest (3 pts)
        with Session() as db:
            for _ in range(4):
                sim.bowl(db, 1, forced_outcome={"bat_runs": 0})
            sim.bowl(db, 1, forced_outcome={"bat_runs": 3})  # legal 6 -> over 1 done, total=4

        lb = c.get("/api/matches/1/leaderboard").json()
        assert lb[0] == {"rank": 1, "username": "alice", "points": 10, "correct": 1}
        assert lb[1] == {"rank": 2, "username": "bob", "points": 3, "correct": 0}

        # Check balls?since= filtering
        missed = c.get("/api/matches/1/balls?since=3").json()
        assert [b["seq"] for b in missed] == [4, 5, 6]

        # 4. WebSocket reconnection recovery & live broadcast
        with c.websocket_connect("/ws?matchId=1&since=4") as ws:
            msg1 = ws.receive_json()
            msg2 = ws.receive_json()
            score_msg = ws.receive_json()
            assert msg1["type"] == "ball" and msg1["ball"]["seq"] == 5
            assert msg2["type"] == "ball" and msg2["ball"]["seq"] == 6
            assert score_msg["type"] == "score"
            assert score_msg["score"]["runs"] == 4

        # 5. Chat moderation, persistence, and rate limiting
        # Abusive message blocked
        bad = c.post("/api/matches/1/chat", json={"text": "you are an idiot"}, headers=h1)
        assert bad.status_code == 422
        assert "moderation" in bad.json()["detail"].lower()

        # Max 5 messages per 10s per user
        sim.reset_rate_limits()
        for i in range(5):
            ok = c.post("/api/matches/1/chat", json={"text": f"Great shot #{i}!"}, headers=h1)
            assert ok.status_code == 201, ok.text
        sixth = c.post("/api/matches/1/chat", json={"text": "Too fast!"}, headers=h1)
        assert sixth.status_code == 429

        hist = c.get("/api/matches/1/chat").json()
        assert len(hist) == 5
        assert hist[-1]["username"] == "alice"

        # 6. Ask the Match guardrails without Gemini key
        ask_res = c.post("/api/matches/1/ask", json={"question": "Who scored the most runs?"}, headers=h1)
        assert ask_res.status_code == 200
        assert ask_res.json()["grounded"] is False
        assert "unavailable" in ask_res.json()["answer"].lower()


def test_gemini_mocked_ask_and_moderation():
    sim.reset_rate_limits()
    with TestClient(app) as c:
        u = _signup(c, "charlie", "charlie@test.com")
        h = _headers(u["token"])

        # Mock Gemini configured
        with patch.dict(os.environ, {"GEMINI_API_KEY": "fake-key", "GEMINI_MODEL": "gemini-test"}):
            with patch.object(ai, "gemini", new=AsyncMock(return_value="BLOCK")):
                r = c.post("/api/matches/1/chat", json={"text": "subtle toxic phrase"}, headers=h)
                assert r.status_code == 422

            captured = {}

            async def fake_gemini(prompt):
                captured["prompt"] = prompt
                return "Based on the match data, 4 runs were scored in over 1."

            with patch.object(ai, "gemini", new=AsyncMock(side_effect=fake_gemini)):
                ar = c.post("/api/matches/4/ask", json={"question": "Summarize the match result"}, headers=h)
                assert ar.status_code == 200
                assert ar.json()["grounded"] is True
                assert "batting_scorecard" in captured["prompt"]
                assert "bowling_scorecard" in captured["prompt"]

            # Gemini failure handled gracefully
            with patch.object(ai, "gemini", new=AsyncMock(return_value=None)):
                fail = c.post("/api/matches/4/ask", json={"question": "Any stats?"}, headers=h)
                assert fail.status_code == 200
                assert fail.json()["grounded"] is False
                assert "unavailable" in fail.json()["answer"].lower()


def test_two_innings_simulation_completion():
    """Verify full 2-innings transition and completion on a fresh 5-over match (Match 4 already completed, test Match 2)."""
    with Session() as db:
        m2 = db.get(__import__("app.models", fromlist=["Match"]).Match, 2)
        m2.overs_limit = 1
        db.commit()

        transitions = []
        for _ in range(30):
            res = sim.bowl(db, 2, forced_outcome={"bat_runs": 1})
            if not res:
                break
            _, _, _, tr = res
            if tr:
                transitions.append(tr)
            if tr and tr.get("completed"):
                break

        assert any(tr.get("to_innings") == 2 for tr in transitions)
        assert any(tr.get("completed") for tr in transitions)
        balls = sim.get_balls(db, 2)
        seqs = [b.seq for b in balls]
        assert seqs == list(range(1, len(seqs) + 1))  # strictly sequential, zero duplicates


def test_demo_match_id_and_youtube_videos():
    with TestClient(app) as c:
        # 'demo' resolves to Match 1 across REST and WebSocket
        m_demo = c.get("/api/matches/demo")
        assert m_demo.status_code == 200
        assert m_demo.json()["id"] == 1
        assert m_demo.json()["slug"] == "demo"
        assert c.get("/api/matches/demo/balls?since=0").status_code == 200
        assert c.get("/api/matches/demo/leaderboard").status_code == 200
        assert c.get("/api/matches/not-a-match").status_code == 404
        with c.websocket_connect("/ws?matchId=demo&since=0") as ws:
            # Verify handshake succeeds and ping/pong works
            ws.send_json({"type": "ping"})
            assert ws.receive_json()["type"] in ("pong", "ball")

        # Unconfigured YouTube returns honest unconfigured state + official channels (no invented IDs)
        with patch.dict(os.environ, {"YOUTUBE_API_KEY": "", "YOUTUBE_VIDEO_URLS": ""}):
            v = c.get("/api/videos?category=highlights").json()
            assert v["configured"] is False
            assert v["videos"] == []
            assert len(v["official_channels"]) >= 2

        # Manual YOUTUBE_VIDEO_URLS parses valid YouTube URLs/IDs
        with patch.dict(os.environ, {"YOUTUBE_API_KEY": "", "YOUTUBE_VIDEO_URLS": "https://www.youtube.com/watch?v=dQw4w9WgXcQ"}):
            vm = c.get("/api/videos").json()
            assert vm["configured"] is True
            assert vm["mode"] == "manual"
            assert vm["videos"][0]["id"] == "dQw4w9WgXcQ"
            assert "youtube-nocookie.com/embed/dQw4w9WgXcQ" in vm["videos"][0]["embed_url"]
