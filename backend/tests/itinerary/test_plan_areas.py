"""プラン作成の行き先: 住所からの県の判定、複数の県、選んだスポットを落とさないこと"""
import pytest

from app.utils.areas import PREFECTURES, prefecture_of, prefecture_stem, split_areas


@pytest.mark.parametrize("texts, expected", [
    (["鹿児島県霧島市"], "鹿児島県"),
    (["鹿児島県 鹿児島市"], "鹿児島県"),
    (["日本、〒890-0053 鹿児島県鹿児島市中央町1-1"], "鹿児島県"),
    (["霧島市", "鹿児島県霧島市牧園町高千穂"], "鹿児島県"),
    (["鹿児島"], "鹿児島県"),
    (["東京都千代田区"], "東京都"),
    (["京都市東山区"], "京都府"),
    (["札幌市中央区"], "北海道"),
    (["仙台市青葉区"], "宮城県"),
    (["大阪府大阪市福島区"], "大阪府"),
    (["福島区"], None),
    (["霧島市"], None),
    (["", None], None),
])
def test_prefecture_of(texts, expected):
    assert prefecture_of(*texts) == expected


def test_every_prefecture_is_found_by_its_full_and_short_name():
    assert len(PREFECTURES) == 47
    for name in PREFECTURES:
        assert prefecture_of(name + "中央町") == name
        assert prefecture_of(prefecture_stem(name)) == name


def test_split_areas():
    assert split_areas("鹿児島県・宮崎県・鹿児島県") == ["鹿児島県", "宮崎県"]
    assert split_areas("鹿児島県") == ["鹿児島県"]
    assert split_areas(None) == []
    assert prefecture_stem("霧島市") == "霧島市" and prefecture_stem("京都") == "京都"


@pytest.fixture()
def spots(db):
    """鹿児島10件、宮崎2件、熊本1件と、宿"""
    from app.models.spot import Spot

    def add(id, name, area, **extra):
        extra.setdefault("verification_status", "verified")
        extra.setdefault("category", "Culture")
        db.add(Spot(id=id, name=name, area=area, duration_minutes=60, **extra))

    for i in range(10):
        add(f"kg{i}", f"かごしま{i}番館", "鹿児島県鹿児島市", tags=["カフェ"] if i < 3 else [])
    add("kr", "霧島の宮", "鹿児島県霧島市")
    add("mz0", "日南の海岸", "宮崎県日南市")
    add("mz1", "高千穂の滝", "高千穂町", address="宮崎県西臼杵郡高千穂町1")  # area に県がない
    add("km", "阿蘇の草原", "熊本県阿蘇市")
    add("same-mz", "城山公園", "宮崎県延岡市")
    add("same-kg", "城山公園", "鹿児島県指宿市")
    add("hidden", "工事中の館", "鹿児島県鹿児島市", verification_status="needs_review")
    db.commit()


def _ids(found):
    return [spot.id for spot in found]


def test_candidates_cover_every_prefecture_even_when_one_has_many(db, spots):
    from app.services.spot_service import get_spots_for_plan
    found = _ids(get_spots_for_plan(db, "鹿児島県・宮崎県", [], limit=6))
    assert len(found) == 6
    assert set(found) >= {"mz0", "mz1", "same-mz"}
    # 県ごとにまとまっている
    sides = ["mz" in id for id in found]
    assert sides == sorted(sides)


def test_theme_fallback_is_per_prefecture(db, spots):
    """カフェのタグは鹿児島にしかない。宮崎が丸ごと消えない"""
    from app.services.spot_service import get_spots_for_plan
    found = _ids(get_spots_for_plan(db, "鹿児島県・宮崎県", ["カフェ"]))
    assert {"kg0", "kg1", "kg2", "mz0", "mz1"} <= set(found) and "kg5" not in found


def test_selected_spots_come_first_whatever_area_or_theme(db, spots):
    from app.services.spot_service import get_spots_for_plan
    selected = [{"id": "km", "name": "阿蘇の草原"}, {"id": "kg9", "name": "かごしま9番館"}, {"name": "霧島の宮"}, {"id": "hidden", "name": "工事中の館"}]
    found = _ids(get_spots_for_plan(db, "鹿児島県", ["カフェ"], limit=4, selected=selected))
    assert found[:3] == ["km", "kg9", "kr"] and len(found) == 4 and "hidden" not in found


def test_town_comes_first_without_dropping_the_rest(db, spots):
    from app.services.spot_service import get_spots_for_plan
    found = _ids(get_spots_for_plan(db, "鹿児島県", [], town="霧島"))
    assert found[0] == "kr" and "kg0" in found and "mz0" not in found


def test_existing_screens_can_search_with_a_joined_area(client, db, spots):
    """プラン詳細の「スポットを追加」は、プランの地域をそのまま渡す"""
    found = {s["id"] for s in client.get("/api/spots", params={"area": "宮崎県・熊本県"}).json()}
    assert found == {"mz0", "mz1", "same-mz", "km"}


def test_prefecture_counts(client, db, spots):
    assert client.get("/api/spots/prefectures").json() == {"鹿児島県": 12, "宮崎県": 3, "熊本県": 1}


@pytest.fixture()
def generate(client, make_user, monkeypatch):
    """AIの代わりに、候補を1日2件ずつ並べて返す"""
    calls = []

    def fake(**kwargs):
        calls.append(kwargs)
        picked = kwargs["database_spots"][:kwargs["days"] * 2]
        return {"title": "試し", "area": "九州の南", "spots": [
            {"name": s["name"], "day": i // 2 + 1, "startTime": "09:00", "transportDuration": 20}
            for i, s in enumerate(picked)
        ]}
    monkeypatch.setattr("app.api.plans.generate_plan", fake)
    _, headers = make_user("areas")

    def run(**body):
        body = {"destination": "鹿児島県", "days": 2, "budget": "standard", "themes": [], "pending_spots": [], "include_hotels": False, **body}
        response = client.post("/api/plans/generate-plan", json=body, headers=headers)
        return response.status_code, response.json(), calls
    return run


def test_plan_over_two_prefectures_keeps_all_selected_spots(generate, spots):
    """前は、1件目の地域（鹿児島県鹿児島市）で絞られ、ほかの市と県のスポットが外れていた"""
    selected = [{"id": "kg0", "name": "かごしま0番館"}, {"id": "kr", "name": "霧島の宮"}, {"id": "mz1", "name": "高千穂の滝"}]
    status, plan, calls = generate(destination="鹿児島県・宮崎県", pending_spots=selected)
    assert status == 201, plan
    assert [s["spotId"] for s in plan["spots"]][:3] == ["kg0", "kr", "mz1"]
    assert all(s["isMustVisit"] for s in plan["spots"][:3])
    assert [s["name"] for s in calls[0]["pending_spots"]] == ["かごしま0番館", "霧島の宮", "高千穂の滝"]
    assert plan["area"] == "鹿児島県・宮崎県"


def test_same_name_in_two_prefectures_uses_the_selected_one(generate, spots):
    status, plan, _ = generate(destination="鹿児島県・宮崎県", pending_spots=[{"id": "same-kg", "name": "城山公園"}])
    assert status == 201 and plan["spots"][0]["spotId"] == "same-kg"


def test_town_reaches_the_ai_and_splits_the_cache(generate, spots):
    generate()
    generate()
    _, _, calls = generate(town=" 霧島 ")
    assert len(calls) == 2  # 2回目はキャッシュ、町を足したら作り直す
    assert calls[1]["preferences"] == "「霧島」とその周辺を中心にする"
    assert calls[1]["database_spots"][0]["name"] == "霧島の宮"


def test_saved_plan_accepts_a_spot_from_its_second_prefecture(client, generate, db, spots):
    """プラン詳細で、2つ目の県のスポットを足して保存できる"""
    from app.api.plans import _reject_unknown_spots
    from app.models.plan import Plan
    _, plan, _ = generate(destination="鹿児島県・宮崎県")
    saved = db.query(Plan).filter(Plan.id == plan["id"]).one()
    _reject_unknown_spots(db, saved, {}, [{"id": "new", "spot": {"name": "日南の海岸"}}])


def test_prompt_asks_for_both_only_when_both_have_spots():
    from app.services.gemini_service import build_plan_generation_prompt
    kg, mz = {"name": "a", "area": "鹿児島県"}, {"name": "b", "area": "宮崎県日南市"}

    def prompt(database_spots):
        return build_plan_generation_prompt("鹿児島県・宮崎県", 2, "standard", [], [], database_spots)
    assert "鹿児島県、宮崎県のそれぞれから" in prompt([kg, mz])
    assert "回り方" not in prompt([kg])


def test_hotel_follows_the_prefecture_of_the_day(generate, db, spots):
    from app.models.spot import Spot
    for id, area in (("h-kg", "鹿児島県鹿児島市"), ("h-mz", "宮崎県宮崎市")):
        db.add(Spot(id=id, name=f"宿{id}", area=area, category="Hotel", verification_status="verified"))
    db.commit()
    selected = [{"id": id, "name": name} for id, name in
                (("kg0", "かごしま0番館"), ("kr", "霧島の宮"), ("mz0", "日南の海岸"), ("mz1", "高千穂の滝"), ("kg1", "かごしま1番館"))]
    status, plan, _ = generate(destination="鹿児島県・宮崎県", days=3, pending_spots=selected, include_hotels=True)
    assert status == 201, plan
    hotels = [(s["day"], s["note"], s["spotId"]) for s in plan["spots"] if s["spot"]["category"] == "Hotel" and s.get("note")]
    assert hotels == [(1, "宿泊", "h-kg"), (2, "出発", "h-kg"), (2, "宿泊", "h-mz"), (3, "出発", "h-mz")]


def test_saved_plan_keeps_the_number_of_guests(generate, spots):
    status, plan, _ = generate(num_guests=4)
    assert status == 201 and plan["people"] == 4
    _, cached, calls = generate(num_guests=3)  # 同じ条件はキャッシュから。人数は今の値
    assert len(calls) == 1 and cached["people"] == 3
    assert generate()[1]["people"] == 2


def test_messages_for_unusable_spots_and_empty_destination(generate, spots):
    status, body, calls = generate(pending_spots=[{"id": "none", "name": "どこにもない塔"}])
    assert status == 400 and body["detail"] == "選んだスポットのうち、今は使えないものがあります（どこにもない塔）"
    status, body, calls = generate(destination="北海道")
    assert status == 400 and body["detail"] == "この行き先には、まだスポットがありません" and calls == []


def test_transport_left_to_us_is_not_fixed_to_trains(generate, spots):
    """画面の「おまかせ」は null を送る。省くと電車に決まる"""
    status, _, calls = generate(transportation=None)
    assert status == 201 and calls[-1]["transportation"] is None
