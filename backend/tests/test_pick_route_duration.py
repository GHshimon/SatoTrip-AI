"""
pick_route_duration の回帰テスト。

生成時に「OSRM実測が取れた区間だけ移動時間を上書きし、失敗（None / 座標欠損・API失敗で
返る source=="default" のダミー）時は Gemini の推測値（fallback）を維持する」段階的
フォールバックの心臓部。ここが壊れると、OSRM障害時に全区間が一律20分に潰れる、または
Geminiの非現実値（45km=45分等）がそのまま残る。
"""
from app.utils.route_service import pick_route_duration


def test_real_osrm_result_overrides_fallback():
    r = {"source": "osrm", "duration_minutes": 52.0}
    assert pick_route_duration(r, fallback_minutes=45) == 52


def test_walk_estimate_is_used():
    r = {"source": "osrm+walk_estimate", "duration_minutes": 82.4}
    # 四捨五入して採用
    assert pick_route_duration(r, fallback_minutes=15) == 82


def test_transit_estimate_is_used():
    r = {"source": "osrm+transit_estimate", "duration_minutes": 33.6}
    assert pick_route_duration(r, fallback_minutes=20) == 34


def test_default_dummy_falls_back_to_gemini_value():
    # OSRM/Google 双方失敗時の 0km・20分ダミー（source=="default"）は採用しない
    r = {"source": "default", "duration_minutes": 20}
    assert pick_route_duration(r, fallback_minutes=45) == 45


def test_none_result_falls_back():
    assert pick_route_duration(None, fallback_minutes=30) == 30


def test_missing_or_empty_source_falls_back():
    assert pick_route_duration({"duration_minutes": 99}, fallback_minutes=25) == 25
    assert pick_route_duration({"source": "", "duration_minutes": 99}, fallback_minutes=25) == 25


def test_non_numeric_duration_falls_back():
    r = {"source": "osrm", "duration_minutes": "約20分"}
    assert pick_route_duration(r, fallback_minutes=18) == 18
