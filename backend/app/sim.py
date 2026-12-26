import asyncio
import os
import random
import time
from collections import defaultdict, deque
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from . import ai, logic
from .core import Session
from .models import Ball, Innings, Match, OverCommentary, Player, Prediction, Team, iso_utc

subscribers: dict[int, set[asyncio.Queue]] = defaultdict(set)  # match_id -> queues
tasks: dict[int, asyncio.Task] = {}
_locks: dict[int, asyncio.Lock] = {}
_rate_buckets: dict[int, deque[float]] = defaultdict(deque)

RATE_LIMIT_MAX = int(os.getenv("CHAT_RATE_LIMIT_MAX", "5"))
RATE_LIMIT_WINDOW = float(os.getenv("CHAT_RATE_LIMIT_WINDOW", "10"))
SIM_INTERVAL = float(os.getenv("SIM_INTERVAL_SECONDS", "2.5"))


def get_lock(mid: int) -> asyncio.Lock:
    if mid not in _locks:
        _locks[mid] = asyncio.Lock()
    return _locks[mid]


def publish(mid: int, event: dict):
    for q in list(subscribers[mid]):
        try:
            q.put_nowait(event)
        except asyncio.QueueFull:
            pass


def check_rate_limit(user_id: int, limit: int = RATE_LIMIT_MAX, window: float = RATE_LIMIT_WINDOW) -> tuple[bool, float]:
    """Sliding window rate limit: returns (allowed, retry_after_seconds)."""
    now_ts = time.monotonic()
    dq = _rate_buckets[user_id]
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
        what = f"{extra.upper()}, {runs + extra_runs} run(s)"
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


async def commentate_over(mid: int, innings_number: int, over: int):
    if not ai.is_configured():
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
        + "Write exactly two crisp, energetic sentences of cricket broadcast commentary summarizing this over. "
        f"Reference only players and events in DATA.\nDATA: {summary_data}"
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
    if not ai.is_configured():
        return
    with Session() as db:
        ball = db.scalar(select(Ball).where(Ball.match_id == mid, Ball.seq == ball_seq))
        if not ball or not (ball.wicket or ball.bat_runs in (4, 6)):
            return
        pmap = player_names(db, [ball.striker_id, ball.bowler_id])
        data = {
            "innings": ball.innings_number,
            "over": ball.over,
            "batter": pmap.get(ball.striker_id),
            "bowler": pmap.get(ball.bowler_id),
            "runs": ball.bat_runs,
            "extra_type": ball.extra_type,
            "wicket": ball.wicket,
        }
    text = await ai.gemini(
        ai.RULE
        + "Write one punchy cricket commentary line (max 22 words) reacting to this key delivery. "
        f"DATA: {data}"
    )
    if text:
        with Session() as db:
            ball = db.scalar(select(Ball).where(Ball.match_id == mid, Ball.seq == ball_seq))
            if ball:
                ball.ai_commentary = text
                db.commit()
        publish(mid, {"type": "ball_ai_commentary", "seq": ball_seq, "text": text})


async def run(mid: int):
    background: set[asyncio.Task] = set()
    lock = get_lock(mid)
    try:
        while True:
            async with lock:
                with Session() as db:
                    result = bowl(db, mid)
                    if result:
                        ball, score, over_done, transition = result
                        pmap = player_names(db, [ball.striker_id, ball.bowler_id])
                        b_payload = ball_dict(ball, pmap)
                        match_obj = db.get(Match, mid)
                        match_summary = build_match_summary(db, match_obj)
                    else:
                        b_payload = match_summary = None
            if not result:
                break
            ball, score, over_done, transition = result
            publish(
                mid,
                {
                    "type": "ball",
                    "ball": b_payload,
                    "score": match_summary["score"],
                    "match": match_summary,
                },
            )
            if transition:
                publish(mid, {"type": "innings_transition", "transition": transition})
            if ball.wicket or ball.bat_runs in (4, 6):
                t_ball = asyncio.create_task(commentate_key_ball(mid, ball.seq))
                background.add(t_ball)
                t_ball.add_done_callback(background.discard)
            if over_done:
                t_over = asyncio.create_task(commentate_over(mid, ball.innings_number, ball.over))
                background.add(t_over)
                t_over.add_done_callback(background.discard)
            if transition and transition.get("completed"):
                break
            await asyncio.sleep(SIM_INTERVAL)
        if background:
            await asyncio.gather(*background, return_exceptions=True)
    except asyncio.CancelledError:
        for t in list(background):
            t.cancel()
        raise


def start(mid: int):
    if not is_running(mid):
        tasks[mid] = asyncio.create_task(run(mid))


def pause(mid: int) -> bool:
    t = tasks.get(mid)
    if t and not t.done():
        t.cancel()
        return True
    return False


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
        "slug": "demo" if m.id == 1 else str(m.id),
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
    }


def build_match_detail(db, m: Match) -> dict:
    summary = build_match_summary(db, m)
    pmap = player_names(db)
    inns = get_innings_list(db, m.id)
    all_balls = get_balls(db, m.id)
    overs_limit = m.overs_limit or 20

    innings_details = []
    current_batsmen = []
    current_bowler = None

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

    if innings_details and inns:
        latest_inn = inns[-1]
        latest_d = innings_details[-1]
        latest_s = latest_d["score"]
        bat_sq = squad(db, latest_inn.batting_team_id)
        bowl_sq = squad(db, _bowling_team_id(m, latest_inn.batting_team_id))
        bat_map = {x["player_id"]: x for x in latest_d["batting"]}
        bowl_map = {x["player_id"]: x for x in latest_d["bowling"]}

        for role_label, idx in (("striker", latest_s["striker"]), ("non_striker", latest_s["non_striker"])):
            if 0 <= idx < len(bat_sq):
                p = bat_sq[idx]
                st = bat_map.get(p.id, {"runs": 0, "balls": 0, "fours": 0, "sixes": 0, "strike_rate": 0.0, "out": False})
                current_batsmen.append(
                    {
                        "player_id": p.id,
                        "name": p.name,
                        "role": role_label,
                        "runs": st["runs"],
                        "balls": st["balls"],
                        "fours": st["fours"],
                        "sixes": st["sixes"],
                        "strike_rate": st["strike_rate"],
                    }
                )
        next_over = latest_s["legal_balls"] // 6 + 1
        b_idx = min(6 + (next_over - 1) % 5, len(bowl_sq) - 1)
        if 0 <= b_idx < len(bowl_sq):
            bp = bowl_sq[b_idx]
            bst = bowl_map.get(bp.id, {"overs": "0.0", "runs": 0, "wickets": 0, "economy": 0.0})
            current_bowler = {
                "player_id": bp.id,
                "name": bp.name,
                "overs": bst["overs"],
                "runs": bst["runs"],
                "wickets": bst["wickets"],
                "economy": bst["economy"],
            }

    over_comms = db.scalars(
        select(OverCommentary)
        .where(OverCommentary.match_id == m.id)
        .order_by(OverCommentary.innings_number.desc(), OverCommentary.over.desc())
    ).all()

    return {
        **summary,
        "innings": innings_details,
        "current_batsmen": current_batsmen,
        "current_bowler": current_bowler,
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
