"""
旅程の変更の記録

1回の変更ごとに、変更する前の旅程を1件残す。取り消しと、同じ依頼が2回届いたときの判定に使う。
"""
from sqlalchemy import Column, String, Integer, DateTime, JSON, ForeignKey, UniqueConstraint
from sqlalchemy.sql import func
from app.utils.database import Base
import uuid


class PlanRevision(Base):
    """旅程の変更の記録テーブル"""
    __tablename__ = "plan_revisions"
    __table_args__ = (
        UniqueConstraint("plan_id", "revision", name="uq_plan_revisions_revision"),
        UniqueConstraint("plan_id", "request_id", name="uq_plan_revisions_request"),
    )

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    plan_id = Column(String, ForeignKey("plans.id", ondelete="CASCADE"), nullable=False, index=True)
    revision = Column(Integer, nullable=False)       # この変更でできた版
    base_revision = Column(Integer, nullable=False)  # 変更する前の版
    kind = Column(String, nullable=False)            # 'changes'（変更API）|'save'（今の画面の保存）|'restore'（取り消し）
    request_id = Column(String, nullable=True)       # 依頼の番号。同じ番号は1回だけ反映する
    request_hash = Column(String, nullable=True)     # 依頼の中身。番号の使い回しを見分ける
    spots_before = Column(JSON, nullable=False)
    days_before = Column(Integer, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
