import os
os.environ.update(DATABASE_URL="sqlite:///./test.db", JWT_SECRET="t" * 40, GEMINI_API_KEY="")
if os.path.exists("test.db"): os.remove("test.db")
from fastapi.testclient import TestClient
from app import logic, sim
from app.core import Session
from app.main import app

def test_points():
    assert [logic.points(c, 4) for c in logic.ORDER] == [10, 3, 0]

def test_flow():
    with TestClient(app) as c:
        r = c.post("/api/auth/signup", json={"username": "fan1", "email": "f@x.com", "password": "password1"})
        h = {"Authorization": f"Bearer {r.json()['token']}"}
        body = {"over": 1, "choice": "6-10"}
        assert c.post("/api/matches/1/predictions", json=body, headers=h).status_code == 201
        assert c.post("/api/matches/1/predictions", json=body, headers=h).status_code == 409
        assert c.post("/api/matches/1/simulate", headers=h).status_code == 403
        with Session() as db:
            while sim.bowl(db, 1)[0].over < 2: pass
        assert c.post("/api/matches/1/predictions", json=body, headers=h).status_code == 409
        assert c.get("/api/matches/1/leaderboard").json()[0]["points"] in (3, 10)
        with c.websocket_connect("/ws?matchId=1&since=2") as ws:
            assert ws.receive_json()["ball"]["seq"] == 3
