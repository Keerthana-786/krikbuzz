import asyncio
import json
import logging
import os
import random
import time
from collections import defaultdict, deque
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from . import ai, logic, push
from .core import Session
from .models import Ball, DemoMatch, Innings, Match, OverCommentary, Player, Prediction, Team, iso_utc, now

logger = logging.getLogger("boundaryverse.sim")

subscribers: dict[int, set[asyncio.Queue]] = defaultdict(set)  # match_id -> queues
tasks: dict[int, asyncio.Task] = {}
_locks: dict[int, asyncio.Lock] = {}
_rate_buckets: dict[object, deque[float]] = defaultdict(deque)

RATE_LIMIT_MAX = int(os.getenv("CHAT_RATE_LIMIT_MAX", "5"))
RATE_LIMIT_WINDOW = float(os.getenv("CHAT_RATE_LIMIT_WINDOW", "10"))
ASK_LIMIT_MAX = int(os.getenv("ASK_RATE_LIMIT_MAX", "8"))
ASK_LIMIT_WINDOW = 60.0
# The spec requires at least one delivery every 3 seconds, so a slower setting is clamped.
SIM_INTERVAL = min(2.9, max(0.01, float(os.getenv("SIM_INTERVAL_SECONDS", "2.5"))))
DEMO_BREAK = float(os.getenv("DEMO_BREAK_SECONDS", "15"))
DEMO_LISTED = 3  # recent demo cycles shown in GET /api/matches; older ones stay in the database
AI_COMMENTARY_PER_MINUTE = int(os.getenv("AI_COMMENTARY_PER_MINUTE", "8"))
QUEUE_SIZE = 512


def get_lock(mid: int) -> asyncio.Lock:
    if mid not in _locks:
        _locks[mid] = asyncio.Lock()
    return _locks[mid]


def publish(mid: int, event: dict):
    for q in list(subscribers.get(mid, ())):
        try:
            q.put_nowait(event)
        except asyncio.QueueFull:
            pass  # a stalled client; missed balls are replayed from the database on the next seq gap


def check_rate_limit(key, limit: int = RATE_LIMIT_MAX, window: float = RATE_LIMIT_WINDOW) -> tuple[bool, float]:
    """Sliding window rate limit: returns (allowed, retry_after_seconds)."""
    now_ts = time.monotonic()
    if len(_rate_buckets) > 10_000:  # bound memory: forget keys idle for longer than any window
        for k in [k for k, d in _rate_buckets.items() if not d or d[-1] < now_ts - 600]:
            del _rate_buckets[k]
    dq = _rate_buckets[key]
    cutoff = now_ts - window
    while dq and dq[0] <= cutoff:
        dq.popleft()
    if len(dq) >= limit:
        retry_after = max(0.1, round(window - (now_ts - dq[0]), 1))
        return False, retry_after
    dq.append(now_ts)
    return True, 0.0


def reset_rate_limits():
    _rate_buckets.clear()


def player_names(db, ids=None) -> dict[int, str]:
    q = select(Player)
    if ids:
        q = q.where(Player.id.in_(ids))
    return {p.id: p.name for p in db.scalars(q)}


def ball_dict(b: Ball, pmap: dict[int, str] | None = None) -> dict:
    d = {c.name: getattr(b, c.name) for c in Ball.__table__.columns}
    if d.get("created_at") is not None:
        d["created_at"] = iso_utc(d["created_at"])
    d["label"] = logic.ball_label(b)
    if pmap is not None:
        d["striker_name"] = pmap.get(b.striker_id, f"Player {b.striker_id}")
        d["bowler_name"] = pmap.get(b.bowler_id, f"Player {b.bowler_id}")
    return d


def get_balls(db, mid: int, since: int = 0) -> list[Ball]:
    return db.scalars(
        select(Ball).where(Ball.match_id == mid, Ball.seq > since).order_by(Ball.seq)
    ).all()


def get_innings_list(db, mid: int) -> list[Innings]:
    return db.scalars(
        select(Innings).where(Innings.match_id == mid).order_by(Innings.number)
    ).all()


def squad(db, team_id: int) -> list[Player]:
    return db.scalars(
        select(Player).where(Player.team_id == team_id).order_by(Player.id)
    ).all()


def is_running(mid: int) -> bool:
    t = tasks.get(mid)
    return bool(t and not t.done())


def _bowling_team_id(match: Match, batting_team_id: int) -> int:
    return match.team_b_id if batting_team_id == match.team_a_id else match.team_a_id


def demo_match_id(db) -> int | None:
    """The match the public `demo` id currently points at."""
    return db.scalar(select(DemoMatch.match_id).order_by(DemoMatch.cycle.desc()).limit(1))


def visible_matches(db) -> list[Match]:
    """All fixtures, but only the most recent demo cycles, so the list stays bounded."""
    old = select(DemoMatch.match_id).order_by(DemoMatch.cycle.desc()).offset(DEMO_LISTED)
    if db.bind.dialect.name == "sqlite":
        old = old.limit(-1)
    hidden = set(db.scalars(old))
    return [m for m in db.scalars(select(Match).order_by(Match.id)) if m.id not in hidden]


def create_next_demo(db) -> int:
    """Open a new demo match. Earlier cycles keep every ball, so no history is rewritten."""
    cycle = (db.scalar(select(func.max(DemoMatch.cycle))) or 0) + 1
    teams = db.scalars(select(Team).order_by(Team.id)).all()
    a = teams[(cycle * 2 - 2) % len(teams)]
    b = teams[(cycle * 2 - 1 + (cycle - 1) // (len(teams) // 2) * 2) % len(teams)]
    m = Match(
        team_a_id=a.id,
        team_b_id=b.id,
        title=f"Premier T20 Showcase — Demo {cycle}",
        venue="BOUNDARYVERSE Arena",
        format="T20",
        overs_limit=20,
        scheduled_at=now(),
    )
    db.add(m)
    db.flush()
    db.add(Innings(match_id=m.id, number=1, batting_team_id=a.id))
    db.add(DemoMatch(cycle=cycle, match_id=m.id))
    db.commit()
    return m.id


def bowl(db, mid: int, forced_outcome: dict | None = None):
    """Persist one ball atomically, transition innings, and settle over predictions.

    Returns (ball, state_after, over_done, innings_transition) or None if match completed.
    """
    match_q = select(Match).where(Match.id == mid)
    if db.bind and db.bind.dialect.name == "postgresql":
        match_q = match_q.with_for_update()
    match = db.scalar(match_q)
    if not match or match.status == "completed":
        return None

    inns = get_innings_list(db, mid)
    if not inns:
        inn = Innings(match_id=mid, number=1, batting_team_id=match.team_a_id)
        db.add(inn)
        db.flush()
        inns = [inn]

    all_balls = get_balls(db, mid)
    overs_limit = match.overs_limit or 20
    inn = inns[-1]
    inn_balls = [b for b in all_balls if b.innings_id == inn.id]
    s = logic.state(inn_balls, overs_limit=overs_limit, target=inn.target)

    # If the current innings is already complete, transition to 2nd innings or finish match
    if s["complete"]:
        if inn.number == 1:
            inn2_team = _bowling_team_id(match, inn.batting_team_id)
            inn = Innings(
                match_id=mid,
                number=2,
                batting_team_id=inn2_team,
                target=s["runs"] + 1,
            )
            db.add(inn)
            db.flush()
            inns.append(inn)
            inn_balls = []
            s = logic.state([], overs_limit=overs_limit, target=inn.target)
        else:
            inn1 = inns[0]
            inn1_s = logic.state(
                [b for b in all_balls if b.innings_id == inn1.id], overs_limit=overs_limit
            )
            t1 = db.get(Team, inn1.batting_team_id).name
            t2 = db.get(Team, inn.batting_team_id).name
            match.status = "completed"
            match.result_text = logic.match_result(t1, t2, inn1_s, s)
            db.commit()
            return None

    batting = squad(db, inn.batting_team_id)
    bowling = squad(db, _bowling_team_id(match, inn.batting_team_id))
    over = s["legal_balls"] // 6 + 1
    striker_idx = min(s["striker"], len(batting) - 1)
    bowler_idx = min(6 + (over - 1) % 5, len(bowling) - 1)
    batter, bowler = batting[striker_idx], bowling[bowler_idx]

    if forced_outcome is not None:
        extra = forced_outcome.get("extra_type")
        wicket = bool(forced_outcome.get("wicket", False))
        runs = int(forced_outcome.get("bat_runs", 0))
    else:
        roll = random.random()
        extra = "wide" if roll < 0.04 else "noball" if roll < 0.06 else None
        wicket = extra is None and roll > 0.945
        runs = (
            0
            if wicket or extra == "wide"
            else random.choices([0, 1, 2, 3, 4, 6], [30, 38, 11, 2, 12, 7])[0]
        )

    extra_runs = 1 if extra else 0
    if wicket:
        what = f"OUT! {batter.name} dismissed by {bowler.name}"
    elif extra:
        total = runs + extra_runs
        what = f"{'Wide' if extra == 'wide' else 'No ball'}, {total} run{'s' if total != 1 else ''}"
    elif runs == 4:
        what = "FOUR! Crisp boundary to the fence"
    elif runs == 6:
        what = "SIX! Launched into the stands"
    elif runs == 0:
        what = "Dot ball"
    else:
        what = f"{runs} run{'s' if runs != 1 else ''}"

    max_seq = db.scalar(select(func.max(Ball.seq)).where(Ball.match_id == mid)) or 0
    ball = Ball(
        match_id=mid,
        innings_id=inn.id,
        innings_number=inn.number,
        seq=max_seq + 1,
        over=over,
        striker_id=batter.id,
        bowler_id=bowler.id,
        bat_runs=runs,
        extra_runs=extra_runs,
        extra_type=extra,
        wicket=wicket,
        commentary=f"{bowler.name} to {batter.name}: {what}",
    )
    db.add(ball)

    updated_inn_balls = [*inn_balls, ball]
    after = logic.state(updated_inn_balls, overs_limit=overs_limit, target=inn.target)
    if wicket and demo_match_id(db) == mid:
        push.record_wicket(db, match, inn, ball, batter.name, after)
    over_done = after["complete"] or (extra is None and after["legal_balls"] % 6 == 0)

    if over_done:
        total = sum(b.bat_runs + b.extra_runs for b in updated_inn_balls if b.over == over)
        preds = db.scalars(
            select(Prediction).where(
                Prediction.match_id == mid,
                Prediction.innings_number == inn.number,
                Prediction.over == over,
            )
        ).all()
        for p in preds:
            p.points = logic.points(p.choice, total)

    innings_transition = None
    if after["complete"]:
        if inn.number == 1:
            inn2_team_id = _bowling_team_id(match, inn.batting_team_id)
            inn2 = Innings(
                match_id=mid,
                number=2,
                batting_team_id=inn2_team_id,
                target=after["runs"] + 1,
            )
            db.add(inn2)
            match.status = "live"
            innings_transition = {
                "from_innings": 1,
                "to_innings": 2,
                "target": after["runs"] + 1,
                "batting_team": db.get(Team, inn2_team_id).name,
            }
        else:
            inn1 = inns[0]
            inn1_s = logic.state(
                [b for b in all_balls if b.innings_id == inn1.id], overs_limit=overs_limit
            )
            t1 = db.get(Team, inn1.batting_team_id).name
            t2 = db.get(Team, inn.batting_team_id).name
            match.status = "completed"
            match.result_text = logic.match_result(t1, t2, inn1_s, after)
            innings_transition = {"completed": True, "result_text": match.result_text}
    else:
        match.status = "live"

    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        return None

    return ball, after, over_done, innings_transition


def _want_ai_commentary(mid: int) -> bool:
    """Spend AI tokens only when someone is watching, and within a per-minute budget."""
    if not ai.is_configured() or not subscribers.get(mid):
        return False
    return check_rate_limit("ai-commentary", AI_COMMENTARY_PER_MINUTE, 60.0)[0]


async def commentate_over(mid: int, innings_number: int, over: int):
    if not _want_ai_commentary(mid):
        return
    with Session() as db:
        pmap = player_names(db)
        over_balls = [
            ball_dict(b, pmap)
            for b in get_balls(db, mid)
            if b.innings_number == innings_number and b.over == over
        ]
        if not over_balls:
            return
        total_runs = sum(b["bat_runs"] + b["extra_runs"] for b in over_balls)
        wkts = sum(1 for b in over_balls if b["wicket"])
        summary_data = {
            "innings": innings_number,
            "over": over,
            "runs_in_over": total_runs,
            "wickets_in_over": wkts,
            "deliveries": [
                {
                    "ball": b["label"],
                    "batter": b["striker_name"],
                    "bowler": b["bowler_name"],
                    "bat_runs": b["bat_runs"],
                    "extra_type": b["extra_type"],
                    "extra_runs": b["extra_runs"],
                    "wicket": b["wicket"],
                }
                for b in over_balls
            ],
        }
    text = await ai.gemini(
        ai.RULE
        + ai.COMMENTARY
        + "Write exactly two crisp, energetic sentences of cricket broadcast commentary summarizing this over. "
        f"Reference only players and events in DATA.\nDATA: {json.dumps(summary_data)}"
    )
    if text:
        with Session() as db:
            existing = db.scalar(
                select(OverCommentary).where(
                    OverCommentary.match_id == mid,
                    OverCommentary.innings_number == innings_number,
                    OverCommentary.over == over,
                )
            )
            if not existing:
                db.add(
                    OverCommentary(
                        match_id=mid,
                        innings_number=innings_number,
                        over=over,
                        text=text,
                        source="gemini",
                    )
                )
                db.commit()
        publish(
            mid,
            {
                "type": "ai_commentary",
                "innings": innings_number,
                "over": over,
                "text": text,
                "source": "gemini",
            },
        )


async def commentate_key_ball(mid: int, ball_seq: int):
    if not _want_ai_commentary(mid):
        return
    with Session() as db:
        ball = db.scalar(select(Ball).where(Ball.match_id == mid, Ball.seq == ball_seq))
        if not ball or not (ball.wicket or ball.bat_runs in (4, 6)):
            return
        pmap = player_names(db, [ball.striker_id, ball.bowler_id])
        faced = db.scalars(
            select(Ball).where(Ball.innings_id == ball.innings_id, Ball.striker_id == ball.striker_id, Ball.seq <= ball_seq)
        ).all()
        data = {
            "innings": ball.innings_number,
            "over": ball.over,
            "batter": pmap.get(ball.striker_id),
            "bowler": pmap.get(ball.bowler_id),
            "runs_off_this_ball": ball.bat_runs,
            "batter_total_runs_in_innings": sum(b.bat_runs for b in faced),
            "balls_batter_has_faced_in_innings": sum(b.extra_type != "wide" for b in faced),
            "extra_type": ball.extra_type,
            "wicket": ball.wicket,
        }
    text = await ai.gemini(
        ai.RULE
        + ai.COMMENTARY
        + "Write one punchy cricket commentary line (max 22 words) reacting to this key delivery. "
        f"DATA: {json.dumps(data)}"
    )
    if text:
        with Session() as db:
            ball = db.scalar(select(Ball).where(Ball.match_id == mid, Ball.seq == ball_seq))
            if ball:
                ball.ai_commentary = text
                db.commit()
        publish(mid, {"type": "ball_ai_commentary", "seq": ball_seq, "text": text})


def _step(mid: int):
    """Bowl one ball and build its broadcast payload. Returns None once the match is over."""
    with Session() as db:
        result = bowl(db, mid)
        if result is None:
            if db.get(Match, mid).status == "completed":
                return None
            raise SQLAlchemyError("delivery was not persisted")  # seq collision: retry
        ball, _, over_done, transition = result
        pmap = player_names(db, [ball.striker_id, ball.bowler_id])
        return ball, ball_dict(ball, pmap), build_match_summary(db, db.get(Match, mid)), over_done, transition


async def _bowl_match(mid: int, background: set[asyncio.Task]):
    def spawn(coro):
        t = asyncio.create_task(coro)
        background.add(t)
        t.add_done_callback(background.discard)

    loop = asyncio.get_running_loop()
    failures = 0
    while True:
        # Deadline-based pacing: processing time never stretches the gap between balls.
        deadline = loop.time() + SIM_INTERVAL
        try:
            async with get_lock(mid):
                step = _step(mid)
            failures = 0
        except SQLAlchemyError as exc:
            failures += 1
            logger.warning("Simulator step failed for match %s (%s); retrying", mid, type(exc).__name__)
            await asyncio.sleep(min(30, SIM_INTERVAL * failures))
            continue
        if step is None:
            return
        ball, payload, match_summary, over_done, transition = step
        publish(mid, {"type": "ball", "ball": payload, "score": match_summary["score"], "match": match_summary})
        if over_done:
            publish(mid, {"type": "over_complete", "innings": ball.innings_number, "over": ball.over})
            spawn(commentate_over(mid, ball.innings_number, ball.over))
        if transition:
            publish(mid, {"type": "innings_transition", "transition": transition})
        if ball.wicket:
            push.wake()
        if ball.wicket or ball.bat_runs in (4, 6):
            spawn(commentate_key_ball(mid, ball.seq))
        if transition and transition.get("completed"):
            return
        await asyncio.sleep(max(0, deadline - loop.time()))


async def run(mid: int):
    background: set[asyncio.Task] = set()
    try:
        await _bowl_match(mid, background)
        if background:
            await asyncio.gather(*background, return_exceptions=True)
        with Session() as db:
            is_current_demo = demo_match_id(db) == mid
        if is_current_demo:
            await asyncio.sleep(DEMO_BREAK)
            with Session() as db:
                next_id = create_next_demo(db)
            start(next_id)
            publish(mid, {"type": "match_rollover", "match_id": next_id})
    except asyncio.CancelledError:
        for t in list(background):
            t.cancel()
        raise
    except Exception:
        logger.exception("Simulator for match %s stopped unexpectedly", mid)
        raise


def start(mid: int):
    if not is_running(mid):
        tasks[mid] = asyncio.create_task(run(mid))


def start_demo() -> int:
    """Resume the current demo match, or open the next one if it has finished."""
    with Session() as db:
        mid = demo_match_id(db)
        if mid is None or db.get(Match, mid).status == "completed":
            mid = create_next_demo(db)
    start(mid)
    return mid


def pause(mid: int) -> bool:
    t = tasks.get(mid)
    if t and not t.done():
        t.cancel()
        return True
    return False


def _at_the_crease(db, m: Match, inns: list[Innings], all_balls: list[Ball]):
    """Current pair and bowler, derived from the latest innings' ball records."""
    if not inns:
        return [], None
    inn = inns[-1]
    balls = [b for b in all_balls if b.innings_id == inn.id]
    s = logic.state(balls, overs_limit=m.overs_limit or 20, target=inn.target)
    bat_sq = squad(db, inn.batting_team_id)
    bowl_sq = squad(db, _bowling_team_id(m, inn.batting_team_id))
    card = logic.build_scorecard(balls, bat_sq, bowl_sq, {})
    bat_map = {x["player_id"]: x for x in card["batting"]}
    bowl_map = {x["player_id"]: x for x in card["bowling"]}

    batsmen = []
    pair = {"striker": s["striker"], "non_striker": s["non_striker"]}
    if pair["striker"] == pair["non_striker"]:
        pair.pop("non_striker")  # all out: only one batter is left
    for role, idx in pair.items():
        if idx < len(bat_sq):
            p = bat_sq[idx]
            st = bat_map.get(p.id, {})
            batsmen.append(
                {
                    "player_id": p.id,
                    "name": p.name,
                    "role": role,
                    **{k: st.get(k, 0) for k in ("runs", "balls", "fours", "sixes")},
                    "strike_rate": st.get("strike_rate", 0.0),
                }
            )
    # Mid-over (and at the end of an innings) show who actually bowled, otherwise who is next.
    if balls and (s["complete"] or s["legal_balls"] % 6 or balls[-1].extra_type):
        bowler = next((p for p in bowl_sq if p.id == balls[-1].bowler_id), None)
    else:
        idx = min(6 + (s["legal_balls"] // 6) % 5, len(bowl_sq) - 1)
        bowler = bowl_sq[idx] if idx >= 0 else None
    if not bowler:
        return batsmen, None
    st = bowl_map.get(bowler.id, {})
    return batsmen, {
        "player_id": bowler.id,
        "name": bowler.name,
        "overs": st.get("overs", "0.0"),
        "runs": st.get("runs", 0),
        "wickets": st.get("wickets", 0),
        "economy": st.get("economy", 0.0),
    }


def build_match_summary(db, m: Match) -> dict:
    team_a = db.get(Team, m.team_a_id)
    team_b = db.get(Team, m.team_b_id)
    inns = get_innings_list(db, m.id)
    all_balls = get_balls(db, m.id)
    overs_limit = m.overs_limit or 20

    innings_scores = []
    for inn in inns:
        iballs = [b for b in all_balls if b.innings_id == inn.id]
        bt = db.get(Team, inn.batting_team_id)
        sc = logic.state(iballs, overs_limit=overs_limit, target=inn.target)
        innings_scores.append(
            {
                "number": inn.number,
                "batting_team": bt.name,
                "batting_team_short": bt.short_name or bt.name[:3].upper(),
                "target": inn.target,
                "score": sc,
            }
        )

    is_demo = demo_match_id(db) == m.id
    current_batsmen, current_bowler = _at_the_crease(db, m, inns, all_balls)
    current_score = (
        innings_scores[-1]["score"]
        if innings_scores
        else logic.state([], overs_limit=overs_limit)
    )
    current_innings = innings_scores[-1]["number"] if innings_scores else 1
    current_batting_team = (
        innings_scores[-1]["batting_team"] if innings_scores else team_a.name
    )

    return {
        "id": m.id,
        "slug": "demo" if is_demo else str(m.id),
        "simulated": True,  # every delivery on this platform comes from the simulator
        "team_a": team_a.name,
        "team_b": team_b.name,
        "team_a_short": team_a.short_name or team_a.name[:3].upper(),
        "team_b_short": team_b.short_name or team_b.name[:3].upper(),
        "status": m.status,
        "title": m.title or f"{team_a.name} vs {team_b.name}",
        "venue": m.venue,
        "format": m.format,
        "overs_limit": overs_limit,
        "result_text": m.result_text,
        "scheduled_at": iso_utc(m.scheduled_at),
        "current_innings": current_innings,
        "batting_team": current_batting_team,
        "innings_scores": innings_scores,
        "total_balls": len(all_balls),
        "simulating": is_running(m.id),
        "score": current_score,
        "current_batsmen": current_batsmen,
        "current_bowler": current_bowler,
    }


def build_match_detail(db, m: Match) -> dict:
    summary = build_match_summary(db, m)
    pmap = player_names(db)
    inns = get_innings_list(db, m.id)
    all_balls = get_balls(db, m.id)
    overs_limit = m.overs_limit or 20

    innings_details = []

    for inn in inns:
        iballs = [b for b in all_balls if b.innings_id == inn.id]
        bt_id = inn.batting_team_id
        bw_id = _bowling_team_id(m, bt_id)
        bt_team = db.get(Team, bt_id)
        bw_team = db.get(Team, bw_id)
        bat_sq = squad(db, bt_id)
        bowl_sq = squad(db, bw_id)
        sc = logic.state(iballs, overs_limit=overs_limit, target=inn.target)
        card = logic.build_scorecard(iballs, bat_sq, bowl_sq, pmap)
        innings_details.append(
            {
                "number": inn.number,
                "batting_team": bt_team.name,
                "batting_team_short": bt_team.short_name or bt_team.name[:3].upper(),
                "bowling_team": bw_team.name,
                "bowling_team_short": bw_team.short_name or bw_team.name[:3].upper(),
                "target": inn.target,
                "score": sc,
                **card,
            }
        )

    over_comms = db.scalars(
        select(OverCommentary)
        .where(OverCommentary.match_id == m.id)
        .order_by(OverCommentary.innings_number.desc(), OverCommentary.over.desc())
    ).all()

    return {
        **summary,
        "innings": innings_details,
        "over_commentaries": [
            {
                "id": oc.id,
                "innings": oc.innings_number,
                "over": oc.over,
                "text": oc.text,
                "source": oc.source,
                "created_at": iso_utc(oc.created_at),
            }
            for oc in over_comms
        ],
        "recent_balls": [ball_dict(b, pmap) for b in all_balls[-12:]],
        "ai_configured": ai.is_configured(),
    }
