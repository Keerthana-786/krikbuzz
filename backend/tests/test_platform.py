"""Continuous demo, realtime recovery, rate limits and partnerships."""
import asyncio
import os
import time

from unittest.mock import AsyncMock, patch

import httpx
import pytest
from fastapi.testclient import TestClient

from app import ai, sim
from app.core import Session
from app.main import app
from app.models import DemoMatch, Match

FAST = dict(SIM_INTERVAL=0.01, DEMO_BREAK=0.05)


def _signup(c, name):
    r = c.post("/api/auth/signup", json={"username": name, "email": f"{name}@test.com", "password": "password123"})
    assert r.status_code == 201, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


def _until(check, timeout=8):
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        if (v := check()):
            return v
        time.sleep(0.02)
    raise AssertionError("condition not reached")


@pytest.fixture(autouse=True)
def _fresh_limits():
    sim.reset_rate_limits()


# ---------------------------------------------------------------- simulator

def test_demo_autostarts_without_admin_and_broadcasts_live():
    with patch.dict(os.environ, {"DEMO_AUTOSTART": "1"}), patch.object(sim, "SIM_INTERVAL", 0.05), TestClient(app) as c:
        with c.websocket_connect("/ws?matchId=demo&since=0") as ws:
            balls = []
            while len(balls) < 12:
                m = ws.receive_json()
                if m["type"] == "ball":
                    balls.append(m["ball"]["seq"])
                elif m["type"] == "score":
                    assert m["match"]["simulating"] is True
                    assert m["match"]["current_bowler"]["name"]
            assert balls == list(range(1, 13))  # ordered, no gaps, no duplicates


def test_demo_rolls_over_and_keeps_every_ball():
    with patch.multiple(sim, **FAST):
        with TestClient(app) as c:
            first = c.get("/api/matches/demo").json()["id"]
            with Session() as db:
                db.get(Match, first).overs_limit = 1
                db.commit()
            with c.websocket_connect(f"/ws?matchId={first}&since=0") as ws:
                c.portal.call(sim.start_demo)
                seen = []
                while True:
                    m = ws.receive_json()
                    seen.append(m["type"])
                    if m["type"] == "match_rollover":
                        break
            assert "innings_transition" in seen and "over_complete" in seen
            assert c.get("/api/matches/demo").json()["id"] == m["match_id"] != first
            old = c.get(f"/api/matches/{first}").json()
            assert old["status"] == "completed" and old["result_text"] and old["slug"] == str(first)
            seqs = [b["seq"] for b in c.get(f"/api/matches/{first}/balls").json()]
            assert seqs == list(range(1, len(seqs) + 1))
            _until(lambda: c.get("/api/matches/demo/balls").json())
            # A cursor from the finished match is ahead of the new one: replay from the start.
            with c.websocket_connect("/ws?matchId=demo&since=9999") as ws:
                assert ws.receive_json()["ball"]["seq"] == 1


def test_simulator_survives_a_lost_delivery():
    """A failed insert must be retried, not mistaken for the end of the match."""
    real, calls = sim.bowl, []

    def flaky(db, mid, **kw):
        calls.append(1)
        return None if len(calls) in (2, 3) else real(db, mid, **kw)

    async def go():
        with Session() as db:
            before = len(sim.get_balls(db, 3))
        task = asyncio.create_task(sim.run(3))
        await asyncio.sleep(0.6)
        assert not task.done()
        task.cancel()
        with Session() as db:
            return len(sim.get_balls(db, 3)) - before

    with patch.object(sim, "bowl", flaky), patch.multiple(sim, **FAST):
        assert asyncio.run(go()) > 3


def test_interval_never_exceeds_three_seconds():
    assert sim.SIM_INTERVAL <= 3


def test_demo_list_is_bounded():
    with TestClient(app) as c:
        with Session() as db:
            for _ in range(5):
                newest = sim.create_next_demo(db)
            demos = {d.match_id for d in db.query(DemoMatch)}
        ids = {m["id"] for m in c.get("/api/matches").json()}
        assert len(ids & demos) == sim.DEMO_LISTED and newest in ids


def test_ai_commentary_needs_viewers_and_budget():
    with patch.object(ai, "is_configured", return_value=True):
        assert sim._want_ai_commentary(424242) is False
        with patch.dict(sim.subscribers, {424242: {object()}}):
            granted = [sim._want_ai_commentary(424242) for _ in range(sim.AI_COMMENTARY_PER_MINUTE + 3)]
    assert granted.count(True) == sim.AI_COMMENTARY_PER_MINUTE


# ---------------------------------------------------------------- statistics

def test_partnerships_and_cumulative_agree_with_official_score():
    with TestClient(app) as c:
        for inn in c.get("/api/matches/4").json()["innings"]:
            assert sum(p["runs"] for p in inn["partnerships"]) == inn["score"]["runs"]
            assert sum(not p["unbroken"] for p in inn["partnerships"]) == inn["score"]["wickets"]
            assert inn["overs_breakdown"][-1]["cumulative_runs"] == inn["score"]["runs"]
            assert inn["overs_breakdown"][-1]["run_rate"] == inn["score"]["run_rate"]
            for p, f in zip(inn["partnerships"], inn["fall_of_wickets"]):
                assert f["batter"] in p["batters"]  # the batter who was out was in that stand


def test_all_out_lists_one_batter():
    with Session() as db:
        m = db.get(Match, 2)
        for _ in range(10):
            sim.bowl(db, 2, forced_outcome={"wicket": True})
        db.refresh(m)
        inns = sim.get_innings_list(db, 2)[:1]
        pair, _ = sim._at_the_crease(db, m, inns, sim.get_balls(db, 2))
        assert len({p["player_id"] for p in pair}) == len(pair)


def test_prediction_for_an_over_never_bowled():
    with TestClient(app) as c:
        h = _signup(c, "voider")
        mid = c.get("/api/matches/demo").json()["id"]
        assert c.post("/api/matches/demo/predictions", json={"over": 20, "choice": "0-5"}, headers=h).status_code == 201
        with Session() as db:
            for _ in range(10):
                sim.bowl(db, mid, forced_outcome={"wicket": True})
        p = c.get("/api/matches/demo/predictions", headers=h).json()[0]
        assert (p["status"], p["points"]) == ("not_bowled", None)


# ---------------------------------------------------------------- security and validation

def test_ask_rate_limit_and_scoreboard_fallback():
    with TestClient(app) as c:
        h = _signup(c, "asker")
        a = c.post("/api/matches/4/ask", json={"question": "who won?"}, headers=h).json()
        result = c.get("/api/matches/4").json()["result_text"]
        assert a["grounded"] is False and result in a["answer"]
        for _ in range(sim.ASK_LIMIT_MAX - 1):
            assert c.post("/api/matches/4/ask", json={"question": "x"}, headers=h).status_code == 200
        r = c.post("/api/matches/4/ask", json={"question": "x"}, headers=h)
        assert r.status_code == 429 and int(r.headers["retry-after"]) > 0
        assert c.post("/api/matches/4/ask", json={"question": "x"}).status_code == 401


def test_failed_logins_are_throttled():
    with TestClient(app) as c:
        _signup(c, "victim")
        bad = {"email": "victim@test.com", "password": "wrong-password"}
        codes = [c.post("/api/auth/login", json=bad).status_code for _ in range(11)]
        assert codes == [401] * 10 + [429]


def test_chat_strips_invisible_characters_and_reports_moderation():
    with TestClient(app) as c:
        h = _signup(c, "chatter")
        r = c.post("/api/matches/demo/chat", json={"text": "  go\u202e  \u200bteam\x00 <b>! "}, headers=h)
        assert r.status_code == 201
        assert r.json()["text"] == "go team <b>!" and r.json()["moderated_by"] == "filter"
        assert c.post("/api/matches/demo/chat", json={"text": "\u200b\u202e"}, headers=h).status_code == 422
        with patch.object(ai, "gemini", new=AsyncMock(return_value="ALLOW")):
            ok = c.post("/api/matches/demo/chat", json={"text": "Dickie Bird was a great umpire"}, headers=h)
        assert ok.json()["moderated_by"] == "ai"


def test_bad_input_is_rejected():
    with TestClient(app) as c:
        assert c.get("/api/matches/demo/balls?since=-1").status_code == 422
        for bad in ("0", "-1", "²", "99999999999999999999", "x"):
            assert c.get(f"/api/matches/{bad}").status_code == 404


def test_overall_leaderboard():
    with TestClient(app) as c:
        h = _signup(c, "allstar")
        assert c.post("/api/matches/3/predictions", json={"over": 1, "choice": "0-5", "innings": 2}, headers=h).status_code == 201
        row = next(r for r in c.get("/api/leaderboard").json() if r["username"] == "allstar")
        assert row["points"] == 0 and row["accuracy"] is None and "email" not in row


# ---------------------------------------------------------------- AI provider

def test_gemini_retries_then_gives_up():
    hits = []

    def handler(req):
        hits.append(req)
        return httpx.Response(503 if len(hits) < 3 else 200, json={"candidates": [{"content": {"parts": [{"text": " ok "}]}}]})

    real = httpx.AsyncClient
    env = {"GEMINI_API_KEY": "k", "GEMINI_MODEL": "m"}
    with patch.dict(os.environ, env), patch.object(ai.asyncio, "sleep", AsyncMock()), patch.object(
        ai.httpx, "AsyncClient", lambda **kw: real(transport=httpx.MockTransport(handler), **kw)
    ):
        assert asyncio.run(ai.gemini("hi")) == "ok" and len(hits) == 3
        hits.clear()
        assert asyncio.run(ai.gemini("hi", retries=0)) is None and len(hits) == 1
        assert hits[0].url.query == b""  # the key travels in a header, never the URL


def test_key_ball_prompt_gives_the_batters_real_total():
    """A batter out on 6 must not be described as out for a duck."""
    with Session() as db:
        mid = sim.create_next_demo(db)
        sim.bowl(db, mid, {"bat_runs": 6})
        ball, *_ = sim.bowl(db, mid, {"wicket": True})
        seq = ball.seq
    with patch.object(sim, "_want_ai_commentary", return_value=True), patch.object(ai, "gemini", AsyncMock(return_value=None)) as g:
        asyncio.run(sim.commentate_key_ball(mid, seq))
    prompt = g.call_args.args[0]
    assert '"runs_off_this_ball": 0' in prompt and '"batter_total_runs_in_innings": 6' in prompt
    assert '"balls_batter_has_faced_in_innings": 2' in prompt
