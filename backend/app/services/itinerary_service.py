"""
旅程の読み込み、変更案、反映、取り消し（計算は itinerary_engine）

旅程の中身（plans.spots と plans.days）を書き換えるときは、必ず save_itinerary を通す。
版番号が進み、前の版が残り、古い版からの保存は止まる。
"""
import hashlib
import json
import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy import update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.plan import Plan
from app.models.plan_revision import PlanRevision
from app.models.spot import Spot
from app.services import itinerary_engine as engine
from app.utils.route_service import get_route_info_batch

# 取り消しのために残す版の数（1件は最大で数十KB）
KEPT_REVISIONS = 10
WALK_METERS_PER_MINUTE = 80
MAX_WALK_MINUTES = 60


class StaleRevision(Exception):
    """見ていた版が古い"""

    def __init__(self, current: Optional[int]):
        super().__init__(current)
        self.current = current


class RequestReused(Exception):
    """同じ依頼の番号が、違う中身で送られた"""


class RevisionNotKept(Exception):
    """戻したい版が残っていない"""


# ---------------------------------------------------------------- 読み込み

def load(plan: Plan) -> engine.Days:
    # 一度も新しい形で保存していないプランは、配列の順ではなく時刻が順番を表す
    return engine.load_days(plan.spots, sort_by_time=(plan.revision or 1) <= 1)


def describe(plan: Plan) -> Dict[str, Any]:
    return {
        "plan_id": plan.id,
        "revision": plan.revision,
        "title": plan.title,
        "area": plan.area,
        "days": engine.compute_schedule(load(plan), plan.days),
    }


# ---------------------------------------------------------------- 変更案と反映

def preview(
    db: Session, plan: Plan, base_revision: int, changes: List[Dict[str, Any]], all_days: bool = False
) -> Dict[str, Any]:
    """何も保存せずに、変更後の旅程と前後の違いを返す。all_days なら、変わらない日も days に入れる"""
    _check_revision(plan, base_revision)
    _, result = _apply(db, plan, changes, all_days)
    return {"plan_id": plan.id, "base_revision": base_revision, **result}


def commit(
    db: Session, plan: Plan, base_revision: int, changes: List[Dict[str, Any]], request_id: str
) -> Dict[str, Any]:
    digest = _digest({"base": base_revision, "changes": changes})
    done = _already_done(db, plan, request_id, digest)
    if done:
        return done
    _check_revision(plan, base_revision)
    spots, result = _apply(db, plan, changes)
    if result["visits"]:
        try:
            save_itinerary(
                db, plan, base_revision, spots, kind="changes", request_id=request_id, request_hash=digest
            )
        except StaleRevision:
            # 同じ依頼がほぼ同時に2回届いたときは、先に終わったほうの結果を返す
            done = _already_done(db, plan, request_id, digest)
            if done:
                return done
            raise
    return {"plan_id": plan.id, "revision": plan.revision, "already_applied": False, **result}


def restore(db: Session, plan: Plan, base_revision: int, to_revision: int, request_id: str) -> Dict[str, Any]:
    """前の版の内容に戻す。履歴は消さず、戻した内容を新しい版として保存する"""
    digest = _digest({"base": base_revision, "restore": to_revision})
    done = _already_done(db, plan, request_id, digest)
    if done:
        return done
    _check_revision(plan, base_revision)
    record = db.query(PlanRevision).filter(
        PlanRevision.plan_id == plan.id, PlanRevision.base_revision == to_revision
    ).first()
    if not record:
        raise RevisionNotKept()
    before = engine.compute_schedule(load(plan), plan.days)
    # 版1は時刻が順番を表すので、配列の順に直してから保存する
    days = engine.load_days(record.spots_before, sort_by_time=to_revision <= 1)
    spots = [visit for visits in days.values() for visit in visits]
    save_itinerary(
        db, plan, base_revision, spots, days=record.days_before,
        kind="restore", request_id=request_id, request_hash=digest,
    )
    after = engine.compute_schedule(load(plan), plan.days)
    return {
        "plan_id": plan.id, "revision": plan.revision, "already_applied": False,
        **engine.diff_schedules(before, after), "days": after,
    }


def list_revisions(db: Session, plan: Plan) -> List[Dict[str, Any]]:
    """戻せる版（新しい順）"""
    records = db.query(
        PlanRevision.base_revision, PlanRevision.revision, PlanRevision.kind, PlanRevision.created_at
    ).filter(PlanRevision.plan_id == plan.id).order_by(PlanRevision.revision.desc()).all()
    return [
        {"to_revision": r.base_revision, "replaced_by": r.revision, "kind": r.kind, "replaced_at": r.created_at}
        for r in records
    ]


def _check_revision(plan: Plan, base_revision: int) -> None:
    if plan.revision != base_revision:
        raise StaleRevision(plan.revision)


def _digest(body: Dict[str, Any]) -> str:
    return hashlib.sha256(json.dumps(body, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def _already_done(db: Session, plan: Plan, request_id: str, digest: str) -> Optional[Dict[str, Any]]:
    record = db.query(PlanRevision).filter(
        PlanRevision.plan_id == plan.id, PlanRevision.request_id == request_id
    ).first()
    if not record:
        return None
    if record.request_hash != digest:
        raise RequestReused()
    db.refresh(plan)
    return {
        "plan_id": plan.id, "revision": record.revision, "already_applied": True,
        "current_revision": plan.revision, "counts": [], "visits": [],
        "days": engine.compute_schedule(load(plan), plan.days),
    }


def _apply(
    db: Session, plan: Plan, changes: List[Dict[str, Any]], all_days: bool = False
) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
    before = load(plan)
    after = engine.apply_changes(before, changes, plan.days, lambda spot_id: _new_visit(db, plan, spot_id), resolve_legs)
    schedule_before = engine.compute_schedule(before, plan.days)
    schedule_after = engine.compute_schedule(after, plan.days)
    diff = engine.diff_schedules(schedule_before, schedule_after)
    touched = {day for visit in diff["visits"] for day in visit["day"] if day}
    return engine.dump_days(after), {**diff, "days": [d for d in schedule_after if all_days or d["day"] in touched]}


def _new_visit(db: Session, plan: Plan, spot_id: str) -> engine.Visit:
    from app.services.spot_service import _apply_public_visibility_filter

    spot = _apply_public_visibility_filter(db.query(Spot)).filter(Spot.id == spot_id).first()
    if not spot:
        raise engine.ItineraryError("足そうとした場所が見つかりません")
    return {
        "id": str(uuid.uuid4()),
        "spotId": spot.id,
        "spot": {
            "id": spot.id,
            "name": spot.name,
            "description": spot.description or "",
            "area": spot.area or plan.area,
            "category": spot.category or "Culture",
            "durationMinutes": spot.duration_minutes or engine.DEFAULT_STAY,
            "rating": spot.rating,
            "source": spot.source,
            "image": spot.image or "",
            "price": spot.price,
            "tags": spot.tags or [],
            "location": {"lat": spot.latitude or 0.0, "lng": spot.longitude or 0.0},
        },
        "isMustVisit": False,
    }


def resolve_legs(pairs: List[Tuple[engine.Visit, engine.Visit]]) -> List[Tuple[Optional[int], str]]:
    """新しく隣り合った区間の移動時間を調べる。確かめられない区間は未確認のまま返す

    経路サービスは道路しか知らない。車は所要時間、徒歩は道のりから出す。
    電車とバスは時刻表が無いので、未確認にする。
    """
    results: List[Tuple[Optional[int], str]] = [(None, "unknown")] * len(pairs)
    requests, targets = [], []
    for index, (origin, destination) in enumerate(pairs):
        points = [_point(origin), _point(destination)]
        if origin.get("transportMode") in ("walk", "car") and all(points):
            requests.append((points, "driving"))
            targets.append(index)
    for index, route in zip(targets, get_route_info_batch(requests)):
        if not route or route.get("source") == "default":
            continue
        if pairs[index][0]["transportMode"] == "car":
            minutes = round(route["duration_minutes"])
        else:
            minutes = round(route["distance_meters"] / WALK_METERS_PER_MINUTE)
            if minutes > MAX_WALK_MINUTES:
                continue
        results[index] = (minutes, "estimated")
    return results


def _point(visit: engine.Visit) -> Optional[Tuple[float, float]]:
    spot = visit.get("spot")
    location = (spot.get("location") if isinstance(spot, dict) else None) or {}
    lat = location.get("lat") or location.get("latitude")
    lng = location.get("lng") or location.get("longitude")
    return (lat, lng) if lat and lng else None


# ---------------------------------------------------------------- 保存

def save_itinerary(
    db: Session, plan: Plan, base_revision: int, spots: List[Dict[str, Any]], *,
    kind: str, days: Optional[int] = None,
    request_id: Optional[str] = None, request_hash: Optional[str] = None,
) -> None:
    """版が base_revision のままのときだけ書き込み、版を1つ進める

    呼び出し側がまだ commit していない plan の変更（タイトルなど）も、同じトランザクションで保存する。
    """
    plan_id, user_id, new_revision = plan.id, plan.user_id, base_revision + 1
    record = PlanRevision(
        plan_id=plan_id, revision=new_revision, base_revision=base_revision, kind=kind,
        request_id=request_id, request_hash=request_hash,
        spots_before=plan.spots, days_before=plan.days,
    )
    try:
        written = db.execute(
            update(Plan)
            .where(Plan.id == plan_id, Plan.user_id == user_id, Plan.revision == base_revision)
            .values(
                spots=spots, days=plan.days if days is None else days,
                revision=new_revision, updated_at=datetime.now(),
            )
            .execution_options(synchronize_session=False)
        ).rowcount
        if written != 1:
            db.rollback()
            db.refresh(plan)
            raise StaleRevision(plan.revision)
        db.add(record)
        db.flush()
        db.query(PlanRevision).filter(
            PlanRevision.plan_id == plan_id, PlanRevision.revision <= new_revision - KEPT_REVISIONS
        ).delete(synchronize_session=False)
        db.commit()
    except IntegrityError:
        db.rollback()
        db.refresh(plan)
        raise StaleRevision(plan.revision)
    db.refresh(plan)
