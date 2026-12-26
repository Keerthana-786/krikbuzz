"""Wicket alerts: one event per wicket, one alert per browser, nothing for ordinary balls."""
import asyncio
import base64
import json
import os
from datetime import timedelta
from unittest.mock import patch

import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives import serialization
from fastapi.testclient import TestClient
from sqlalchemy import select, update

from app import push, sim
from app.core import Session
from app.main import app
from app.models import PushSubscription, WicketEvent, now

PUB, PRIV = push.generate_keys()
VAPID = {"VAPID_PUBLIC_KEY": PUB, "VAPID_PRIVATE_KEY": PRIV, "VAPID_SUBJECT": "mailto:ops@example.test"}


def _browser(name):
    """A subscription as a real browser would create it, plus the key that decrypts its messages."""
    key = ec.generate_private_key(ec.SECP256R1())
    point = key.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
    auth = os.urandom(16)
    b64 = lambda b: base64.urlsafe_b64encode(b).rstrip(b"=").decode()  # noqa: E731
    return {"endpoint": f"https://fcm.googleapis.com/fcm/send/{name}", "keys": {"p256dh": b64(point), "auth": b64(auth)}}, key, auth


class Service:
    """Stands in for the push service at the HTTP layer, so encryption and signing really run."""

    def __init__(self, *codes):
        self.codes, self.calls = list(codes), []

    def post(self, url, data=None, headers=None, **_):
        self.calls.append((url.rsplit("/", 1)[-1], data, {k.lower(): v for k, v in headers.items()}))
        code = self.codes.pop(0) if self.codes else 201
        return type("R", (), {"status_code": code, "reason": "", "text": "", "headers": {}})()


@pytest.fixture(autouse=True)
def _clean(monkeypatch):
    for k, v in VAPID.items():
        monkeypatch.setenv(k, v)
    monkeypatch.setattr(push, "RETRY_DELAYS", (0, 0))
    sim.reset_rate_limits()
    with Session() as db:
        db.query(PushSubscription).delete()
        db.query(WicketEvent).delete()
        db.commit()


def _bowl(**outcome):
    with Session() as db:
        return sim.bowl(db, sim.demo_match_id(db), outcome)


def _drain(service):
    with patch("pywebpush.requests.post", service.post):
        asyncio.run(push.drain())


def test_wicket_alert_is_encrypted_signed_and_complete():
    import http_ece

    sub, key, auth = _browser("one")
    with TestClient(app) as c:
        assert c.get("/api/push/config").json() == {"enabled": True, "public_key": PUB}
        assert c.post("/api/push/subscribe", json=sub).status_code == 201
    svc = Service()
    _bowl(bat_runs=6)
    _bowl(bat_runs=0)
    _drain(svc)
    assert svc.calls == []  # ordinary deliveries, even sixes, stay silent
    ball, after, *_ = _bowl(wicket=True)
    _drain(svc)
    _drain(svc)
    assert len(svc.calls) == 1
    _, body, headers = svc.calls[0]
    assert headers["authorization"].startswith("vapid ") and PRIV not in str(headers)
    p = json.loads(http_ece.decrypt(body, private_key=key, auth_secret=auth, version="aes128gcm"))
    assert p["score"] == f"{after['runs']}/{after['wickets']}" == "6/1"
    assert p["over"] == "0.3" and p["seq"] == ball.seq
    assert p["url"] == f"/match/{ball.match_id}" and p["match_id"] == ball.match_id
    assert " v " in p["match"] and p["batting_team"] in p["match"] and p["player"] in ball.commentary


def test_no_duplicates_across_retries_restarts_and_workers():
    with TestClient(app) as c:
        for n in ("a", "b"):
            assert c.post("/api/push/subscribe", json=_browser(n)[0]).status_code == 201
    _bowl(wicket=True)
    with Session() as db:
        event_id = db.scalar(select(WicketEvent.id))
    assert len(push._claim(event_id)) == 2
    assert push._claim(event_id) == []  # a second worker gets nothing to send
    svc = Service()
    _drain(svc)  # restart after a crash between claiming and finishing
    assert svc.calls == []
    _bowl(wicket=True)
    svc = Service(503)
    _drain(svc)
    names = sorted(n for n, *_ in svc.calls)
    assert len(names) == 3 and set(names) == {"a", "b"}  # one retry after the 503
    assert len({h["topic"] for *_, h in svc.calls}) == 1
    with Session() as db:
        assert [e.sent for e in db.scalars(select(WicketEvent).order_by(WicketEvent.id))] == [0, 2]


def test_expired_subscription_is_removed_and_old_news_is_skipped():
    with TestClient(app) as c:
        c.post("/api/push/subscribe", json=_browser("gone")[0])
    _bowl(wicket=True)
    _drain(Service(410))
    with Session() as db:
        assert db.scalar(select(PushSubscription)) is None
    with TestClient(app) as c:
        c.post("/api/push/subscribe", json=_browser("late")[0])
    _drain(svc := Service())
    assert svc.calls == []  # nobody is told about wickets from before they subscribed
    _bowl(wicket=True)
    with Session() as db:
        db.execute(update(WicketEvent).where(WicketEvent.status == "pending").values(created_at=now() - timedelta(minutes=5)))
        db.commit()
    _drain(svc)
    assert svc.calls == []


def test_only_the_demo_match_alerts():
    with Session() as db:
        other = 2 if sim.demo_match_id(db) != 2 else 3
        assert sim.bowl(db, other, {"wicket": True})
        assert db.scalar(select(WicketEvent)) is None


def test_subscription_rules():
    good, *_ = _browser("rules")
    with TestClient(app) as c:
        for url in ("http://fcm.googleapis.com/x", "https://localhost/x", "https://169.254.169.254/x", "https://evil.test/fcm.googleapis.com",
                    "https://fcm.googleapis.com.evil.test/x", "https://fcm.googleapis.com:8443/x", "https://a@fcm.googleapis.com/x", "nonsense"):
            assert c.post("/api/push/subscribe", json={**good, "endpoint": url}).status_code == 422, url
        assert c.post("/api/push/subscribe", json={**good, "keys": {"p256dh": "x", "auth": "y"}}).status_code == 422
        r = c.post("/api/auth/signup", json={"username": "pushfan", "email": "pushfan@test.com", "password": "password123"}).json()
        who = lambda: [s.user_id for s in Session().scalars(select(PushSubscription))]  # noqa: E731
        c.post("/api/push/subscribe", json=good)
        assert who() == [None]
        c.post("/api/push/subscribe", json=good, headers={"Authorization": f"Bearer {r['token']}"})
        assert who() == [r["user"]["id"]]  # same browser, now linked: still one row
        assert c.post("/api/push/unsubscribe", json={"endpoint": good["endpoint"]}).status_code == 200
        assert who() == []
        with patch.dict(os.environ, {"VAPID_PRIVATE_KEY": push.generate_keys()[1]}):  # mismatched pair
            assert c.get("/api/push/config").json() == {"enabled": False, "public_key": None}
            assert c.post("/api/push/subscribe", json=good).status_code == 503


def test_live_simulator_sends_each_wicket_once():
    with patch.dict(os.environ, {"DEMO_AUTOSTART": "1"}), patch.object(sim, "SIM_INTERVAL", 0.01), patch("pywebpush.requests.post", (svc := Service()).post):
        with TestClient(app) as c:
            c.post("/api/push/subscribe", json=_browser("live")[0])
            import time

            end = time.monotonic() + 20
            while len(svc.calls) < 3 and time.monotonic() < end:
                time.sleep(0.05)
    topics = [h["topic"] for *_, h in svc.calls]
    assert len(topics) >= 3 and len(topics) == len(set(topics))
