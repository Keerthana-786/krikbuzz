"""Web Push alerts for wickets in the live demo match.

`record_wicket` saves an event in the same transaction as the ball, so an event exists if and only
if the wicket does, and `UNIQUE(match_id, seq)` allows one per wicket. A single dispatcher works
through the events in order. It claims each subscription (one atomic UPDATE) before sending, so a
restart or a second server process can never alert the same browser twice for one wicket.

Create keys with:  python -m app.push
"""
import asyncio
import base64
import json
import logging
import os
from datetime import timedelta, timezone
from urllib.parse import urlsplit

import requests
from cryptography.hazmat.primitives import serialization
from py_vapid import Vapid02
from pywebpush import WebPushException, webpush
from sqlalchemy import delete, func, select, update

from .core import Session
from .models import Match, PushSubscription, Team, WicketEvent, now

logger = logging.getLogger("boundaryverse.push")

# The server posts to whatever address a browser hands over, so only real push services are accepted.
PUSH_HOSTS = ("fcm.googleapis.com", "push.services.mozilla.com", "notify.windows.com", "push.apple.com")
MAX_AGE = timedelta(seconds=120)  # an older wicket is no longer news: after a restart it is skipped
BATCH = 200
RETRY_DELAYS = (1, 3)

_wake: asyncio.Event | None = None


def _b64(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


def _public_key(vapid: Vapid02) -> str:
    return _b64(
        vapid.public_key.public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
    )


def generate_keys() -> tuple[str, str]:
    v = Vapid02()
    v.generate_keys()
    return _public_key(v), _b64(v.private_key.private_numbers().private_value.to_bytes(32, "big"))


def config() -> dict | None:
    """Validated VAPID settings, or None when alerts are not set up."""
    public, private, subject = (os.getenv(f"VAPID_{k}", "").strip() for k in ("PUBLIC_KEY", "PRIVATE_KEY", "SUBJECT"))
    if not (public and private and subject):
        return None
    try:
        vapid = Vapid02.from_string(private)
        matches = _public_key(vapid) == public.rstrip("=")
    except Exception:  # malformed key: never log it
        matches = False
    if not matches or not subject.startswith(("mailto:", "https://")):
        logger.error("Wicket alerts are off: the VAPID keys do not belong together, or VAPID_SUBJECT is not a mailto: or https: address")
        return None
    return {"public": public, "vapid": vapid, "subject": subject}


def valid_endpoint(url: str) -> bool:
    try:
        parts = urlsplit(url)
        port = parts.port
    except ValueError:
        return False
    host = parts.hostname or ""
    return (
        parts.scheme == "https"
        and port in (None, 443)
        and not parts.username
        and any(host == h or host.endswith("." + h) for h in PUSH_HOSTS)
    )


def record_wicket(db, match: Match, inn, ball, batter: str, after: dict):
    """Queue an alert for this wicket. The caller commits it together with the ball."""
    names = {t.id: t.name for t in db.scalars(select(Team).where(Team.id.in_([match.team_a_id, match.team_b_id])))}
    over = f"{(after['legal_balls'] - 1) // 6}.{(after['legal_balls'] - 1) % 6 + 1}"
    match_name = f"{names[match.team_a_id]} v {names[match.team_b_id]}"
    team = names[inn.batting_team_id]
    score = f"{after['runs']}/{after['wickets']}"
    payload = {
        "type": "wicket",
        "match_id": match.id,
        "match": match_name,
        "batting_team": team,
        "player": batter,
        "score": score,
        "over": over,
        "innings": inn.number,
        "seq": ball.seq,
        "title": f"Wicket! {batter} is out",
        "body": f"{team} {score}, over {over}\n{match_name} (simulated)",
        "tag": f"wicket-{match.id}-{ball.seq}",
        "url": f"/match/{match.id}",
    }
    db.add(WicketEvent(match_id=match.id, seq=ball.seq, payload=json.dumps(payload)))


def wake():
    if _wake:
        _wake.set()


def _send(conf: dict, sub: dict, payload: str, tag: str) -> str:
    """Blocking send to one browser. Returns sent, gone, retry or failed."""
    try:
        webpush(
            {"endpoint": sub["endpoint"], "keys": {"p256dh": sub["p256dh"], "auth": sub["auth"]}},
            data=payload,
            vapid_private_key=conf["vapid"],
            vapid_claims={"sub": conf["subject"]},
            ttl=int(MAX_AGE.total_seconds()),
            # Topic: if a retry follows a send that did get through, the push service keeps only one
            headers={"Urgency": "high", "Topic": tag},
            timeout=10,
        )
        return "sent"
    except WebPushException as exc:
        code = exc.response.status_code if exc.response is not None else 0
        if code in (404, 410):
            return "gone"
        if code == 429 or code >= 500:
            return "retry"
        logger.warning("Push service %s refused a wicket alert (%s)", urlsplit(sub["endpoint"]).hostname, code or "bad subscription")
        return "failed"
    except requests.RequestException:
        return "retry"
    except Exception as exc:  # a malformed browser key must not stop everyone else's alert
        logger.warning("Wicket alert could not be encrypted (%s)", type(exc).__name__)
        return "gone"


async def _deliver(conf: dict, sub: dict, payload: str, tag: str) -> bool:
    result = "retry"
    for delay in (0, *RETRY_DELAYS):
        await asyncio.sleep(delay)
        result = await asyncio.to_thread(_send, conf, sub, payload, tag)
        if result != "retry":
            break
    if result == "gone":
        with Session() as db:
            db.execute(delete(PushSubscription).where(PushSubscription.id == sub["id"]))
            db.commit()
    return result == "sent"


def _claim(event_id: int) -> list[dict]:
    """Mark a batch of subscriptions as alerted for this event and return them. Atomic, so exclusive."""
    s = PushSubscription
    with Session() as db:
        batch = select(s.id).where(s.last_event_id < event_id).order_by(s.id).limit(BATCH)
        rows = db.execute(
            update(s)
            .where(s.id.in_(batch), s.last_event_id < event_id)
            .values(last_event_id=event_id)
            .returning(s.id, s.endpoint, s.p256dh, s.auth)
            .execution_options(synchronize_session=False)
        ).mappings().all()
        db.commit()
        return [dict(r) for r in rows]


async def drain():
    """Send every queued alert, oldest first."""
    conf = config()
    while True:
        with Session() as db:
            event = db.scalar(select(WicketEvent).where(WicketEvent.status == "pending").order_by(WicketEvent.id).limit(1))
        if event is None:
            return
        created = event.created_at if event.created_at.tzinfo else event.created_at.replace(tzinfo=timezone.utc)
        status, sent = "skipped", 0
        if conf and now() - created <= MAX_AGE:
            status = "sent"
            tag = json.loads(event.payload)["tag"]
            while subs := _claim(event.id):
                sent += sum(await asyncio.gather(*(_deliver(conf, s, event.payload, tag) for s in subs)))
        with Session() as db:
            db.execute(update(WicketEvent).where(WicketEvent.id == event.id).values(status=status, sent=sent))
            db.commit()


async def dispatcher():
    global _wake
    _wake = asyncio.Event()
    while True:
        try:
            await drain()
        except Exception:
            logger.exception("Wicket alerts failed; retrying")
            await asyncio.sleep(5)
            continue
        await _wake.wait()
        _wake.clear()


def save_subscription(db, endpoint: str, p256dh: str, auth: str, user_id: int | None):
    """Create or refresh a browser's subscription. New ones start after the latest wicket."""
    sub = db.scalar(select(PushSubscription).where(PushSubscription.endpoint == endpoint))
    if sub is None:
        latest = db.scalar(select(func.max(WicketEvent.id))) or 0
        sub = PushSubscription(endpoint=endpoint, last_event_id=latest)
        db.add(sub)
    sub.p256dh, sub.auth, sub.user_id = p256dh, auth, user_id
    db.commit()


if __name__ == "__main__":
    pub, priv = generate_keys()
    print(f"VAPID_PUBLIC_KEY={pub}\nVAPID_PRIVATE_KEY={priv}\nVAPID_SUBJECT=mailto:you@example.com")
