"""旅程API: 版、二重の依頼、取り消し、本人だけの範囲"""
import threading

import pytest

from conftest import visit


def spots():
    return [
        visit("湖畔", 1, "09:00", 30, 15), visit("喫茶", 1, "09:45", 60, 20), visit("受付", 1, "11:05", 30),
        visit("港", 2, "10:00", 30, 30), visit("工房", 2, "11:00", 60),
    ]


MOVE = {"type": "move", "visit_id": "喫茶", "day": 2, "before_visit_id": "工房"}


@pytest.fixture()
def trip(client, make_user, make_plan):
    user, auth = make_user("mika")
    plan_id = make_plan(user, spots(), days=2)

    class Trip:
        id = plan_id
        base = f"/api/plans/{plan_id}/itinerary"
        headers = auth

        def get(self, path=""):
            return client.get(self.base + path, headers=auth)

        def post(self, path, **body):
            return client.post(self.base + path, json=body, headers=auth)

        def commit(self, *changes, base=1, request_id="request-0001"):
            return self.post("/changes", base_revision=base, changes=list(changes), request_id=request_id)

        def order(self):
            return [[v["visit_id"] for v in d["visits"]] for d in self.get().json()["days"]]
    return Trip()


def test_read(trip):
    body = trip.get().json()
    assert body["revision"] == 1
    assert [v["start"] for v in body["days"][1]["visits"]] == ["10:00", "11:00"]


def test_preview_saves_nothing(trip):
    before = trip.get().json()
    response = trip.post("/preview", base_revision=1, changes=[MOVE])
    assert response.status_code == 200
    assert response.json()["counts"] == [{"day": 1, "before": 3, "after": 2}, {"day": 2, "before": 2, "after": 3}]
    assert trip.get().json() == before
    assert trip.get("/revisions").json()["revisions"] == []


def test_preview_can_return_every_day(client, make_user, make_plan):
    """前の日の件数が減ると、中身の変わらない日も通し番号が変わる。全日程を並べる画面は、その日も受け取る"""
    user, auth = make_user("ren")
    plan_id = make_plan(user, [*spots(), visit("宿", 3, "09:00", 30)], days=4)
    body = dict(base_revision=1, changes=[{"type": "move", "visit_id": "喫茶", "day": 3, "after_visit_id": "宿"}])
    url = f"/api/plans/{plan_id}/itinerary/preview"
    some = client.post(url, json=body, headers=auth).json()
    full = client.post(url, json={**body, "all_days": True}, headers=auth).json()
    assert [d["day"] for d in some["days"]] == [1, 3]
    assert [[v["number"] for v in d["visits"]] for d in full["days"]] == [[1, 2], [3, 4], [5, 6], []]
    assert full["visits"] == some["visits"] and full["counts"] == some["counts"]


def test_commit_matches_preview(trip):
    preview = trip.post("/preview", base_revision=1, changes=[MOVE]).json()
    done = trip.commit(MOVE).json()
    assert done["revision"] == 2 and done["visits"] == preview["visits"] and done["days"] == preview["days"]
    assert trip.order() == [["湖畔", "受付"], ["港", "喫茶", "工房"]]


def test_stale_revision_is_refused(trip):
    trip.commit(MOVE)
    late = trip.commit({"type": "remove", "visit_id": "工房"}, request_id="request-0002")
    assert late.status_code == 409
    assert late.json()["detail"]["code"] == "stale_revision" and late.json()["detail"]["current_revision"] == 2
    assert trip.post("/preview", base_revision=1, changes=[MOVE]).status_code == 409
    assert trip.order() == [["湖畔", "受付"], ["港", "喫茶", "工房"]]


def test_same_request_twice_counts_once(trip):
    remove = {"type": "remove", "visit_id": "工房"}
    first, second = trip.commit(remove).json(), trip.commit(remove).json()
    assert (first["revision"], first["already_applied"]) == (2, False)
    assert (second["revision"], second["already_applied"]) == (2, True)
    assert trip.get().json()["revision"] == 2 and len(trip.get("/revisions").json()["revisions"]) == 1


def test_request_id_with_other_content_is_refused(trip):
    trip.commit(MOVE)
    other = trip.commit({"type": "remove", "visit_id": "工房"}, base=2)
    assert other.status_code == 409 and other.json()["detail"]["code"] == "request_id_reused"


def test_no_effect_keeps_the_revision(trip):
    same = trip.commit({"type": "move", "visit_id": "喫茶", "day": 1, "after_visit_id": "湖畔"})
    assert same.json()["revision"] == 1 and trip.get("/revisions").json()["revisions"] == []


def test_all_or_nothing(trip):
    failed = trip.commit({"type": "remove", "visit_id": "工房"}, {"type": "remove", "visit_id": "無い"})
    assert failed.status_code == 400 and trip.get().json()["revision"] == 1
    assert trip.order()[1] == ["港", "工房"]


def test_restore(trip, client):
    original = trip.get().json()["days"]
    trip.commit(MOVE)
    body = dict(base_revision=2, to_revision=1, request_id="request-0009")
    undone, again = trip.post("/restore", **body).json(), trip.post("/restore", **body).json()
    assert undone["revision"] == 3 and again == {**again, "revision": 3, "already_applied": True}
    assert trip.get().json()["days"] == original
    # 取り消しの取り消し
    assert trip.post("/restore", base_revision=3, to_revision=2, request_id="request-0010").status_code == 200
    assert trip.order() == [["湖畔", "受付"], ["港", "喫茶", "工房"]]


def test_only_recent_revisions_are_kept(trip):
    for n in range(1, 14):
        body = {"type": "set_stay", "visit_id": "工房", "minutes": 60 + n}
        assert trip.commit(body, base=n, request_id=f"request-{n:04}").status_code == 200
    kept = trip.get("/revisions").json()["revisions"]
    assert len(kept) == 10 and kept[0]["to_revision"] == 13
    gone = trip.post("/restore", base_revision=14, to_revision=1, request_id="request-0099")
    assert gone.status_code == 404


def test_add_uses_only_public_spots(trip, db):
    from app.models.spot import Spot
    db.add(Spot(id="ok", name="展望台", duration_minutes=40, verification_status="verified"))
    db.add(Spot(id="hidden", name="未確認", verification_status="needs_review"))
    db.commit()
    added = trip.commit({"type": "add", "spot_id": "ok", "day": 2})
    assert added.status_code == 200 and trip.get().json()["days"][1]["visits"][-1]["name"] == "展望台"
    hidden = trip.commit({"type": "add", "spot_id": "hidden", "day": 2}, base=2, request_id="request-0002")
    assert hidden.status_code == 400


@pytest.mark.parametrize("bad", [
    {"type": "teleport", "visit_id": "喫茶"},
    {**MOVE, "position": "first"},
    {"type": "set_stay", "visit_id": "喫茶", "minutes": 0},
    {"type": "set_stay", "visit_id": "喫茶"},
    {"type": "set_stay", "visit_id": "喫茶", "minutes": 30, "undecided": True},
    {"type": "set_stay", "visit_id": "喫茶", "activities": [{"name": "食事"}], "undecided": True},
    {"type": "fix_start", "visit_id": "喫茶", "start_time": "31:00"},
    {"type": "fix_start", "visit_id": "喫茶"},
    {**MOVE, "force": True},
])
def test_invalid_changes(trip, bad):
    assert trip.commit(bad).status_code == 422


def test_other_people_cannot_see_or_change(trip, client, make_user):
    _, other = make_user("ken")
    body = {"base_revision": 1, "changes": [MOVE], "request_id": "request-0001"}
    calls = [
        client.get(trip.base, headers=other),
        client.get(trip.base + "/revisions", headers=other),
        client.post(trip.base + "/preview", headers=other, json={k: body[k] for k in ("base_revision", "changes")}),
        client.post(trip.base + "/changes", headers=other, json=body),
        client.post(trip.base + "/restore", headers=other,
                    json={"base_revision": 1, "to_revision": 1, "request_id": "request-0001"}),
        client.get(f"/api/plans/{trip.id}", headers=other),
        client.put(f"/api/plans/{trip.id}", headers=other, json={"title": "x"}),
    ]
    assert [r.status_code for r in calls] == [404] * len(calls)
    assert client.get(trip.base).status_code in (401, 403)
    assert trip.get().json()["revision"] == 1


def test_simultaneous_commits(trip):
    """同じ依頼が同時に届いても1回、違う依頼が同時に届いたら片方だけが通る"""
    def together(*calls):
        gate, results = threading.Barrier(len(calls)), [None] * len(calls)

        def run(i, call):
            gate.wait()
            results[i] = call()
        threads = [threading.Thread(target=run, args=item) for item in enumerate(calls)]
        [t.start() for t in threads], [t.join() for t in threads]
        return results

    remove = {"type": "remove", "visit_id": "工房"}
    same = together(*[lambda: trip.commit(remove)] * 4)
    assert [r.status_code for r in same] == [200] * 4
    assert sum(not r.json()["already_applied"] for r in same) == 1
    assert trip.get().json()["revision"] == 2

    stays = [{"type": "set_stay", "visit_id": "港", "minutes": m} for m in (40, 50, 60)]
    rivals = together(*[
        lambda i=i, s=s: trip.commit(s, base=2, request_id=f"request-1{i:03}") for i, s in enumerate(stays)
    ])
    assert sorted(r.status_code for r in rivals) == [200, 409, 409]
    assert trip.get().json()["revision"] == 3
