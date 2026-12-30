"""
旅程の土台のテスト

外部API（経路、AI、決済）は呼ばない。DBは既定で一時ファイルの SQLite。
PostgreSQL でも確かめるときは TEST_DATABASE_URL に、空のテスト用DBを指定する:

    cd backend && TEST_DATABASE_URL=postgresql://localhost/satotrip_test python -m pytest tests/itinerary

本番のDBは指定しないこと（テーブルを消して作り直す）。
"""
import os
import tempfile
import uuid

import pytest

_tmp = tempfile.mkdtemp(prefix="satotrip-test-")
os.environ["DATABASE_URL"] = os.environ.get("TEST_DATABASE_URL") or f"sqlite:///{_tmp}/test.db"
os.environ["JWT_SECRET_KEY"] = "test-only-" + "x" * 40
os.environ["ENVIRONMENT"] = "development"
for _name in ("GEMINI_API_KEY", "GOOGLE_MAPS_API_KEY", "STRIPE_SECRET_KEY"):
    os.environ[_name] = ""


def visit(vid, day, start, stay, travel=None, mode="walk", **extra):
    """plans.spots の1要素"""
    item = {
        "id": vid, "spotId": f"spot-{vid}", "day": day, "startTime": start,
        "transportMode": mode, "isMustVisit": False,
        "spot": {
            "id": f"spot-{vid}", "name": vid, "category": "Culture", "durationMinutes": stay,
            "image": "", "tags": [], "location": {"lat": 31.6, "lng": 130.5},
        },
    }
    if travel is not None:
        item["transportDuration"] = travel
    item.update(extra)
    return item


@pytest.fixture()
def no_network(monkeypatch):
    """経路サービスにつながらない状態にする"""
    def refuse(*args, **kwargs):
        raise ConnectionError("テスト中は外へつながない")
    monkeypatch.setattr("requests.get", refuse)
    monkeypatch.setattr("app.utils.route_service.log_error", lambda *a, **k: None)
    monkeypatch.setattr("app.utils.route_service._route_cache", {})


@pytest.fixture()
def database(no_network):
    from app.utils.database import Base, engine, init_db
    import app.main  # noqa: F401  全モデルを読み込む（本番の起動と同じ）
    Base.metadata.drop_all(bind=engine)
    init_db()
    yield engine
    engine.dispose()


@pytest.fixture()
def db(database):
    from app.utils.database import SessionLocal
    session = SessionLocal()
    yield session
    session.close()


@pytest.fixture()
def client(database):
    # with で囲まない: 起動処理（裏での init_db）をテストと並行させない
    from fastapi.testclient import TestClient
    from app.main import app
    return TestClient(app)


@pytest.fixture()
def make_user(db):
    from app.models.user import User
    from app.utils.jwt_manager import generate_token

    def make(name):
        user = User(id=str(uuid.uuid4()), username=name, name=name, email=f"{name}@example.com",
                    hashed_password="x", is_active=True)
        db.add(user)
        db.commit()
        token = generate_token(user.id, user.username, user.email)
        return user, {"Authorization": f"Bearer {token}"}
    return make


@pytest.fixture()
def make_plan(db):
    from app.services.plan_service import create_plan

    def make(user, spots, days=3, **extra):
        return create_plan(db, user.id, {"title": "霧島の旅", "area": "霧島", "days": days, "spots": spots, **extra}).id
    return make
