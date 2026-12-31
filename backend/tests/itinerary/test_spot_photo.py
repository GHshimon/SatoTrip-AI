"""スポットの写真（GET /api/spots/photos）。Google へはつながない。

準備（database）を共有するため、旅程のテストと同じ場所に置く。
"""
from concurrent.futures import ThreadPoolExecutor

import pytest
import requests
from fastapi.testclient import TestClient

OLD_NAME = "places/PLACE1/photos/OLD"
KEY = "test-google-key"


class FakeResponse:
    def __init__(self, status=200, body=None):
        self.status_code, self._body = status, body

    def json(self):
        return self._body

    def raise_for_status(self):
        if self.status_code >= 400:
            raise requests.HTTPError(f"{self.status_code}")


def details(count):
    return FakeResponse(body={"photos": [
        {
            "name": f"places/PLACE1/photos/NEW{i}",
            "authorAttributions": [{
                "displayName": f"撮影者{i}",
                "uri": f"//maps.google.com/maps/contrib/{i}",
                "photoUri": f"https://images.example/avatar{i}",
            }],
        }
        for i in range(count)
    ]})


@pytest.fixture()
def google(database, monkeypatch):
    """Google の代わり。calls に (URL, ヘッダー, パラメータ) を残す"""
    from app.config import settings
    from app.models.spot import Spot
    from app.utils.database import SessionLocal

    monkeypatch.setattr(settings, "GOOGLE_MAPS_API_KEY", KEY)
    with SessionLocal() as db:
        db.add(Spot(id="s1", name="場所1", area="鹿児島", category="Food", place_id="PLACE1"))
        db.commit()

    class Google:
        calls = []
        details = None
        broken = set()

    def get(url, headers=None, params=None, timeout=None):
        Google.calls.append((url, headers or {}, params or {}))
        if url.endswith("/v1/places/PLACE1"):
            return Google.details
        name = url.split("/photos/")[1].removesuffix("/media")
        if name in Google.broken:
            return FakeResponse(status=403)
        return FakeResponse(body={"photoUri": f"https://images.example/{name}"})

    Google.calls, Google.details, Google.broken = [], details(8), set()
    monkeypatch.setattr("requests.get", get)
    return Google


@pytest.fixture()
def client(google):
    import app.main
    return TestClient(app.main.app)


def photos(client, limit=1, ref=OLD_NAME):
    return client.get("/api/spots/photos", params={"ref": ref, "limit": limit})


def used():
    from app.models.places_usage import PlacesMonthlyUsage
    from app.utils.database import SessionLocal
    with SessionLocal() as db:
        return sum(row.photo_call_count for row in db.query(PlacesMonthlyUsage))


def test_list_gets_one_photo_with_its_author(client, google):
    res = photos(client)
    assert res.json() == [{
        "url": "https://images.example/NEW0",
        "authors": [{
            "name": "撮影者0",
            "url": "https://maps.google.com/maps/contrib/0",
            "avatar": "https://images.example/avatar0",
        }],
    }]
    assert res.headers["cache-control"] == "no-store"
    # 期限切れの名前は使わない。photos だけなら Details は無料
    assert not any("OLD" in url for url, _, _ in google.calls)
    assert google.calls[0][1]["X-Goog-FieldMask"] == "photos"
    assert used() == 1


def test_detail_gets_five_in_order_and_no_more(client, google):
    assert [p["url"][-1] for p in photos(client, 5).json()] == list("01234")
    assert used() == 5
    assert photos(client, 6).status_code == 422
    google.details = details(2)
    assert len(photos(client, 5).json()) == 2
    assert used() == 7


def test_one_broken_photo_does_not_hide_the_others(client, google):
    google.broken = {"NEW1"}
    assert [p["url"][-1] for p in photos(client, 3).json()] == ["0", "2"]
    assert used() == 2


def test_key_stays_out_of_urls_and_answers(client, google):
    assert KEY not in photos(client, 5).text
    for url, headers, params in google.calls:
        assert url.startswith("https://places.googleapis.com/")
        assert KEY not in url and KEY not in str(params)


def test_only_registered_places_can_use_the_quota(client, google):
    assert photos(client, ref="places/OTHER/photos/X").status_code == 404
    assert photos(client, ref="https://evil.example/x").status_code == 400
    assert google.calls == []


def test_stops_at_the_monthly_limit(client, google, monkeypatch):
    from app.config import settings
    monkeypatch.setattr(settings, "PLACES_MONTHLY_PHOTO_SOFT_LIMIT", 7)
    assert len(photos(client, 5).json()) == 5
    assert len(photos(client, 5).json()) == 2
    assert photos(client).status_code == 503
    assert used() == 7

    from app.services.places_usage_service import check_details_budget
    from app.utils.database import SessionLocal
    with SessionLocal() as db:
        usage = check_details_budget(db)
    assert (usage["photos_used"], usage["photos_soft_limit"], usage["used"]) == (7, 7, 0)


def test_failures_are_told_apart_and_not_counted(client, google, monkeypatch):
    from app.config import settings
    google.broken = {"NEW0"}
    assert photos(client).status_code == 502
    google.details = FakeResponse(status=403)
    assert photos(client).status_code == 502
    google.details = FakeResponse(body={})
    assert photos(client).status_code == 404
    monkeypatch.setattr(settings, "GOOGLE_MAPS_API_KEY", "")
    assert photos(client).status_code == 503
    assert used() == 0


def test_photos_loaded_together_are_all_counted(client, google):
    with ThreadPoolExecutor(8) as pool:
        codes = list(pool.map(lambda _: photos(client).status_code, range(16)))
    assert codes == [200] * 16
    assert used() == 16


def test_photo_count_is_added_to_the_existing_table(database):
    """本番の表（列が足りない）で起動しても列が足され、今までの回数が残る"""
    from sqlalchemy import text
    from app.utils.database import init_db
    with database.connect() as conn:
        conn.execute(text("ALTER TABLE places_monthly_usage DROP COLUMN photo_call_count"))
        conn.execute(text("INSERT INTO places_monthly_usage (year_month, details_call_count) VALUES ('2026-07', 15)"))
        conn.commit()
    init_db()
    with database.connect() as conn:
        row = conn.execute(text("SELECT details_call_count, photo_call_count FROM places_monthly_usage")).one()
    assert tuple(row) == (15, 0)
