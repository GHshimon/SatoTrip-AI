"""今の画面と、これまでのプランが壊れないこと"""
import json
from pathlib import Path

import pytest
from sqlalchemy import inspect, text

from app.services import itinerary_engine as engine
from conftest import visit


def spots():
    return [visit("A", 1, "10:00", 60, 20), visit("B", 1, "11:20", 60, 20), visit("C", 1, "12:40", 60, 20)]


@pytest.fixture()
def screen(client, make_user, make_plan):
    user, auth = make_user("mika")
    plan_id = make_plan(user, spots(), days=2)

    class Screen:
        id = plan_id
        owner = user
        headers = auth

        def get(self):
            return client.get(f"/api/plans/{plan_id}", headers=auth).json()

        def put(self, **body):
            return client.put(f"/api/plans/{plan_id}", json=body, headers=auth)

        def times(self):
            return [(s["id"], s["startTime"]) for s in self.get()["spots"]]
    return Screen()


def test_saving_unchanged_keeps_everything(screen):
    before = screen.get()
    after = screen.put(spots=before["spots"], base_revision=before["revision"]).json()
    assert after["spots"] == before["spots"] and after["revision"] == 1


def test_saving_no_longer_resets_the_start_to_nine(screen):
    items = screen.get()["spots"]
    items[0]["spot"]["durationMinutes"] = 90
    saved = screen.put(spots=items)
    assert saved.status_code == 200 and saved.json()["revision"] == 2
    assert screen.times() == [("A", "10:00"), ("B", "11:50"), ("C", "13:10")]


def test_a_changed_day_start_survives_a_save_from_the_edit_mode(screen, client):
    """プラン詳細の「時刻を変える」で決めた始まりが、編集モードの「更新」で消えない"""
    client.post(f"/api/plans/{screen.id}/itinerary/changes", headers=screen.headers, json={
        "base_revision": 1, "request_id": "request-0001",
        "changes": [{"type": "fix_start", "visit_id": "A", "start_time": "08:30", "fixed": False}]})
    a, b, c = screen.get()["spots"]
    assert not a.get("fixedStart")
    screen.put(spots=[b, a, c], base_revision=2)
    assert screen.times() == [("B", "08:30"), ("A", "09:50"), ("C", "11:10")]


def test_dragging(screen):
    """画面は並べ替えると、9:00から数え直した時刻を付けて送る"""
    a, b, c = screen.get()["spots"]
    c["startTime"], a["startTime"], b["startTime"] = "09:00", "10:20", "11:40"
    screen.put(spots=[c, a, b])
    assert screen.times() == [("C", "10:00"), ("A", "11:20"), ("B", "12:40")]


def test_reordering_without_new_times(screen):
    """プラン編集の画面は、時刻を変えずに並びだけ変えて送る。以前は元の順に戻っていた"""
    a, b, c = screen.get()["spots"]
    screen.put(spots=[c, a, b])
    assert screen.times() == [("C", "10:00"), ("A", "11:20"), ("B", "12:40")]


def test_removing(screen):
    a, b, c = screen.get()["spots"]
    screen.put(spots=[b, c])
    assert screen.times() == [("B", "10:00"), ("C", "11:20")]


def test_adding(screen, db):
    from app.models.spot import Spot
    db.add(Spot(id="s1", name="展望台", area="霧島", verification_status="verified"))
    db.commit()
    items = screen.get()["spots"]
    new = {"id": "new_1", "spotId": "s1", "spot": {"id": "s1", "name": "展望台", "durationMinutes": 30},
           "day": 2, "startTime": "10:00"}
    assert screen.put(spots=items + [new]).status_code == 200
    assert screen.times()[-1] == ("new_1", "09:00")
    unknown = {**new, "id": "new_2", "spot": {"name": "どこにも無い場所"}}
    assert screen.put(spots=items + [unknown]).status_code == 400


def test_saving_from_an_old_screen_is_stopped(screen):
    old = screen.get()
    items = json.loads(json.dumps(old["spots"]))
    items[0]["spot"]["durationMinutes"] = 90
    screen.put(spots=items, base_revision=old["revision"], title="先の変更")
    late = screen.put(spots=old["spots"][:1], base_revision=old["revision"], title="後の変更")
    assert late.status_code == 409 and isinstance(late.json()["detail"], str)
    now = screen.get()
    assert len(now["spots"]) == 3 and now["title"] == "先の変更"


def test_screens_that_do_not_send_a_revision_still_work(screen):
    for minutes in (70, 80):
        items = screen.get()["spots"]
        items[0]["spot"]["durationMinutes"] = minutes
        assert screen.put(spots=items).status_code == 200


def test_other_fields_do_not_advance_the_revision(screen):
    saved = screen.put(title="新しい名前", is_favorite=True, check_in_date="2027-05-03").json()
    assert (saved["title"], saved["is_favorite"], saved["revision"]) == ("新しい名前", True, 1)


def test_partial_save(screen):
    screen.put(spots=[{"id": "A", "durationMinutes": 30}, {"id": "B", "transportDuration": 0}])
    assert screen.times() == [("A", "10:00"), ("B", "10:50"), ("C", "11:50")]
    screen.put(spots=[{"id": "C", "order": 0}, {"id": "A", "order": 1}, {"id": "B", "order": 2}])
    assert [v for v, _ in screen.times()] == ["C", "A", "B"]
    assert screen.times()[0][1] == "10:00"


def test_new_details_survive_a_save_from_the_current_screen(screen, client):
    base = f"/api/plans/{screen.id}/itinerary"
    client.post(base + "/changes", headers=screen.headers, json={
        "base_revision": 1, "request_id": "request-0001", "changes": [
            {"type": "fix_start", "visit_id": "B", "start_time": "12:00", "deadline": "11:50"},
            {"type": "set_stay", "visit_id": "A", "activities": [{"name": "食事", "minutes": 60}], "memo": "窓側"},
        ]})
    known = {"id", "spotId", "spot", "day", "startTime", "note", "transportMode", "transportDuration", "isMustVisit"}
    items = [{k: v for k, v in s.items() if k in known} for s in screen.get()["spots"]]
    items[1]["startTime"] = "09:00"
    items[2]["spot"]["durationMinutes"] = 45
    screen.put(spots=[items[1], items[0], items[2]])
    saved = {s["id"]: s for s in screen.get()["spots"]}
    assert saved["B"]["fixedStart"] and saved["B"]["startTime"] == "12:00" and saved["B"]["deadline"] == "11:50"
    assert saved["A"]["memo"] == "窓側" and saved["A"]["activities"] == [{"name": "食事", "minutes": 60}]


def test_unconfirmed_travel_is_not_turned_into_twenty_minutes(screen, client):
    client.post(f"/api/plans/{screen.id}/itinerary/changes", headers=screen.headers, json={
        "base_revision": 1, "request_id": "request-0001", "changes": [{"type": "remove", "visit_id": "B"}]})
    items = screen.get()["spots"]
    assert (items[0]["transportDuration"], items[0]["transportStatus"]) == (20, "unknown")
    items[1]["spot"]["durationMinutes"] = 45
    screen.put(spots=items)
    first, second = screen.get()["spots"]
    assert first["transportStatus"] == "unknown" and second["timeUncertain"] is True
    items[0]["transportDuration"] = 35      # 本人が入力した
    screen.put(spots=items)
    assert screen.times() == [("A", "10:00"), ("C", "11:35")]
    assert "timeUncertain" not in screen.get()["spots"][1]


def test_past_midnight(screen, client):
    items = screen.get()["spots"]
    for item in items:
        item["spot"]["durationMinutes"] = 420
    screen.put(spots=items)
    assert screen.times()[-1] == ("C", "24:40")
    calendar = client.get(f"/api/plans/{screen.id}/export/ical?start_date=2027-05-04", headers=screen.headers)
    assert calendar.status_code == 200 and b"20270505T004000" in calendar.content
    assert client.get("/api/plans", headers=screen.headers).status_code == 200


def test_deleting_a_plan_and_an_account_clears_the_history(screen, db, make_plan):
    from app.models.plan_revision import PlanRevision
    from app.models.user import User
    from app.services.user_service import delete_user_account
    from app.services.plan_service import delete_plan
    other = make_plan(screen.owner, spots())
    screen.put(spots=screen.get()["spots"][:2])
    assert db.query(PlanRevision).count() == 1
    delete_plan(db, other, screen.owner.id)
    delete_user_account(db, db.get(User, screen.owner.id))
    assert db.query(PlanRevision).count() == 0


# ---------------------------------------------------------------- これまでのDBからの移行

def test_upgrading_an_existing_database(database, db, make_user, make_plan, client):
    """版の列が無いDBで起動しても、これまでのプランが同じ内容で読める"""
    from app.utils.database import init_db
    user, auth = make_user("mika")
    user_id, plan_id = user.id, make_plan(user, spots(), days=2)
    db.close()  # 開いたままの読み取りが、表の変更を待たせないように
    with database.begin() as conn:
        conn.execute(text("DROP TABLE plan_revisions"))
        conn.execute(text("ALTER TABLE plans DROP COLUMN revision"))
    before = _raw(database, plan_id)

    init_db()
    init_db()  # 再起動しても同じ

    assert _raw(database, plan_id) == before
    body = client.get(f"/api/plans/{plan_id}", headers=auth).json()
    assert body["revision"] == 1 and body["spots"] == spots()
    assert "plan_revisions" in inspect(database).get_table_names()
    # 取り込みを戻しても、前のコードが作るプラン（版を書かない INSERT）は入る
    with database.begin() as conn:
        conn.execute(text(
            "INSERT INTO plans (id, user_id, title, days, spots) VALUES ('old', :user, 't', 1, '[]')"
        ), {"user": user_id})
        assert conn.execute(text("SELECT revision FROM plans WHERE id = 'old'")).scalar() == 1


def test_startup_is_retried_when_the_column_cannot_be_added(database, monkeypatch):
    from app.utils import database as module
    with database.begin() as conn:
        conn.execute(text("ALTER TABLE plans DROP COLUMN revision"))
    real = module.engine.connect
    monkeypatch.setattr(module.engine, "connect", lambda: (_ for _ in ()).throw(RuntimeError("使えない")))
    with pytest.raises(Exception):
        module._apply_simple_migrations()
    monkeypatch.setattr(module.engine, "connect", real)
    module._apply_simple_migrations()


def _raw(database, plan_id):
    with database.connect() as conn:
        row = conn.execute(text("SELECT title, area, days, spots FROM plans WHERE id = :id"), {"id": plan_id}).one()
    return (*row[:3], json.loads(row[3]) if isinstance(row[3], str) else row[3])


def test_times_are_the_same_as_the_previous_calculation():
    """リポジトリにある過去の生成結果で、数え直しても時刻が変わらない"""
    path = next(Path(__file__).parents[2].glob("kagoshima_plan_*.json"), None)
    if path is None:
        pytest.skip("過去の生成結果が無い")
    items = json.loads(path.read_text(encoding="utf-8")).get("spots") or []
    if not items:
        pytest.skip("PlanSpot 形式ではない")
    days = engine.load_days(items, sort_by_time=True)
    assert [v["startTime"] for v in engine.dump_days(days)] == [v["startTime"] for d in days.values() for v in d]
