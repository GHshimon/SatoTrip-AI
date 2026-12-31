"""
前からの17件の作り直しのテスト。PostgreSQL の部分は test_spot_catalog.py と同じく TEST_DATABASE_URL があるときだけ動く
"""
import datetime as dt
import json

import pytest
from test_spot_catalog import BACKEND, SPOTS, TODAY, needs_postgres, psql, sc

import spot_rebuild as rb

FAKE_KEY = "AIza-not-a-real-key"


@pytest.fixture()
def rebuild():
    return rb.load()


def test_17_spots_pass_and_wait_for_approval(rebuild):
    assert rb.check(rebuild) == []
    assert (len(rebuild["spots"]), len(rebuild["hide"])) == (9, 8)
    assert {s["approval"] for s in rebuild["spots"]} <= {"pending", "approved"}
    new = {s["name"] for s in rebuild["spots"]}
    assert not new & {s["name"] for s in sc.load()["spots"]}


def test_missing_spot_is_found(rebuild):
    rebuild["hide"].pop()
    assert any("17件" in p for p in rb.check(rebuild))
    with pytest.raises(ValueError):
        rb.to_sql(rebuild, TODAY)


def test_only_spots_with_open_data_show_its_credit(rebuild):
    sources = {s["name"]: sc.spot_source(s) for s in rebuild["spots"]}
    assert [n for n, source in sources.items() if source == "open_data"] == ["寿司まどか アミュプラザ鹿児島店"]
    assert set(sources.values()) == {"open_data", "official"}


def test_long_partial_closure_does_not_close_the_park(rebuild):
    park = next(s for s in rebuild["spots"] if s["name"] == "かごしま健康の森公園")
    assert sc.business_status(park, TODAY) == "OPERATIONAL"
    assert sc.opening_hours(park)["closures"][0]["scope"] == "プール"


# --- PostgreSQL ------------------------------------------------------------

def old_rows(rebuild):
    """本番と同じ形の前の17件。写真のURLは、鍵入りの古い形と今の形の両方"""
    rows = rebuild["spots"] + rebuild["hide"]
    for n, row in enumerate(rows):
        ref = f"places/PLACE{n:02d}/photos/TOKEN{n:02d}"
        image = (f"https://places.googleapis.com/v1/{ref}/media?maxWidthPx=800&key={FAKE_KEY}" if n % 2
                 else "/api/spots/photo?ref=" + ref.replace("/", "%2F"))
        yield {"id": row["id"], "name": row.get("was", row["name"]), "place_id": f"PLACE{n:02d}", "image": image}


def prepare(rebuild):
    old = list(old_rows(rebuild))
    values = ", ".join(
        f"({sc.q(o['id'])}, {sc.q(o['name'])}, 4.2, 100, 31.5, 130.5, {sc.q(o['place_id'])}, {sc.q(o['image'])}, "
        "'古い住所', '[{\"title\": \"動画の題名\"}]', 'youtube', 'verified', '{\"weekdayDescriptions\": [\"月曜日: 24 時間営業\"]}')"
        for o in old)
    visits = [{"id": f"v{n}", "day": 1, "spotId": o["id"], "startTime": f"{9 + n:02d}:00", "note": "メモ",
               "spot": {"id": o["id"], "name": o["name"], "rating": 4.2, "image": o["image"], "durationMinutes": 45,
                        "tags": ["温泉"], "location": {"lat": 31.5, "lng": 130.5}}} for n, o in enumerate(old)]
    other = {"id": "vx", "day": 1, "spotId": "old-1", "spot": {"id": "old-1", "rating": 4.9, "location": {"lat": 1, "lng": 2}}}
    psql(SPOTS + f"""
DROP TABLE IF EXISTS plans, rebuild17_spots, rebuild17_plans;
INSERT INTO spots (id, name, rating, rating_count, latitude, longitude, place_id, image, address, source_videos, source,
  verification_status, opening_hours) VALUES {values};
CREATE TABLE plans (id varchar PRIMARY KEY, title varchar, thumbnail varchar, spots json, revision integer NOT NULL);
INSERT INTO plans VALUES ('p1', '前のプラン', {sc.q(old[1]['image'])}, {sc.q(visits + [other])}, 0),
  ('p2', '関係ないプラン', 'x', {sc.q([other])}, 3);
""")
    psql((BACKEND / "migrations" / "20261231_spot_catalog.sql").read_text(encoding="utf-8"))
    return old


def dump(table, columns="*"):
    return json.loads(psql(f"SELECT json_agg(t ORDER BY id) FROM (SELECT {columns} FROM {table}) t"))


@needs_postgres
def test_sql_rebuilds_hides_and_rolls_back(rebuild):
    for spot in rebuild["spots"]:
        spot["approval"] = "approved"
    old = prepare(rebuild)
    spots_before, plans_before = dump("spots"), dump("plans")
    psql(rb.to_sql(rebuild, TODAY))

    spots = {s["id"]: s for s in dump("spots")}
    assert len(spots) == 18 and spots["old-1"]["rating"] == 4.2
    for new in rebuild["spots"]:
        row = spots[new["id"]]
        assert row["name"] == new["name"] and row["verification_status"] == "verified"
        assert row["address"] == new["facts"]["address"]["value"]
        assert bool(row["latitude"]) == bool(new["facts"]["position"]["value"])
        assert (row["image"] or "").endswith("%2Fphotos%2Fcurrent") == new["keep_photo"] == bool(row["place_id"])
    for gone in rebuild["hide"]:
        row = spots[gone["id"]]
        assert row["name"] == gone["name"] and row["verification_status"] == "needs_review"
        assert not any(row[c] for c in rb.CLEARED_WHEN_HIDDEN)
    assert not any(spots[o["id"]][c] for o in old for c in rb.CLEARED)

    p1, p2 = dump("plans")
    assert p2 == plans_before[1]
    assert p1["revision"] == 1 and len(p1["spots"]) == 18 and p1["spots"][17] == plans_before[0]["spots"][17]
    names = {s["id"]: s["name"] for s in rebuild["spots"]}
    for before, after in zip(plans_before[0]["spots"][:17], p1["spots"][:17]):
        assert {k: v for k, v in before.items() if k != "spot"} == {k: v for k, v in after.items() if k != "spot"}
        spot = after["spot"]
        assert spot["name"] == names.get(after["spotId"], before["spot"]["name"])
        assert spot["rating"] is None and spot["durationMinutes"] == 45 and spot["image"] == (spots[spot["id"]]["image"] or "")
        assert spot.get("location") == ({"lat": 31.58479179, "lng": 130.5426754} if spot["name"].startswith("寿司まどか") else None)
    # 鍵は、控えにもどこにも残らない
    for table in ("spots", "plans", "rebuild17_spots", "rebuild17_plans"):
        assert FAKE_KEY not in psql(f"SELECT json_agg(t)::text FROM {table} t"), table
    # 2回目は何も変えずに止まる
    with pytest.raises(AssertionError):
        psql(rb.to_sql(rebuild, TODAY))
    assert {s["id"]: s for s in dump("spots")} == spots

    psql(rb.rollback_sql())
    for before, after in zip(spots_before, dump("spots")):
        assert {**before, "image": None} == {**after, "image": None}
        assert (after["image"] or "").startswith("/api/spots/photo?ref=places%2F") == bool(before["image"])
    p1, p2 = dump("plans")
    assert p2 == plans_before[1] and p1["revision"] == 2
    strip = [{**v, "spot": {**v["spot"], "image": None}} for v in p1["spots"]]
    assert strip == [{**v, "spot": {**v["spot"], "image": None}} for v in plans_before[0]["spots"]]
    assert psql("SELECT count(*) FROM spot_facts") == "0"


@needs_postgres
def test_plans_can_be_left_alone_and_edited_plans_survive_rollback(rebuild):
    prepare(rebuild)
    before = dump("plans")
    psql(rb.to_sql(rebuild, TODAY, plans=False))
    assert dump("plans") == before
    # 承認前なら、作り直しても一覧に出ない
    assert psql("SELECT count(*) FROM spots WHERE verification_status = 'verified'") == "0"
    psql(rb.rollback_sql(plans=False))

    prepare(rebuild)
    psql(rb.to_sql(rebuild, TODAY))
    psql("UPDATE plans SET revision = 2, thumbnail = '本人の変更' WHERE id = 'p1'")
    psql(rb.rollback_sql())
    assert dump("plans")[0]["thumbnail"] == "本人の変更"
