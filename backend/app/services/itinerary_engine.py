"""
旅程の計算と変更（純粋関数だけ。DBにも外部APIにも触れない）

旅程の時刻は、必ずこのファイルで計算する。ルールは docs/design/ITINERARY_FOUNDATION.md。

- 訪問は、今の plans.spots の1要素（PlanSpot）をそのまま使う。追加の項目はすべて任意で、
  無い場合は従来のプランとして読める。
    fixedStart      開始を固定した予定（startTime が予約などの時刻）
    deadline        この時刻までに着く必要がある（"HH:MM"）
    activities      予定した体験 [{"name": str, "minutes": int | None}]
    memo            メモ
    stayUnknown     滞在時間に未確認の分がある（durationMinutes は分かっている分）
    transportStatus "unknown"（未確認）| "estimated"（経路からの目安）。無ければ入力済みの値
    timeUndecided   その日の開始時刻がまだ決まっていない
    timeUncertain   startTime は今の画面を並べるための仮の時刻
- transportDuration は「この訪問から次の訪問まで」の分数。transportStatus が "unknown" なら仮の値。
- 24時を過ぎた時刻は "25:00" のように書く（所属する日を変えない）。
"""
from copy import deepcopy
from typing import Any, Callable, Dict, List, Optional, Tuple

DEFAULT_DAY_START = 9 * 60
DEFAULT_STAY = 60
DEFAULT_TRAVEL = 20
MAX_STAY = 12 * 60
DAY = 24 * 60

Visit = Dict[str, Any]
Days = Dict[int, List[Visit]]
# (出発する訪問, 着く訪問) のリスト → (分, 状態) のリスト
LegResolver = Callable[[List[Tuple[Visit, Visit]]], List[Tuple[Optional[int], str]]]


class ItineraryError(ValueError):
    """変更の内容が正しくない（利用者に見せる文を持つ）"""


# ---------------------------------------------------------------- 値の読み取り

def parse_time(value: Any) -> Optional[int]:
    """ "HH:MM" を分にする。24時以降（"25:40"）も受け取る。読めなければ None"""
    if not isinstance(value, str):
        return None
    try:
        hours, minutes = value.split(":")[:2]
        total = int(hours) * 60 + int(minutes)
    except ValueError:
        return None
    return total if total >= 0 else None


def format_time(minutes: int) -> str:
    return f"{minutes // 60:02d}:{minutes % 60:02d}"


def _to_minutes(value: Any) -> Optional[int]:
    if isinstance(value, bool) or value is None:
        return None
    try:
        return max(0, int(value))
    except (TypeError, ValueError):
        return None


def visit_id(visit: Visit) -> str:
    return visit.get("id") or visit.get("spotId") or ""


def _spot(visit: Visit) -> Dict[str, Any]:
    spot = visit.get("spot")
    return spot if isinstance(spot, dict) else {}


def _stay(visit: Visit) -> Tuple[int, bool]:
    """(滞在の分数, 確定しているか)"""
    minutes = _to_minutes(_spot(visit).get("durationMinutes"))
    if minutes is None:
        minutes = _to_minutes(visit.get("durationMinutes"))
    if minutes is None:
        return DEFAULT_STAY, False
    return minutes, not visit.get("stayUnknown")


def _travel(visit: Visit) -> Tuple[Optional[int], str]:
    """次の訪問までの (分, 状態)。未確認なら分は None"""
    minutes = _to_minutes(visit.get("transportDuration"))
    status = visit.get("transportStatus") or "set"
    if minutes is None or status == "unknown":
        return None, "unknown"
    return minutes, status


def is_hotel_departure(visit: Visit) -> bool:
    """2日目以降の先頭に置かれる「宿を出発」"""
    return _spot(visit).get("category") == "Hotel" and visit.get("note") == "出発"


def _is_hotel_stay(visit: Visit) -> bool:
    return _spot(visit).get("category") == "Hotel" and visit.get("note") == "宿泊"


# ---------------------------------------------------------------- 読み込みと書き出し

def load_days(spots: Optional[List[Any]], sort_by_time: bool = False) -> Days:
    """保存されている spots を、日ごとの並びにする（元の値は変えない）

    sort_by_time: 旧形式のプランは配列の順ではなく startTime が順番を表すため、時刻で並べる。
    """
    days: Days = {}
    seen: Dict[str, int] = {}
    for raw in spots or []:
        if not isinstance(raw, dict):
            continue
        visit = deepcopy(raw)
        base = visit_id(visit) or "visit"
        seen[base] = seen.get(base, 0) + 1
        # ID が重なる古いデータでも、毎回同じ別名になるようにする
        visit["id"] = base if seen[base] == 1 else f"{base}#{seen[base]}"
        visit["day"] = _to_minutes(visit.get("day")) or 1
        days.setdefault(visit["day"], []).append(visit)
    if sort_by_time:
        for visits in days.values():
            visits.sort(key=lambda v: parse_time(v.get("startTime")) or 0)
    return dict(sorted(days.items()))


def dump_days(days: Days) -> List[Visit]:
    """保存する形にする。startTime に計算後の時刻を入れ、配列の順を訪問の順にする"""
    schedule = compute_schedule(days)
    rows = {row["visit_id"]: row for day in schedule for row in day["visits"]}
    result = []
    for day in sorted(days):
        for visit in days[day]:
            visit = deepcopy(visit)
            row = rows[visit["id"]]
            visit["day"] = day
            visit["startTime"] = row["estimated_start"]
            if row["start"] is None:
                visit["timeUncertain"] = True
            else:
                visit.pop("timeUncertain", None)
            result.append(visit)
    return result


# ---------------------------------------------------------------- 時刻の計算

def compute_schedule(days: Days, total_days: Optional[int] = None) -> List[Dict[str, Any]]:
    """全日程の時刻、遅れ、重なりを計算する

    - 移動や滞在が分からない区間の先は、正確な時刻を出さない（start / arrival / end は None）。
      並べるための仮の時刻は estimated_start にだけ入れる。
    - 固定した予定の開始は動かさない。間に合わない分は issues に出す。
    - 24時を過ぎても訪問は1件のまま。翌日には continued_from を出す。
    """
    last_day = max([total_days or 0, *days.keys()]) if days else (total_days or 0)
    result: List[Dict[str, Any]] = []
    number = 0
    carry: Optional[Dict[str, Any]] = None

    for day in range(1, last_day + 1):
        rows: List[Dict[str, Any]] = []
        visits = days.get(day, [])
        # estimate: 未確認の区間を既定値で埋めた時刻。floor: 分かっている分だけ足した「早くてもこの時刻」
        estimate = DEFAULT_DAY_START
        floor: Optional[int] = None
        certain = True

        for index, visit in enumerate(visits):
            number += 1
            issues: List[Dict[str, Any]] = []
            stored = parse_time(visit.get("startTime"))
            fixed = bool(visit.get("fixedStart")) and stored is not None

            if index == 0:
                estimate = DEFAULT_DAY_START if stored is None else stored
                undecided = not fixed and (bool(visit.get("timeUndecided")) or stored is None)
                certain, floor = not undecided, None if undecided else estimate
                if undecided:
                    issues.append({"type": "start_undecided"})
            else:
                travel, _ = _travel(visits[index - 1])
                if travel is None:
                    certain = False
                estimate += DEFAULT_TRAVEL if travel is None else travel
                if floor is not None:
                    floor += travel or 0

            arrival = estimate if certain else None
            start = estimate

            if fixed:
                start = stored
                issues += _lateness("late_for_fixed_start", stored, arrival, floor)
            deadline = parse_time(visit.get("deadline"))
            if deadline is not None:
                issues += _lateness("late_for_deadline", deadline, arrival, floor)

            if fixed:
                # 遅れて着くなら、出発もその分だけ遅い。着く時刻が未確認でも、固定の時刻から数え直す
                begin = max(stored, estimate if certain else (floor or 0))
                certain, estimate, floor = True, begin, begin
            begin_certain = certain

            if carry and begin_certain and start < carry["until"]:
                issues.append({
                    "type": "overlaps_previous_day",
                    "visit_id": carry["visit_id"],
                    "minutes": carry["until"] - start,
                    "at_least": True,
                })

            stay, stay_known = _stay(visit)
            estimate += stay
            if floor is not None:
                floor += stay
            if not stay_known:
                certain = False

            travel, status = _travel(visit)
            has_next = index < len(visits) - 1
            rows.append({
                "visit_id": visit["id"],
                "number": number,
                "spot_id": visit.get("spotId") or _spot(visit).get("id"),
                "name": _spot(visit).get("name", ""),
                "category": _spot(visit).get("category"),
                "note": visit.get("note"),
                "arrival": None if arrival is None else format_time(arrival),
                "start": format_time(start) if begin_certain else None,
                "end": format_time(estimate) if certain else None,
                "estimated_start": format_time(start),
                "fixed_start": fixed,
                "deadline": visit.get("deadline"),
                "stay_minutes": stay,
                "stay_confirmed": stay_known,
                "activities": visit.get("activities") or [],
                "memo": visit.get("memo"),
                "travel_to_next": {
                    "mode": visit.get("transportMode"),
                    "minutes": travel,
                    "status": status,
                } if has_next else None,
                "issues": issues,
            })

        previous = carry
        carry = None
        if rows and floor is not None and floor > DAY:
            carry = {
                "visit_id": rows[-1]["visit_id"],
                "until": floor - DAY,
                "certain": certain,
            }
        result.append({
            "day": day,
            "continued_from": {
                "visit_id": previous["visit_id"],
                "until": format_time(previous["until"]),
                "at_least": not previous["certain"],
            } if previous else None,
            "visits": rows,
        })
    return result


def _lateness(kind: str, limit: int, arrival: Optional[int], floor: Optional[int]) -> List[Dict[str, Any]]:
    if arrival is not None:
        return [{"type": kind, "minutes": arrival - limit, "at_least": False}] if arrival > limit else []
    if floor is not None and floor > limit:
        return [{"type": kind, "minutes": floor - limit, "at_least": True}]
    return [{"type": "arrival_unconfirmed"}]


# ---------------------------------------------------------------- 変更

def apply_changes(
    days: Days,
    changes: List[Dict[str, Any]],
    total_days: int,
    new_visit: Callable[[str], Visit],
    resolve_legs: Optional[LegResolver] = None,
) -> Days:
    """変更を順に当てた新しい旅程を返す（渡された旅程は変えない）

    隣どうしの組み合わせが変わった区間だけ、移動時間を取り直す。取れなければ未確認にする。
    """
    before = days
    after = deepcopy(days)
    explicit_start: set = set()

    for change in changes:
        kind = change["type"]
        if kind == "add":
            visit = new_visit(change["spot_id"])
            if change.get("stay_minutes") is not None:
                _set_stay_minutes(visit, change["stay_minutes"])
            _place(after, visit, change, total_days, explicit_start)
            continue

        visit = _find(after, change["visit_id"])
        if kind == "move":
            if is_hotel_departure(visit):
                raise ItineraryError("宿の出発は、その日の先頭から動かせません")
            if visit.get("fixedStart") and change["day"] != visit["day"]:
                raise ItineraryError(
                    f"「{_spot(visit).get('name', '')}」は開始を固定しています。別の日へ動かす前に固定を外してください"
                )
            after[visit["day"]].remove(visit)
            _place(after, visit, change, total_days, explicit_start)
        elif kind == "remove":
            after[visit["day"]].remove(visit)
        elif kind == "set_stay":
            _set_stay(visit, change)
        elif kind == "fix_start":
            _fix_start(after, visit, change, explicit_start)
        else:
            raise ItineraryError(f"知らない変更の種類です: {kind}")

    _keep_day_starts(before, after, explicit_start)
    _refresh_legs(before, after, resolve_legs)
    return {day: visits for day, visits in sorted(after.items()) if visits}


def _find(days: Days, wanted: str) -> Visit:
    for visits in days.values():
        for visit in visits:
            if visit["id"] == wanted:
                return visit
    raise ItineraryError("変更する予定が、この旅程に見つかりません")


def _place(days: Days, visit: Visit, change: Dict[str, Any], total_days: int, explicit_start: set) -> None:
    day = change["day"]
    if not 1 <= day <= total_days:
        raise ItineraryError(f"日付は1日目から{total_days}日目の間で選んでください")
    visits = days.setdefault(day, [])
    anchor = change.get("before_visit_id") or change.get("after_visit_id")
    if anchor:
        index = next((i for i, v in enumerate(visits) if v["id"] == anchor), None)
        if index is None:
            raise ItineraryError("置く場所の目印にした予定が、その日にありません")
        if change.get("after_visit_id"):
            index += 1
    elif change.get("position") == "first":
        index = 0
    else:
        # 末尾は、その日の宿に着く前
        index = len(visits)
        if visits and _is_hotel_stay(visits[-1]) and not _is_hotel_stay(visit):
            index -= 1
    if index == 0 and visits and is_hotel_departure(visits[0]):
        index = 1
    visits.insert(index, visit)
    visit["day"] = day
    if change.get("start_time"):
        if visit.get("fixedStart"):
            raise ItineraryError("開始を固定した予定です。時刻を変えるときは fix_start を使ってください")
        if index != 0:
            raise ItineraryError("開始時刻を決められるのは、その日の最初の予定だけです。途中の予定は開始を固定してください")
        visit["startTime"] = change["start_time"]
        visit.pop("timeUndecided", None)
        explicit_start.add(visit["id"])


def _set_stay_minutes(visit: Visit, minutes: int) -> None:
    # 今の画面は spot.durationMinutes を見る
    if not isinstance(visit.get("spot"), dict):
        visit["spot"] = {}
    visit["spot"]["durationMinutes"] = minutes
    if "durationMinutes" in visit:
        visit["durationMinutes"] = minutes
    visit.pop("stayUnknown", None)


def _set_stay(visit: Visit, change: Dict[str, Any]) -> None:
    activities = change.get("activities")
    if activities is not None:
        visit["activities"] = [{"name": a["name"], "minutes": a.get("minutes")} for a in activities]
    if change.get("minutes") is not None:
        _set_stay_minutes(visit, change["minutes"])
    elif change.get("undecided"):
        # 分かっている分が無い。後ろの予定の遅れも、これまでの滞在では数えない
        _set_stay_minutes(visit, 0)
        visit["stayUnknown"] = True
    elif activities:
        total = sum(a.get("minutes") or 0 for a in activities)
        if total > MAX_STAY:
            raise ItineraryError(f"滞在は、合わせて{MAX_STAY // 60}時間までにしてください")
        _set_stay_minutes(visit, total)
        if any(a.get("minutes") is None for a in activities):
            visit["stayUnknown"] = True
    # 体験をすべて外しただけなら、滞在は今のまま（黙って0分にしない）
    if "memo" in change:
        visit["memo"] = change["memo"] or None


def _fix_start(days: Days, visit: Visit, change: Dict[str, Any], explicit_start: set) -> None:
    if "deadline" in change:
        visit["deadline"] = change["deadline"]
    if "start_time" not in change:
        return
    start = change["start_time"]
    if start is None:
        visit.pop("fixedStart", None)
        return
    if change.get("fixed", True):
        visit["fixedStart"] = True
    elif days[visit["day"]][0] is not visit:
        raise ItineraryError("固定しない開始時刻を決められるのは、その日の最初の予定だけです")
    else:
        visit.pop("fixedStart", None)
    visit["startTime"] = start
    visit.pop("timeUndecided", None)
    explicit_start.add(visit["id"])


def _keep_day_starts(before: Days, after: Days, explicit_start: set) -> None:
    """先頭の予定が入れ替わっても、その日の開始時刻を保つ"""
    for day, visits in after.items():
        if not visits:
            continue
        first = visits[0]
        old = before.get(day) or []
        if first.get("fixedStart") or first["id"] in explicit_start:
            continue
        if old and old[0]["id"] == first["id"]:
            continue
        if not old:
            _undecide(first)
        elif not old[0].get("fixedStart"):
            first["startTime"] = old[0].get("startTime")
            if old[0].get("timeUndecided"):
                first["timeUndecided"] = True
            else:
                first.pop("timeUndecided", None)
        elif any(v["id"] == old[0]["id"] for v in visits) or not any(v["id"] == first["id"] for v in old):
            # 固定した予定の前に入れた、または固定した予定と入れ替わった。いつ始めるかは決められない
            _undecide(first)
        elif first.get("timeUncertain"):
            _undecide(first)


def _undecide(visit: Visit) -> None:
    visit["timeUndecided"] = True
    visit["startTime"] = format_time(DEFAULT_DAY_START)


def _refresh_legs(before: Days, after: Days, resolve_legs: Optional[LegResolver]) -> None:
    known = {
        (a["id"], b["id"])
        for visits in before.values()
        for a, b in zip(visits, visits[1:])
    }
    pending: List[Tuple[Visit, Visit]] = []
    for visits in after.values():
        for index, visit in enumerate(visits):
            if index > 0:
                visit.pop("timeUndecided", None)
        for index, (a, b) in enumerate(zip(visits, visits[1:])):
            if (a["id"], b["id"]) in known:
                continue
            if not a.get("transportMode") and index > 0:
                a["transportMode"] = visits[index - 1].get("transportMode")
            pending.append((a, b))
    if not pending:
        return
    legs = resolve_legs(pending) if resolve_legs else [(None, "unknown")] * len(pending)
    for (origin, _), (minutes, status) in zip(pending, legs):
        # 今の画面は分数が入っている前提なので、未確認でも既定値を入れる。正しいかどうかは transportStatus で見る
        origin["transportDuration"] = DEFAULT_TRAVEL if minutes is None else minutes
        if status == "set":
            origin.pop("transportStatus", None)
        else:
            origin["transportStatus"] = status


# ---------------------------------------------------------------- 今の画面からの保存

# 今の画面が知らない項目。送られてこなくても消さない
_KEPT_FIELDS = (
    "fixedStart", "deadline", "activities", "memo", "stayUnknown", "transportStatus", "timeUndecided",
)


def merge_editor_save(stored: Days, incoming: List[Any], stored_raw: Optional[List[Any]] = None) -> Days:
    """今の編集画面が送る「全部の予定」を、保存済みの旅程に重ねる

    - その日の開始時刻は、保存済みの時刻を保つ（以前は必ず9:00に戻っていた）。
    - 並びは今の画面と同じく startTime の順。時刻を変えずに配列の順だけ変えた場合は、配列の順を採る。
    """
    by_id = {v["id"]: v for visits in stored.values() for v in visits}
    raw_index = {visit_id(v): i for i, v in enumerate(stored_raw or []) if isinstance(v, dict)}
    result = load_days(incoming)

    for day, visits in result.items():
        for visit in visits:
            old = by_id.get(visit["id"])
            if not old:
                continue
            for field in _KEPT_FIELDS:
                if field not in visit and field in old:
                    visit[field] = old[field]
            _keep_unconfirmed_travel(visit, old)
            if _stay(visit)[0] != _stay(old)[0]:
                visit.pop("stayUnknown", None)
            if visit.get("fixedStart"):
                visit["startTime"] = old.get("startTime")

        old_day = stored.get(day) or []
        untouched = all(
            v["id"] in by_id and by_id[v["id"]]["day"] == day
            and by_id[v["id"]].get("startTime") == v.get("startTime")
            for v in visits
        )
        if untouched:
            ids = [v["id"] for v in visits]
            if ids == sorted(ids, key=lambda i: raw_index.get(i, 0)):
                canonical = {v["id"]: i for i, v in enumerate(old_day)}
                visits.sort(key=lambda v: canonical[v["id"]])
        else:
            visits.sort(key=lambda v: parse_time(v.get("startTime")) or 0)

        first = visits[0]
        if not first.get("fixedStart"):
            if not old_day:
                first["startTime"] = format_time(DEFAULT_DAY_START)
            elif not old_day[0].get("fixedStart"):
                first["startTime"] = old_day[0].get("startTime") or format_time(DEFAULT_DAY_START)
                if old_day[0].get("timeUndecided"):
                    first["timeUndecided"] = True
        for visit in visits[1:]:
            visit.pop("timeUndecided", None)
    return result


def merge_partial_save(stored: Days, updates: List[Any]) -> Days:
    """予定の一部の項目だけを送る保存（id と、変える項目）"""
    by_id = {u["id"]: u for u in updates if isinstance(u, dict) and u.get("id")}
    result = deepcopy(stored)
    for visits in result.values():
        first_before = visits[0]
        for visit in visits:
            update = by_id.get(visit["id"], {})
            if update.get("durationMinutes") is not None:
                _set_stay_minutes(visit, update["durationMinutes"])
            if update.get("transportDuration") is not None:
                visit["transportDuration"] = update["transportDuration"]
                visit.pop("transportStatus", None)
            if update.get("transportMode") is not None:
                visit["transportMode"] = update["transportMode"]
            if update.get("startTime") is not None and not visit.get("fixedStart"):
                visit["startTime"] = update["startTime"]
                visit.pop("timeUndecided", None)
        if any(by_id.get(v["id"], {}).get("order") is not None for v in visits):
            visits.sort(key=lambda v: _order(by_id.get(v["id"], {})))
        elif any(by_id.get(v["id"], {}).get("startTime") is not None for v in visits):
            visits.sort(key=lambda v: parse_time(v.get("startTime")) or 0)
        first = visits[0]
        if (
            first["id"] != first_before["id"]
            and not first.get("fixedStart")
            and by_id.get(first["id"], {}).get("startTime") is None
        ):
            first["startTime"] = first_before.get("startTime")
    return result


def _order(update: Dict[str, Any]) -> int:
    order = _to_minutes(update.get("order"))
    return 999 if order is None else order


def _keep_unconfirmed_travel(visit: Visit, old: Visit) -> None:
    """移動の分数を本人が書き換えたときだけ、「未確認」と「目安」の印を外す"""
    if _to_minutes(visit.get("transportDuration")) != _to_minutes(old.get("transportDuration")):
        visit.pop("transportStatus", None)


# ---------------------------------------------------------------- 変更の前と後

def diff_schedules(before: List[Dict[str, Any]], after: List[Dict[str, Any]]) -> Dict[str, Any]:
    """変更の前後で変わった予定だけを返す"""
    old = {row["visit_id"]: (d["day"], row) for d in before for row in d["visits"]}
    new = {row["visit_id"]: (d["day"], row) for d in after for row in d["visits"]}
    watched = ("start", "arrival", "end", "stay_minutes", "stay_confirmed", "fixed_start", "deadline",
               "activities", "memo", "travel_to_next", "issues")
    changed = []
    for key in [*old, *(k for k in new if k not in old)]:
        a_day, a = old.get(key, (None, None))
        b_day, b = new.get(key, (None, None))
        if a and b and a_day == b_day and all(a[f] == b[f] for f in watched):
            continue
        changed.append({
            "visit_id": key,
            "name": (b or a)["name"],
            "day": [a_day, b_day],
            "number": [a and a["number"], b and b["number"]],
            "arrival": [a and a["arrival"], b and b["arrival"]],
            "start": [a and a["start"], b and b["start"]],
            "stay_minutes": [a and a["stay_minutes"], b and b["stay_minutes"]],
            "shift_minutes": _shift(a, b) if a_day == b_day else None,
            "new_issues": [i for i in (b["issues"] if b else []) if not a or i not in a["issues"]],
        })
    counts_before = {d["day"]: len(d["visits"]) for d in before}
    counts_after = {d["day"]: len(d["visits"]) for d in after}
    return {
        "counts": [
            {"day": day, "before": counts_before.get(day, 0), "after": counts_after.get(day, 0)}
            for day in sorted({*counts_before, *counts_after})
        ],
        "visits": changed,
    }


def _shift(a: Dict[str, Any], b: Dict[str, Any]) -> Optional[int]:
    first, second = parse_time(a["arrival"]), parse_time(b["arrival"])
    return None if first is None or second is None else second - first
