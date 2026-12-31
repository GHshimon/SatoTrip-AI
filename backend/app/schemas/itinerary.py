"""
旅程の変更APIのスキーマ
"""
from pydantic import BaseModel, ConfigDict, Field, model_validator
from typing import Annotated, List, Literal, Optional, Union

# 深夜の予定は所属する日のまま "25:30" のように書く
Clock = Annotated[str, Field(pattern=r"^([01][0-9]|2[0-9]):[0-5][0-9]$")]
VisitId = Annotated[str, Field(min_length=1, max_length=100)]
StayMinutes = Annotated[int, Field(ge=5, le=720)]


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class _Placement(_Strict):
    """置く場所。before / after / position のどれか1つ。何も無ければ、その日の最後（宿の前）"""
    day: int = Field(ge=1)
    before_visit_id: Optional[VisitId] = None
    after_visit_id: Optional[VisitId] = None
    position: Optional[Literal["first", "last"]] = None
    start_time: Optional[Clock] = Field(default=None, description="その日の最初の予定になるときだけ使える")

    @model_validator(mode="after")
    def _one_place(self):
        if sum(v is not None for v in (self.before_visit_id, self.after_visit_id, self.position)) > 1:
            raise ValueError("before_visit_id、after_visit_id、position はどれか1つだけ指定してください")
        return self


class MoveChange(_Placement):
    type: Literal["move"]
    visit_id: VisitId


class AddChange(_Placement):
    type: Literal["add"]
    spot_id: VisitId
    stay_minutes: Optional[StayMinutes] = None


class RemoveChange(_Strict):
    type: Literal["remove"]
    visit_id: VisitId


class Activity(_Strict):
    name: str = Field(min_length=1, max_length=60)
    minutes: Optional[int] = Field(default=None, ge=0, le=720, description="分からなければ null")


class SetStayChange(_Strict):
    """滞在と、そこで何をするか。minutes を省くと activities の合計が滞在になる"""
    type: Literal["set_stay"]
    visit_id: VisitId
    minutes: Optional[StayMinutes] = None
    activities: Optional[List[Activity]] = Field(default=None, max_length=20)
    undecided: bool = Field(default=False, description="true なら滞在時間はまだ決めない（minutes、中身のある activities とは一緒に使えない）")
    memo: Optional[str] = Field(default=None, max_length=1000)

    @model_validator(mode="after")
    def _something(self):
        if self.undecided and (self.minutes is not None or self.activities):
            raise ValueError("undecided は、minutes や中身のある activities と一緒に使えません")
        if (self.minutes is None and self.activities is None and not self.undecided
                and "memo" not in self.model_fields_set):
            raise ValueError("minutes、activities、undecided、memo のどれかを指定してください")
        return self


class FixStartChange(_Strict):
    """開始の固定と締切。start_time を null にすると固定を外す"""
    type: Literal["fix_start"]
    visit_id: VisitId
    start_time: Optional[Clock] = None
    fixed: bool = Field(default=True, description="false なら、その日の始まりの時刻として置く（最初の予定だけ）")
    deadline: Optional[Clock] = Field(default=None, description="この時刻までに着く必要がある")

    @model_validator(mode="after")
    def _something(self):
        if not {"start_time", "deadline"} & self.model_fields_set:
            raise ValueError("start_time か deadline を指定してください")
        return self


Change = Annotated[
    Union[MoveChange, AddChange, RemoveChange, SetStayChange, FixStartChange],
    Field(discriminator="type"),
]


class _ChangesRequest(_Strict):
    base_revision: int = Field(ge=1, description="見ている旅程の版")
    changes: List[Change] = Field(min_length=1, max_length=20)

    def change_list(self) -> List[dict]:
        # 「null を指定した」と「指定していない」を区別するため exclude_unset にする
        return [c.model_dump(exclude_unset=True) for c in self.changes]


class PreviewRequest(_ChangesRequest):
    all_days: bool = Field(default=False, description="変わらない日も days に入れる（全日程を並べる画面用）")


class CommitRequest(_ChangesRequest):
    request_id: str = Field(min_length=8, max_length=100, description="依頼の番号。やり直すときは同じ番号を送る")


class RestoreRequest(_Strict):
    base_revision: int = Field(ge=1)
    to_revision: int = Field(ge=1, description="戻したい版")
    request_id: str = Field(min_length=8, max_length=100)
