"""スポットの写真の中継（GET /api/spots/photo）。Google へはつながない。

準備（database）を共有するため、旅程のテストと同じ場所に置く。
"""
from concurrent.futures import ThreadPoolExecutor

import pytest
import requests
from fastapi.testclient import TestClient

OLD_NAME = "places/PLACE1/photos/OLD"
NEW_NAME = "places/PLACE1/photos/NEW"
KEY = "test-google-key"


class FakeResponse:
    def __init__(self, status=200, body=None, content=b"", content_type="application/json"):
        self.status_code, self._body, self.content = status, body, content
        self.headers = {"Content-Type": content_type}

    def json(self):
        return self._body

    def raise_for_status(self):
        if self.status_code >= 400:
            raise requests.HTTPError(f"{self.status_code}")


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
        details = FakeResponse(body={"photos": [{"name": NEW_NAME}]})
        media = FakeResponse(body={"photoUri": "https://images.example/1"})

    def get(url, headers=None, params=None, timeout=None):
        Google.calls.append((url, headers or {}, params or {}))
        if url.endswith("/v1/places/PLACE1"):
            return Google.details
        if url.endswith(f"/{NEW_NAME}/media"):
            return Google.media
        if url == "https://images.example/1":
            return FakeResponse(content=b"JPEG", content_type="image/jpeg")
        raise AssertionError(f"想定していない呼び出し: {url}")

    Google.calls = []
    monkeypatch.setattr("requests.get", get)
    return Google


@pytest.fixture()
def client(google):
    import app.main
    return TestClient(app.main.app)


def photo(client, ref=OLD_NAME):
    return client.get("/api/spots/photo", params={"ref": ref})


def used():
    from app.models.places_usage import PlacesMonthlyUsage
    from app.utils.database import SessionLocal
    with SessionLocal() as db:
        return sum(row.photo_call_count for row in db.query(PlacesMonthlyUsage))


def test_expired_name_is_replaced_with_a_new_one(client, google):
    res = photo(client)
    assert (res.status_code, res.content, res.headers["content-type"]) == (200, b"JPEG", "image/jpeg")
    assert "max-age" in res.headers["cache-control"]
    assert not any("OLD" in url for url, _, _ in google.calls)
    # photos だけなら Details は無料。項目を足すと課金の区分が上がる
    assert google.calls[0][1]["X-Goog-FieldMask"] == "photos"
    assert used() == 1


def test_key_stays_out_of_urls_and_other_hosts(client, google):
    photo(client)
    for url, headers, params in google.calls:
        assert KEY not in url and KEY not in str(params)
        assert ("X-Goog-Api-Key" in headers) == url.startswith("https://places.googleapis.com/")


def test_only_registered_places_can_use_the_quota(client, google):
    assert photo(client, "places/OTHER/photos/X").status_code == 404
    assert photo(client, "https://evil.example/x").status_code == 400
    assert google.calls == []


def test_stops_at_the_monthly_limit(client, google, monkeypatch):
    from app.config import settings
    monkeypatch.setattr(settings, "PLACES_MONTHLY_PHOTO_SOFT_LIMIT", 2)
    assert [photo(client).status_code for _ in range(3)] == [200, 200, 503]
    assert used() == 2

    from app.services.places_usage_service import check_details_budget
    from app.utils.database import SessionLocal
    with SessionLocal() as db:
        usage = check_details_budget(db)
    assert (usage["photos_used"], usage["photos_soft_limit"], usage["used"]) == (2, 2, 0)


def test_failures_are_told_apart_and_not_counted(client, google, monkeypatch):
    from app.config import settings
    google.media = FakeResponse(status=403)
    assert photo(client).status_code == 502
    google.details = FakeResponse(body={})
    assert photo(client).status_code == 404
    monkeypatch.setattr(settings, "GOOGLE_MAPS_API_KEY", "")
    assert photo(client).status_code == 503
    assert used() == 0


def test_photos_loaded_together_are_all_counted(client, google):
    with ThreadPoolExecutor(8) as pool:
        codes = list(pool.map(lambda _: photo(client).status_code, range(16)))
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
