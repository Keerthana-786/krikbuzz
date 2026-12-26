import asyncio
import json
import math
import os
import random
import unicodedata
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from typing import Annotated, Literal
from fastapi import Depends, FastAPI, HTTPException, Query, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from pydantic import AfterValidator, BaseModel, Field
from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from . import ai, logic, push, sim
from .core import Session, admin, check_pw, current_user, decode_user, engine, get_db, hash_pw, optional_user, token
from .models import Ball, Base, ChatMessage, DemoMatch, Innings, Match, Player, Prediction, PushSubscription, Team, User, iso_utc

TEAM_ROSTERS = {
    "Chennai Comets": (
        "CC",
        [
            ("Rohan Deshmukh", "Batter"),
            ("Karthik Iyer", "WK-Batter"),
            ("Surya Narayanan", "Batter"),
            ("David Miller", "Batter"),
            ("Arjun Jadeja", "All-rounder"),
            ("Sam Curran", "All-rounder"),
            ("Deepak Chahar", "Bowler"),
            ("Ravichandran Ashwin", "Bowler"),
            ("Maheesh Theekshana", "Bowler"),
            ("Tushar Deshpande", "Bowler"),
            ("Matheesha Pathirana", "Bowler"),
        ],
    ),
    "Mumbai Mariners": (
        "MM",
        [
            ("Aarav Sharma", "Batter"),
            ("Ishan Verma", "WK-Batter"),
            ("Tilak Menon", "Batter"),
            ("Suryakumar Rao", "Batter"),
            ("Hardik Nair", "All-rounder"),
            ("Tim David", "All-rounder"),
            ("Jasprit Singh", "Bowler"),
            ("Trent Boult", "Bowler"),
            ("Piyush Kulkarni", "Bowler"),
            ("Gerald Coetzee", "Bowler"),
            ("Akash Madhwal", "Bowler"),
        ],
    ),
    "Bengaluru Blazers": (
        "BB",
        [
            ("Virat Malhotra", "Batter"),
            ("Faf du Plessis", "Batter"),
            ("Rajat Patidar", "Batter"),
            ("Glenn Maxwell", "All-rounder"),
            ("Dinesh Karthik", "WK-Batter"),
            ("Cameron Green", "All-rounder"),
            ("Mohammed Siraj", "Bowler"),
            ("Yash Dayal", "Bowler"),
            ("Karn Sharma", "Bowler"),
            ("Lockie Ferguson", "Bowler"),
            ("Reece Topley", "Bowler"),
        ],
    ),
    "Hyderabad Hawks": (
        "HH",
        [
            ("Travis Head", "Batter"),
            ("Abhishek Reddy", "All-rounder"),
            ("Aiden Markram", "Batter"),
            ("Heinrich Klaasen", "WK-Batter"),
            ("Nitish Kumar", "All-rounder"),
            ("Abdul Samad", "Batter"),
            ("Pat Cummins", "Bowler"),
            ("Bhuvneshwar Kumar", "Bowler"),
            ("T Natarajan", "Bowler"),
            ("Shahbaz Ahmed", "Bowler"),
            ("Mayank Markande", "Bowler"),
        ],
    ),
    "Kolkata Knights": (
        "KK",
        [
            ("Phil Salt", "WK-Batter"),
            ("Sunil Narine", "All-rounder"),
            ("Shreyas Iyer", "Batter"),
            ("Venkatesh Iyer", "All-rounder"),
            ("Rinku Singh", "Batter"),
            ("Andre Russell", "All-rounder"),
            ("Mitchell Starc", "Bowler"),
            ("Varun Chakravarthy", "Bowler"),
            ("Harshit Rana", "Bowler"),
            ("Vaibhav Arora", "Bowler"),
            ("Anukul Roy", "Bowler"),
        ],
    ),
    "Delhi Dynamos": (
        "DD",
        [
            ("Prithvi Shaw", "Batter"),
            ("Jake Fraser", "Batter"),
            ("Rishabh Pant", "WK-Batter"),
            ("Tristan Stubbs", "Batter"),
            ("Axar Patel", "All-rounder"),
            ("Abishek Porel", "Batter"),
            ("Kuldeep Yadav", "Bowler"),
            ("Khaleel Ahmed", "Bowler"),
            ("Anrich Nortje", "Bowler"),
            ("Mukesh Kumar", "Bowler"),
            ("Ishant Sharma", "Bowler"),
        ],
    ),
    "Jaipur Royals": (
        "JR",
        [
            ("Yashasvi Jaiswal", "Batter"),
            ("Jos Buttler", "WK-Batter"),
            ("Sanju Samson", "Batter"),
            ("Riyan Parag", "All-rounder"),
            ("Shimron Hetmyer", "Batter"),
            ("Dhruv Jurel", "WK-Batter"),
            ("Ravindra Ashwin", "All-rounder"),
            ("Trent Silva", "Bowler"),
            ("Yuzvendra Chahal", "Bowler"),
            ("Sandeep Sharma", "Bowler"),
            ("Avesh Khan", "Bowler"),
        ],
    ),
    "Punjab Panthers": (
        "PP",
        [
            ("Shikhar Dhawan", "Batter"),
            ("Jonny Bairstow", "WK-Batter"),
            ("Prabhsimran Singh", "Batter"),
            ("Liam Livingstone", "All-rounder"),
            ("Jitesh Sharma", "WK-Batter"),
            ("Shashank Singh", "All-rounder"),
            ("Harshal Patel", "Bowler"),
            ("Arshdeep Singh", "Bowler"),
            ("Kagiso Rabada", "Bowler"),
            ("Rahul Chahar", "Bowler"),
            ("Nathan Ellis", "Bowler"),
        ],
    ),
}


def seed():
    Base.metadata.create_all(engine)
    with Session() as db:
        email, pw = os.getenv("ADMIN_EMAIL"), os.getenv("ADMIN_PASSWORD")
        if email and pw and not db.scalar(select(User).where((User.email == email.lower()) | (User.username == "admin"))):
            db.add(User(username="admin", email=email.lower(), password_hash=hash_pw(pw), role="admin"))

        if not db.scalar(select(Team)):
            teams: dict[str, Team] = {}
            for name, (short, roster) in TEAM_ROSTERS.items():
                t = Team(name=name, short_name=short)
                db.add(t)
                db.flush()
                db.add_all(Player(team_id=t.id, name=pname, role=prole) for pname, prole in roster)
                teams[name] = t

            now_utc = datetime.now(timezone.utc)

            # Match 1: Featured demo match (starts empty with 0 balls so tests & fresh simulations work cleanly)
            m1 = Match(
                team_a_id=teams["Chennai Comets"].id,
                team_b_id=teams["Mumbai Mariners"].id,
                status="upcoming",
                title="Premier T20 Showcase — Match 1",
                venue="M. A. Chidambaram Stadium, Chennai",
                format="T20",
                overs_limit=20,
                scheduled_at=now_utc,
            )
            db.add(m1)
            db.flush()
            db.add(Innings(match_id=m1.id, number=1, batting_team_id=teams["Chennai Comets"].id))

            # Match 2 & 3: Upcoming fixtures
            m2 = Match(
                team_a_id=teams["Bengaluru Blazers"].id,
                team_b_id=teams["Hyderabad Hawks"].id,
                status="upcoming",
                title="Super League Fixture — Match 2",
                venue="M. Chinnaswamy Stadium, Bengaluru",
                format="T20",
                overs_limit=20,
                scheduled_at=now_utc + timedelta(hours=3),
            )
            db.add(m2)
            db.flush()
            db.add(Innings(match_id=m2.id, number=1, batting_team_id=teams["Bengaluru Blazers"].id))

            m3 = Match(
                team_a_id=teams["Kolkata Knights"].id,
                team_b_id=teams["Delhi Dynamos"].id,
                status="upcoming",
                title="Night Clash — Match 3",
                venue="Eden Gardens, Kolkata",
                format="T20",
                overs_limit=20,
                scheduled_at=now_utc + timedelta(days=1),
            )
            db.add(m3)
            db.flush()
            db.add(Innings(match_id=m3.id, number=1, batting_team_id=teams["Kolkata Knights"].id))

            # Match 4: Completed recent result (5-over exhibition with real seeded balls)
            m4 = Match(
                team_a_id=teams["Jaipur Royals"].id,
                team_b_id=teams["Punjab Panthers"].id,
                status="upcoming",
                title="Champions Blitz — Match 4",
                venue="Sawai Mansingh Stadium, Jaipur",
                format="T5 Blitz",
                overs_limit=5,
                scheduled_at=now_utc - timedelta(hours=6),
            )
            db.add(m4)
            db.flush()
            db.add(Innings(match_id=m4.id, number=1, batting_team_id=teams["Jaipur Royals"].id))
            db.commit()

            # Simulate Match 4 deterministically so Recent Results has real data out of the box
            rng_state = random.getstate()
            random.seed(42)
            try:
                guard = 0
                while guard < 120:
                    guard += 1
                    res = sim.bowl(db, m4.id)
                    if not res:
                        break
                    _, _, _, tr = res
                    if tr and tr.get("completed"):
                        break
            finally:
                random.setstate(rng_state)
        else:
            db.commit()

        # Fresh database, or one created before the continuous demo existed.
        if not db.scalar(select(DemoMatch)) and db.get(Match, 1):
            db.add(DemoMatch(cycle=1, match_id=1))
            db.commit()


@asynccontextmanager
async def lifespan(_):
    seed()
    if os.getenv("DEMO_AUTOSTART", "1") != "0":
        sim.start_demo()
    alerts = asyncio.create_task(push.dispatcher())
    yield
    alerts.cancel()
    for t in sim.tasks.values():
        t.cancel()


def _cors_origins() -> list[str]:
    raw = os.getenv("CORS_ORIGINS") or os.getenv("CORS_ORIGIN") or "http://localhost:5173,http://127.0.0.1:5173"
    return [o.strip() for o in raw.split(",") if o.strip()]


app = FastAPI(title="BOUNDARYVERSE", version="2.0.0", lifespan=lifespan)
app.add_middleware(GZipMiddleware, minimum_size=1000)  # scorecards shrink about tenfold for phones
app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins(),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class Login(BaseModel):
    email: str = Field(pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$", max_length=120)
    password: str = Field(min_length=8, max_length=72)


class Signup(Login):
    username: str = Field(pattern=r"^\w{3,30}$")


class Predict(BaseModel):
    over: int = Field(ge=1, le=20)
    choice: Literal["0-5", "6-10", "11+"]
    innings: int | None = Field(default=None, ge=1, le=2)


def clean_text(raw: str) -> str:
    """Drop control and invisible formatting characters (bidi overrides, zero-width) from user text.

    Text is stored verbatim otherwise; React escapes it on render, so HTML is never interpreted.
    """
    kept = "".join(c for c in raw if c == "\u200d" or unicodedata.category(c) not in ("Cc", "Cf") or c in "\n\t")
    return " ".join(kept.split())


def _require_text(raw: str) -> str:
    text = clean_text(raw)
    if not text:
        raise ValueError("must contain visible text")
    return text


UserText = Annotated[str, Field(min_length=1, max_length=300), AfterValidator(_require_text)]


class Chat(BaseModel):
    text: UserText


class Ask(BaseModel):
    question: UserText


class PushKeys(BaseModel):
    p256dh: str = Field(pattern=r"^[A-Za-z0-9_-]{87}=?$")
    auth: str = Field(pattern=r"^[A-Za-z0-9_-]{22}(==)?$")


class PushEndpoint(BaseModel):
    endpoint: str = Field(max_length=1000)


class PushSubscribe(PushEndpoint):
    keys: PushKeys


def get_match(db, raw_id: int | str) -> Match:
    val = str(raw_id).strip().lower()
    if val == "demo":
        mid = sim.demo_match_id(db)
    else:
        mid = int(val) if val.isascii() and val.isdigit() and len(val) < 10 else None
    m = db.get(Match, mid) if mid else None
    if not m:
        raise HTTPException(404, "Match not found")
    return m


def summary(db, m: Match) -> dict:
    return sim.build_match_summary(db, m)


_DUMMY_HASH = hash_pw("not-a-real-password")


def auth_response(u: User) -> dict:
    return {
        "token": token(u.id, role=u.role, username=u.username),
        "user": {"id": u.id, "username": u.username, "email": u.email, "role": u.role},
    }


@app.get("/api/health")
def health():
    return {"status": "ok", "ai_configured": ai.is_configured()}


@app.post("/api/auth/signup", status_code=201)
def signup(body: Signup, db=Depends(get_db)):
    u = User(
        username=body.username.strip(),
        email=body.email.strip().lower(),
        password_hash=hash_pw(body.password),
    )
    db.add(u)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Username or email already used")
    return auth_response(u)


@app.post("/api/auth/login")
def login(body: Login, request: Request, db=Depends(get_db)):
    email = body.email.strip().lower()
    u = db.scalar(select(User).where(User.email == email))
    # Always run one bcrypt check so response time does not reveal whether the email exists.
    ok = check_pw(body.password, u.password_hash if u else _DUMMY_HASH)
    if not u or not ok:
        source = request.client.host if request.client else "?"
        if not sim.check_rate_limit(("login", source, email), 10, 300)[0]:
            raise HTTPException(429, "Too many failed sign-in attempts. Try again in a few minutes.")
        raise HTTPException(401, "Wrong email or password")
    return auth_response(u)


@app.get("/api/auth/me")
def me(user: User = Depends(current_user), db=Depends(get_db)):
    total_pts = db.scalar(
        select(func.coalesce(func.sum(Prediction.points), 0)).where(Prediction.user_id == user.id)
    )
    total_preds = db.scalar(select(func.count(Prediction.id)).where(Prediction.user_id == user.id))
    correct_preds = db.scalar(
        select(func.count(Prediction.id)).where(Prediction.user_id == user.id, Prediction.points == 10)
    )
    return {
        "id": user.id,
        "username": user.username,
        "email": user.email,
        "role": user.role,
        "created_at": iso_utc(user.created_at),
        "stats": {
            "points": int(total_pts or 0),
            "predictions": int(total_preds or 0),
            "correct": int(correct_preds or 0),
        },
    }


@app.get("/api/push/config")
def push_config():
    conf = push.config()
    return {"enabled": bool(conf), "public_key": conf["public"] if conf else None}


@app.post("/api/push/subscribe", status_code=201)
def push_subscribe(body: PushSubscribe, request: Request, user: User | None = Depends(optional_user), db=Depends(get_db)):
    if not push.config():
        raise HTTPException(503, "Wicket alerts are not set up on this server")
    if not push.valid_endpoint(body.endpoint):
        raise HTTPException(422, "That is not a supported push service")
    source = request.client.host if request.client else "?"
    if not sim.check_rate_limit(("push", source), 60, 60)[0]:
        raise HTTPException(429, "Too many requests. Try again in a minute.")
    try:
        push.save_subscription(db, body.endpoint, body.keys.p256dh, body.keys.auth, user.id if user else None)
    except IntegrityError:  # the same browser subscribed in two tabs at once
        db.rollback()
        push.save_subscription(db, body.endpoint, body.keys.p256dh, body.keys.auth, user.id if user else None)
    return {"status": "subscribed"}


@app.post("/api/push/unsubscribe")
def push_unsubscribe(body: PushEndpoint, db=Depends(get_db)):
    """The endpoint is an unguessable address only that browser knows, so it is the credential."""
    db.execute(delete(PushSubscription).where(PushSubscription.endpoint == body.endpoint))
    db.commit()
    return {"status": "unsubscribed"}


@app.get("/api/matches")
def matches(db=Depends(get_db)):
    return [summary(db, m) for m in sim.visible_matches(db)]


@app.get("/api/matches/{id}")
def match_detail(id: str, db=Depends(get_db)):
    m = get_match(db, id)
    return sim.build_match_detail(db, m)


@app.get("/api/matches/{id}/balls")
def balls(id: str, since: Annotated[int, Query(ge=0)] = 0, db=Depends(get_db)):
    m = get_match(db, id)
    pmap = sim.player_names(db)
    return [sim.ball_dict(b, pmap) for b in sim.get_balls(db, m.id, since)]


@app.get("/api/matches/{id}/predictions")
def my_predictions(id: str, user: User = Depends(current_user), db=Depends(get_db)):
    m = get_match(db, id)
    preds = db.scalars(
        select(Prediction)
        .where(Prediction.match_id == m.id, Prediction.user_id == user.id)
        .order_by(Prediction.innings_number, Prediction.over)
    ).all()
    all_balls = sim.get_balls(db, m.id)
    latest_innings = max((i.number for i in sim.get_innings_list(db, m.id)), default=1)
    out = []
    for p in preds:
        ov_balls = [b for b in all_balls if b.innings_number == p.innings_number and b.over == p.over]
        ov_runs = sum(b.bat_runs + b.extra_runs for b in ov_balls) if p.points is not None else None
        # An innings can end early (all out / target chased); that over will never be bowled.
        closed = m.status == "completed" or p.innings_number < latest_innings
        out.append(
            {
                "id": p.id,
                "innings": p.innings_number,
                "over": p.over,
                "choice": p.choice,
                "status": "scored" if p.points is not None else "not_bowled" if closed else "pending",
                "points": p.points,
                "actual_runs": ov_runs,
                "actual_bucket": logic.bucket(ov_runs) if ov_runs is not None else None,
                "created_at": iso_utc(p.created_at),
            }
        )
    return out


# async + per-match lock so lock checks cannot interleave with simulator writes
@app.post("/api/matches/{id}/predictions", status_code=201)
async def predict(id: str, body: Predict, user: User = Depends(current_user), db=Depends(get_db)):
    mid = get_match(db, id).id
    async with sim.get_lock(mid):
        m = get_match(db, mid)
        db.refresh(m)  # the simulator may have moved on while we waited for the lock
        if m.status == "completed":
            raise HTTPException(409, "Match is already completed")
        if body.over > (m.overs_limit or 20):
            raise HTTPException(400, f"Over must be between 1 and {m.overs_limit or 20}")
        inns = sim.get_innings_list(db, mid)
        current_inn = inns[-1].number if inns else 1
        target_inn = body.innings or current_inn
        if target_inn < current_inn:
            raise HTTPException(409, "Predictions are locked for completed innings")
        all_balls = sim.get_balls(db, mid)
        if any(b.innings_number == target_inn and b.over >= body.over for b in all_balls):
            raise HTTPException(409, "Predictions are locked for this over")

        db.add(
            Prediction(
                user_id=user.id,
                match_id=mid,
                innings_number=target_inn,
                over=body.over,
                choice=body.choice,
            )
        )
        try:
            db.commit()
        except IntegrityError:
            db.rollback()
            raise HTTPException(409, "Already predicted for this over")
    return {
        "over": body.over,
        "innings": target_inn,
        "choice": body.choice,
        "status": "pending",
        "points": None,
    }


@app.get("/api/matches/{id}/leaderboard")
def leaderboard(id: str, db=Depends(get_db)):
    m = get_match(db, id)
    total = func.coalesce(func.sum(Prediction.points), 0)
    correct = func.count().filter(Prediction.points == 10)
    rows = db.execute(
        select(User.username, total, correct)
        .join(Prediction, Prediction.user_id == User.id)
        .where(Prediction.match_id == m.id)
        .group_by(User.id, User.username)
        .order_by(total.desc(), correct.desc(), User.username)
    )
    return [
        {"rank": i, "username": n, "points": int(p), "correct": int(c)}
        for i, (n, p, c) in enumerate(rows, 1)
    ]


@app.get("/api/leaderboard")
def overall_leaderboard(limit: Annotated[int, Query(ge=1, le=200)] = 100, db=Depends(get_db)):
    """All-time standings across every match, including each demo cycle."""
    total = func.coalesce(func.sum(Prediction.points), 0)
    correct = func.count().filter(Prediction.points == 10)
    settled = func.count(Prediction.points)
    rows = db.execute(
        select(User.username, total, correct, settled, User.created_at)
        .join(Prediction, Prediction.user_id == User.id)
        .group_by(User.id, User.username, User.created_at)
        .order_by(total.desc(), correct.desc(), User.username)
        .limit(limit)
    )
    return [
        {
            "rank": i,
            "username": n,
            "points": int(p),
            "correct": int(c),
            "settled": int(st),
            "accuracy": round(100 * c / st) if st else None,
            "member_since": iso_utc(joined),
        }
        for i, (n, p, c, st, joined) in enumerate(rows, 1)
    ]


@app.get("/api/matches/{id}/chat")
def chat_history(id: str, limit: int = 100, db=Depends(get_db)):
    m = get_match(db, id)
    limit = max(1, min(limit, 200))
    rows = db.execute(
        select(ChatMessage, User.username)
        .join(User, ChatMessage.user_id == User.id)
        .where(ChatMessage.match_id == m.id)
        .order_by(ChatMessage.id.desc())
        .limit(limit)
    ).all()
    rows.reverse()
    return [
        {
            "id": msg.id,
            "username": uname,
            "text": msg.text,
            "created_at": iso_utc(msg.created_at),
        }
        for msg, uname in rows
    ]


async def _process_chat(db, match_id: int, user: User, raw_text: str) -> dict:
    text = clean_text(raw_text)
    if not text or len(text) > 300:
        raise HTTPException(422, "Message must be between 1 and 300 characters")
    user_id, username = user.id, user.username
    allowed_rate, retry_after = sim.check_rate_limit(user_id)
    if not allowed_rate:
        raise HTTPException(
            429,
            f"Rate limit exceeded (max {sim.RATE_LIMIT_MAX} messages per {int(sim.RATE_LIMIT_WINDOW)}s). Try again in {retry_after}s.",
            headers={"Retry-After": str(math.ceil(retry_after))},
        )
    db.close()  # do not hold a pooled connection while waiting on the AI provider
    allowed_mod, reason, checked_by = await ai.moderate(text)
    if not allowed_mod:
        raise HTTPException(422, f"Message blocked by moderation: {reason}")
    msg = ChatMessage(user_id=user_id, match_id=match_id, text=text)
    db.add(msg)
    db.commit()
    out = {
        "id": msg.id,
        "username": username,
        "text": msg.text,
        "created_at": iso_utc(msg.created_at),
        "moderated_by": checked_by,
    }
    sim.publish(match_id, {"type": "chat", "message": out})
    return out


@app.post("/api/matches/{id}/chat", status_code=201)
async def chat(id: str, body: Chat, user: User = Depends(current_user), db=Depends(get_db)):
    m = get_match(db, id)
    return await _process_chat(db, m.id, user, body.text)


@app.post("/api/matches/{id}/ask")
async def ask(id: str, body: Ask, user: User = Depends(current_user), db=Depends(get_db)):
    m = get_match(db, id)
    allowed, retry_after = sim.check_rate_limit(("ask", user.id), sim.ASK_LIMIT_MAX, sim.ASK_LIMIT_WINDOW)
    if not allowed:
        raise HTTPException(
            429,
            f"You can ask {sim.ASK_LIMIT_MAX} questions per minute. Try again in {math.ceil(retry_after)}s.",
            headers={"Retry-After": str(math.ceil(retry_after))},
        )
    detail = sim.build_match_detail(db, m)
    fallback = {"answer": ai.scoreboard_answer(detail), "grounded": False, "ai_configured": ai.is_configured()}
    if not ai.is_configured():
        return fallback
    all_balls = sim.get_balls(db, m.id)
    pmap = sim.player_names(db)
    recent_log = [
        f"Inn {b.innings_number} Ov {b.over} (#{b.seq}): {pmap.get(b.bowler_id)} to {pmap.get(b.striker_id)} - {b.commentary}"
        for b in all_balls[-30:]
    ]
    data = {
        "match": {
            "title": detail["title"],
            "venue": detail["venue"],
            "format": detail["format"],
            "status": detail["status"],
            "scheduled_at_utc": detail["scheduled_at"],
            "overs_limit": detail["overs_limit"],
            "result_text": detail["result_text"],
            "team_a": detail["team_a"],
            "team_b": detail["team_b"],
            "total_balls_bowled": detail["total_balls"],
        },
        "innings": [
            {
                "number": inn["number"],
                "batting_team": inn["batting_team"],
                "bowling_team": inn["bowling_team"],
                "target": inn["target"],
                "score": inn["score"],
                "extras": inn["extras"],
                "batting_scorecard": inn["batting"],
                "bowling_scorecard": inn["bowling"],
                "fall_of_wickets": inn["fall_of_wickets"],
                "partnerships": inn["partnerships"],
                "overs_summary": [
                    {k: o[k] for k in ("over", "runs", "wickets", "cumulative_runs")} for o in inn["overs_breakdown"]
                ],
            }
            for inn in detail["innings"]
        ],
        "current_batsmen": detail["current_batsmen"],
        "current_bowler": detail["current_bowler"],
        "recent_deliveries": recent_log,
    }
    compact = json.dumps(data, separators=(",", ":"))
    db.close()  # release the pooled connection before the slow provider call
    answer = await ai.gemini(
        ai.RULE
        + "\nFormatting & Grounding Rules:\n"
        + "- Keep answers concise and easy to read.\n"
        + "- Use bullet points (`- `) when listing multi-part statistics.\n"
        + "- Highlight key numbers (runs, wickets, run rate, overs).\n"
        + "- If asked when a match starts: if status is 'completed', state that the match has already finished and give the result if present; otherwise quote `scheduled_at_utc` (include UTC timezone). Never invent a start time.\n"
        + "- Distinguish clearly between missing/unavailable data in DATA and an invalid premise.\n"
        + f"\nDATA:\n{compact}\n\nQUESTION: {body.question!r}"
    )
    if not answer:
        return fallback
    return {"answer": answer, "grounded": True, "ai_configured": True}


@app.post("/api/matches/{id}/simulate", status_code=202)
async def simulate(id: str, _=Depends(admin), db=Depends(get_db)):
    m = get_match(db, id)
    if m.id == sim.demo_match_id(db):
        if sim.is_running(m.id):  # includes the short break between demo matches
            return {"status": "started", "match_id": m.id}
        return {"status": "started", "match_id": sim.start_demo()}
    if m.status == "completed":
        raise HTTPException(409, "Match completed")
    sim.start(m.id)
    return {"status": "started", "match_id": m.id}


@app.post("/api/matches/{id}/pause")
async def pause_simulation(id: str, _=Depends(admin), db=Depends(get_db)):
    m = get_match(db, id)
    paused = sim.pause(m.id)
    return {"status": "paused" if paused else "not_running"}


@app.websocket("/ws")
async def ws(socket: WebSocket, matchId: str = "demo", since: int = 0):
    await socket.accept()
    with Session() as db:
        try:
            mid = get_match(db, matchId).id
        except HTTPException:
            return await socket.close(code=4404)
        last_seq = db.scalar(select(func.max(Ball.seq)).where(Ball.match_id == mid)) or 0
    if not 0 <= since <= last_seq:
        since = 0  # cursor from another match (the demo rolled over): replay this one in full
    queue: asyncio.Queue = asyncio.Queue(maxsize=sim.QUEUE_SIZE)
    sim.subscribers[mid].add(queue)  # subscribe BEFORE replay: no gap

    async def flush():
        nonlocal since
        with Session() as db:
            m = db.get(Match, mid)
            pmap = sim.player_names(db)
            new_balls = [sim.ball_dict(b, pmap) for b in sim.get_balls(db, mid, since)]
            detail = sim.build_match_summary(db, m) if new_balls else None
        for b in new_balls:
            await socket.send_json({"type": "ball", "ball": b})
            since = b["seq"]
        if new_balls and detail:
            await socket.send_json({"type": "score", "score": detail["score"], "match": detail})

    async def sender():
        nonlocal since
        await flush()
        while True:
            try:
                event = await asyncio.wait_for(queue.get(), 20)
            except asyncio.TimeoutError:
                event = {"type": "ping"}
            if event["type"] == "ball":
                payload_ball = event.get("ball")
                if payload_ball and payload_ball.get("seq") == since + 1:
                    await socket.send_json({"type": "ball", "ball": payload_ball})
                    since = payload_ball["seq"]
                    if event.get("score") is not None:
                        await socket.send_json(
                            {"type": "score", "score": event["score"], "match": event.get("match")}
                        )
                elif payload_ball and payload_ball.get("seq", 0) <= since:
                    continue
                else:
                    await flush()
            else:
                await socket.send_json(event)

    async def receiver():
        while True:
            data = await socket.receive_json()
            if not isinstance(data, dict):
                continue
            if data.get("type") == "ping":
                await socket.send_json({"type": "pong"})
                continue
            if data.get("type") == "chat":
                raw_token = data.get("token", "")
                raw_text = str(data.get("text", ""))
                with Session() as db:
                    user = decode_user(str(raw_token), db)
                    if not user:
                        await socket.send_json({"type": "chat_error", "detail": "Authentication required to chat."})
                        continue
                    try:
                        await _process_chat(db, mid, user, raw_text)
                    except HTTPException as exc:
                        await socket.send_json(
                            {"type": "chat_error", "status": exc.status_code, "detail": exc.detail}
                        )

    send_task = asyncio.create_task(sender())
    recv_task = asyncio.create_task(receiver())
    try:
        done, pending = await asyncio.wait({send_task, recv_task}, return_when=asyncio.FIRST_COMPLETED)
        for t in pending:
            t.cancel()
        for t in done:
            t.result()
    except (WebSocketDisconnect, RuntimeError, Exception):
        send_task.cancel()
        recv_task.cancel()
    finally:
        sim.subscribers[mid].discard(queue)
