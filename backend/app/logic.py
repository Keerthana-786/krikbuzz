"""Pure cricket rules. All scores, stats, and results derive from ball records."""
ORDER = ["0-5", "6-10", "11+"]


def bucket(runs: int) -> str:
    return ORDER[0 if runs <= 5 else 1 if runs <= 10 else 2]


def points(choice: str, runs: int) -> int:
    gap = abs(ORDER.index(choice) - ORDER.index(bucket(runs)))
    return {0: 10, 1: 3}.get(gap, 0)


def ball_label(b) -> str:
    if b.wicket:
        return "W"
    if b.extra_type == "wide":
        return f"{b.bat_runs + b.extra_runs}wd" if b.bat_runs else "wd"
    if b.extra_type == "noball":
        return f"{b.bat_runs}nb" if b.bat_runs else "nb"
    return str(b.bat_runs)


def state(balls, overs_limit: int = 20, target: int | None = None):
    runs = wickets = legal = extras = fours = sixes = 0
    striker, other = 0, 1  # batting-order positions
    for b in balls:
        runs += b.bat_runs + b.extra_runs
        extras += b.extra_runs
        if b.bat_runs == 4:
            fours += 1
        elif b.bat_runs == 6:
            sixes += 1
        is_legal = b.extra_type is None
        if b.wicket:
            wickets += 1
            striker = min(wickets + 1, 10)
        # runs physically run: bat runs (the 1 wide/no-ball penalty is not run)
        if b.bat_runs % 2:
            striker, other = other, striker
        if is_legal:
            legal += 1
            if legal % 6 == 0:
                striker, other = other, striker

    max_legal = overs_limit * 6
    target_reached = target is not None and runs >= target
    complete = target_reached or legal >= max_legal or wickets >= 10
    balls_remaining = max(0, max_legal - legal)
    required_runs = max(0, target - runs) if target is not None else None
    required_run_rate = (
        round(required_runs * 6 / balls_remaining, 2)
        if target is not None and balls_remaining > 0 and required_runs > 0
        else (0.0 if target is not None and required_runs == 0 else None)
    )
    return {
        "runs": runs,
        "wickets": wickets,
        "legal_balls": legal,
        "overs": f"{legal // 6}.{legal % 6}",
        "run_rate": round(runs * 6 / legal, 2) if legal else 0.0,
        "striker": striker,
        "non_striker": other,
        "complete": complete,
        "extras": extras,
        "fours": fours,
        "sixes": sixes,
        "target": target,
        "target_reached": target_reached,
        "required_runs": required_runs,
        "required_run_rate": required_run_rate,
        "balls_remaining": balls_remaining,
    }


def build_scorecard(balls, batting_squad, bowling_squad, player_map: dict[int, str]):
    bat_stats = {
        p.id: {
            "player_id": p.id,
            "name": p.name,
            "role": p.role,
            "runs": 0,
            "balls": 0,
            "fours": 0,
            "sixes": 0,
            "out": False,
            "batted": False,
        }
        for p in batting_squad
    }
    bowl_stats = {
        p.id: {
            "player_id": p.id,
            "name": p.name,
            "legal_balls": 0,
            "runs": 0,
            "wickets": 0,
            "wides": 0,
            "noballs": 0,
            "bowled": False,
        }
        for p in bowling_squad
    }
    extras = {"total": 0, "wides": 0, "noballs": 0}
    fow = []
    overs_map: dict[int, dict] = {}
    # Balls record only the striker, so replay the same order rules as state() for the pair.
    names = [p.name for p in batting_squad]
    striker, other = 0, 1
    partnerships = []
    stand = {"runs": 0, "balls": 0}

    def close_stand(unbroken: bool):
        partnerships.append(
            {
                "wicket": running_wkts + 1 if unbroken else running_wkts,
                "batters": [names[i] for i in sorted({striker, other}) if i < len(names)],
                **stand,
                "unbroken": unbroken,
            }
        )

    running_runs = 0
    running_wkts = 0
    running_legal = 0

    for b in balls:
        total_b = b.bat_runs + b.extra_runs
        running_runs += total_b
        extras["total"] += b.extra_runs
        if b.extra_type == "wide":
            extras["wides"] += b.extra_runs
        elif b.extra_type == "noball":
            extras["noballs"] += b.extra_runs

        is_legal = b.extra_type is None
        if is_legal:
            running_legal += 1

        if b.striker_id in bat_stats:
            bs = bat_stats[b.striker_id]
            bs["batted"] = True
            bs["runs"] += b.bat_runs
            if b.extra_type != "wide":
                bs["balls"] += 1
            if b.bat_runs == 4:
                bs["fours"] += 1
            elif b.bat_runs == 6:
                bs["sixes"] += 1
            if b.wicket:
                bs["out"] = True

        if b.bowler_id in bowl_stats:
            bws = bowl_stats[b.bowler_id]
            bws["bowled"] = True
            bws["runs"] += total_b
            if is_legal:
                bws["legal_balls"] += 1
            if b.extra_type == "wide":
                bws["wides"] += 1
            elif b.extra_type == "noball":
                bws["noballs"] += 1
            if b.wicket:
                bws["wickets"] += 1

        stand["runs"] += total_b
        if b.extra_type != "wide":
            stand["balls"] += 1

        if b.wicket:
            running_wkts += 1
            close_stand(unbroken=False)
            stand = {"runs": 0, "balls": 0}
            striker = min(running_wkts + 1, 10)
            fow.append(
                {
                    "wicket": running_wkts,
                    "runs": running_runs,
                    "over": f"{running_legal // 6}.{running_legal % 6}",
                    "batter": player_map.get(b.striker_id, f"Player {b.striker_id}"),
                }
            )

        if b.bat_runs % 2:
            striker, other = other, striker
        if is_legal and running_legal % 6 == 0:
            striker, other = other, striker

        ov = overs_map.setdefault(
            b.over,
            {
                "over": b.over,
                "runs": 0,
                "wickets": 0,
                "legal_balls": 0,
                "deliveries": [],
                "complete": False,
            },
        )
        ov["runs"] += total_b
        if b.wicket:
            ov["wickets"] += 1
        if is_legal:
            ov["legal_balls"] += 1
        ov["deliveries"].append(ball_label(b))
        if ov["legal_balls"] >= 6:
            ov["complete"] = True
        ov["cumulative_runs"] = running_runs
        ov["cumulative_wickets"] = running_wkts
        ov["run_rate"] = round(running_runs * 6 / running_legal, 2) if running_legal else 0.0

    if balls and running_wkts < 10 and stand["balls"] + stand["runs"] > 0:
        close_stand(unbroken=True)

    batting = []
    for p in batting_squad:
        bs = bat_stats[p.id]
        if bs["batted"]:
            sr = round(bs["runs"] * 100 / bs["balls"], 1) if bs["balls"] else 0.0
            batting.append(
                {
                    "player_id": bs["player_id"],
                    "name": bs["name"],
                    "role": bs["role"],
                    "runs": bs["runs"],
                    "balls": bs["balls"],
                    "fours": bs["fours"],
                    "sixes": bs["sixes"],
                    "strike_rate": sr,
                    "out": bs["out"],
                    "status": "out" if bs["out"] else "not out",
                }
            )

    bowling = []
    for p in bowling_squad:
        bws = bowl_stats[p.id]
        if bws["bowled"]:
            lb = bws["legal_balls"]
            econ = round(bws["runs"] * 6 / lb, 2) if lb else 0.0
            bowling.append(
                {
                    "player_id": bws["player_id"],
                    "name": bws["name"],
                    "overs": f"{lb // 6}.{lb % 6}",
                    "legal_balls": lb,
                    "runs": bws["runs"],
                    "wickets": bws["wickets"],
                    "wides": bws["wides"],
                    "noballs": bws["noballs"],
                    "economy": econ,
                }
            )

    overs_breakdown = []
    for ov_num in sorted(overs_map):
        ov = overs_map[ov_num]
        overs_breakdown.append({**ov, "bucket": bucket(ov["runs"])})

    return {
        "batting": batting,
        "bowling": bowling,
        "extras": extras,
        "fall_of_wickets": fow,
        "overs_breakdown": overs_breakdown,
        "partnerships": partnerships,
    }


def match_result(inn1_team: str, inn2_team: str, inn1_state: dict, inn2_state: dict) -> str:
    r1, r2 = inn1_state["runs"], inn2_state["runs"]
    if r2 > r1:
        wkts_left = max(0, 10 - inn2_state["wickets"])
        return f"{inn2_team} won by {wkts_left} wicket{'s' if wkts_left != 1 else ''}"
    if r1 > r2:
        diff = r1 - r2
        return f"{inn1_team} won by {diff} run{'s' if diff != 1 else ''}"
    return "Match tied"
