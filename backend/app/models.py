from datetime import datetime, timezone
from sqlalchemy import CheckConstraint, DateTime, ForeignKey as FK, String, Text, UniqueConstraint as UQ
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column as col


def now():
    return datetime.now(timezone.utc)


def iso_utc(dt: datetime | None) -> str | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.isoformat()


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = col(primary_key=True)
    username: Mapped[str] = col(String(30), unique=True)
    email: Mapped[str] = col(String(120), unique=True)
    password_hash: Mapped[str] = col(String(100))
    role: Mapped[str] = col(String(10), default="user")
    created_at: Mapped[datetime] = col(default=now)


class Team(Base):
    __tablename__ = "teams"
    id: Mapped[int] = col(primary_key=True)
    name: Mapped[str] = col(String(60), unique=True)
    short_name: Mapped[str] = col(String(6), default="")


class Player(Base):
    __tablename__ = "players"
    id: Mapped[int] = col(primary_key=True)
    team_id: Mapped[int] = col(FK("teams.id"), index=True)
    name: Mapped[str] = col(String(60))
    role: Mapped[str] = col(String(20), default="All-rounder")


class Match(Base):
    __tablename__ = "matches"
    id: Mapped[int] = col(primary_key=True)
    team_a_id: Mapped[int] = col(FK("teams.id"))
    team_b_id: Mapped[int] = col(FK("teams.id"))
    status: Mapped[str] = col(String(12), default="upcoming")
    title: Mapped[str] = col(String(120), default="")
    venue: Mapped[str] = col(String(120), default="")
    format: Mapped[str] = col(String(16), default="T20")
    overs_limit: Mapped[int] = col(default=20)
    result_text: Mapped[str | None] = col(String(180), default=None)
    scheduled_at: Mapped[datetime] = col(default=now)


class DemoMatch(Base):
    """One row per cycle of the continuous demo. The `demo` slug resolves to the newest.

    A separate table (not a column on `matches`) so `create_all` upgrades existing databases.
    """

    __tablename__ = "demo_matches"
    cycle: Mapped[int] = col(primary_key=True)
    match_id: Mapped[int] = col(FK("matches.id"), unique=True)


class Innings(Base):
    __tablename__ = "innings"
    __table_args__ = (UQ("match_id", "number"),)
    id: Mapped[int] = col(primary_key=True)
    match_id: Mapped[int] = col(FK("matches.id"), index=True)
    number: Mapped[int] = col(default=1)
    batting_team_id: Mapped[int] = col(FK("teams.id"))
    target: Mapped[int | None] = col(default=None)


class Ball(Base):
    __tablename__ = "balls"
    __table_args__ = (UQ("match_id", "seq"),)
    id: Mapped[int] = col(primary_key=True)
    match_id: Mapped[int] = col(FK("matches.id"), index=True)
    innings_id: Mapped[int] = col(FK("innings.id"))
    innings_number: Mapped[int] = col(default=1)
    seq: Mapped[int]
    over: Mapped[int]
    striker_id: Mapped[int] = col(FK("players.id"))
    bowler_id: Mapped[int] = col(FK("players.id"))
    bat_runs: Mapped[int] = col(default=0)
    extra_runs: Mapped[int] = col(default=0)
    extra_type: Mapped[str | None] = col(String(8))
    wicket: Mapped[bool] = col(default=False)
    commentary: Mapped[str] = col(String(240))
    ai_commentary: Mapped[str | None] = col(Text, default=None)
    created_at: Mapped[datetime] = col(default=now)


class OverCommentary(Base):
    __tablename__ = "over_commentaries"
    __table_args__ = (UQ("match_id", "innings_number", "over"),)
    id: Mapped[int] = col(primary_key=True)
    match_id: Mapped[int] = col(FK("matches.id"), index=True)
    innings_number: Mapped[int] = col(default=1)
    over: Mapped[int]
    text: Mapped[str] = col(Text)
    source: Mapped[str] = col(String(20), default="gemini")
    created_at: Mapped[datetime] = col(default=now)


class Prediction(Base):
    __tablename__ = "predictions"
    __table_args__ = (
        UQ("user_id", "match_id", "innings_number", "over"),
        CheckConstraint("choice in ('0-5','6-10','11+')"),
    )
    id: Mapped[int] = col(primary_key=True)
    user_id: Mapped[int] = col(FK("users.id"), index=True)
    match_id: Mapped[int] = col(FK("matches.id"), index=True)
    innings_number: Mapped[int] = col(default=1)
    over: Mapped[int]
    choice: Mapped[str] = col(String(5))
    points: Mapped[int | None] = col(default=None)  # None = pending
    created_at: Mapped[datetime] = col(default=now)


class ChatMessage(Base):
    __tablename__ = "chat_messages"
    id: Mapped[int] = col(primary_key=True)
    user_id: Mapped[int] = col(FK("users.id"), index=True)
    match_id: Mapped[int] = col(FK("matches.id"), index=True)
    text: Mapped[str] = col(String(300))
    created_at: Mapped[datetime] = col(default=now)


class PushSubscription(Base):
    """One browser that asked for wicket alerts. Signed-out browsers have no user."""

    __tablename__ = "push_subscriptions"
    id: Mapped[int] = col(primary_key=True)
    user_id: Mapped[int | None] = col(FK("users.id"), index=True, default=None)
    endpoint: Mapped[str] = col(String(1000), unique=True)
    p256dh: Mapped[str] = col(String(120))
    auth: Mapped[str] = col(String(40))
    last_event_id: Mapped[int] = col(default=0)  # newest wicket already claimed for this browser
    created_at: Mapped[datetime] = col(default=now)


class WicketEvent(Base):
    """Outbox for wicket alerts, written in the same transaction as the ball."""

    __tablename__ = "wicket_events"
    __table_args__ = (UQ("match_id", "seq"),)
    id: Mapped[int] = col(primary_key=True)
    match_id: Mapped[int] = col(FK("matches.id"))
    seq: Mapped[int]
    payload: Mapped[str] = col(Text)
    status: Mapped[str] = col(String(8), default="pending", index=True)  # pending | sent | skipped
    sent: Mapped[int] = col(default=0)
    created_at: Mapped[datetime] = col(default=now)
