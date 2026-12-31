"""
旅程API（版つきの読み込み、変更案、反映、取り消し）

DBと経路サービスを同期で呼ぶため、エンドポイントは async にしない（FastAPI がスレッドで動かす）。
"""
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.dependencies import get_current_user
from app.models.plan import Plan
from app.models.user import User
from app.schemas.itinerary import CommitRequest, PreviewRequest, RestoreRequest
from app.services import itinerary_service
from app.services.itinerary_engine import ItineraryError
from app.services.plan_service import get_plan
from app.utils.database import get_db

router = APIRouter(prefix="/api/plans/{plan_id}/itinerary", tags=["itineraries"])


def owned_plan(
    plan_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Plan:
    """本人のプランだけを返す。他の人のプランは、無い場合と同じ404にする"""
    plan = get_plan(db, plan_id, current_user.id)
    if not plan:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="プランが見つかりません")
    return plan


def _run(action):
    try:
        return action()
    except ItineraryError as error:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(error))
    except itinerary_service.StaleRevision as error:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail={
            "code": "stale_revision",
            "message": "旅程がほかの画面で変わっています。最新の旅程を読み込んでから、もう一度お試しください",
            "current_revision": error.current,
        })
    except itinerary_service.RequestReused:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail={
            "code": "request_id_reused",
            "message": "同じ依頼の番号が、違う内容で使われています",
        })
    except itinerary_service.RevisionNotKept:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="戻したい版は残っていません")


@router.get("")
def read_itinerary(plan: Plan = Depends(owned_plan)):
    """今の旅程と版"""
    return itinerary_service.describe(plan)


@router.post("/preview")
def preview_changes(body: PreviewRequest, plan: Plan = Depends(owned_plan), db: Session = Depends(get_db)):
    """変更案。何も保存しない"""
    return _run(lambda: itinerary_service.preview(
        db, plan, body.base_revision, body.change_list(), body.all_days
    ))


@router.post("/changes")
def commit_changes(body: CommitRequest, plan: Plan = Depends(owned_plan), db: Session = Depends(get_db)):
    """変更を反映する。同じ request_id は何度送っても1回だけ反映する"""
    return _run(lambda: itinerary_service.commit(
        db, plan, body.base_revision, body.change_list(), body.request_id
    ))


@router.get("/revisions")
def read_revisions(plan: Plan = Depends(owned_plan), db: Session = Depends(get_db)):
    """取り消しで戻せる版"""
    return {"revision": plan.revision, "revisions": itinerary_service.list_revisions(db, plan)}


@router.post("/restore")
def restore_revision(body: RestoreRequest, plan: Plan = Depends(owned_plan), db: Session = Depends(get_db)):
    """前の版に戻す"""
    return _run(lambda: itinerary_service.restore(
        db, plan, body.base_revision, body.to_revision, body.request_id
    ))
