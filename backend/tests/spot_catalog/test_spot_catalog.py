"""
独自スポットデータベースの取り込みのテスト

    cd backend && python -m pytest tests/spot_catalog

外へはつながない。TEST_DATABASE_URL に空の PostgreSQL を指定すると、SQL も実際に流して確かめる
（表を消して作り直すので、本番は指定しないこと）。
"""
import copy
import csv
import datetime as dt
import io
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(BACKEND / "scripts"))
import spot_catalog as sc  # noqa: E402

TODAY = dt.date(2026, 12, 31)


@pytest.fixture()
def catalog():
    return sc.load()


def find(catalog, name):
    return next(s for s in catalog["spots"] if s["name"] == name)


def test_first50_passes_and_two_wait_for_approval(catalog):
    assert sc.check(catalog) == []
    cities = [s["city"] for s in catalog["spots"]]
    assert {c: cities.count(c) for c in set(cities)} == {"鹿児島市": 20, "霧島市": 20, "南九州市": 10}
    waiting = {s["name"] for s in catalog["spots"] if s["approval"] != "approved"}
    assert waiting == {"維新ふるさと館", "薩摩英国館"}


def test_position_from_another_dataset_keeps_its_own_source(catalog):
    spot = find(catalog, "鹿児島県歴史・美術センター 黎明館")
    assert spot["facts"]["position"]["dataset"] == "462012_aed-kuniken"
    assert "https://data.bodik.jp/dataset/462012_aed-kuniken" in sc.to_sql(catalog, TODAY)
    spot["facts"]["position"]["dataset"] = "ない"
    assert any("position の公開データの出典がない" in p for p in sc.check(catalog))


@pytest.mark.parametrize("break_it, message", [
    (lambda s: s["facts"]["hours"].pop("source_url"), "出典か確認日がない"),
    (lambda s: s["facts"]["fee"].update(value=None), "未確認と値が合わない"),
    (lambda s: s["facts"]["website"].update(value="https://maps.google.com/?cid=1"), "Google の値"),
    (lambda s: s["facts"]["website"].update(value="https://www.google.co.jp/maps/place/x"), "Google の値"),
    (lambda s: s["facts"]["website"].update(value="javascript:alert(1)"), "URLが正しくない"),
    (lambda s: s["facts"]["hours"]["value"].update(open="18:00"), "営業時間が正しくない"),
    (lambda s: s["facts"].update(position={"value": {"lat": 35.6, "lng": 139.7}, "status": "open_data_only"}), "県の外"),
    (lambda s: s["facts"]["address"].update(value=None, status="unconfirmed"), "住所がない"),
])
def test_check_finds_broken_data(catalog, break_it, message):
    break_it(catalog["spots"][0])
    assert any(message in p for p in sc.check(catalog))
    with pytest.raises(ValueError):
        sc.to_sql(catalog, TODAY)


def test_same_row_twice_is_found(catalog):
    catalog["spots"].append(copy.deepcopy(catalog["spots"][0]))
    assert any("2回" in p for p in sc.check(catalog))


def test_opening_hours_only_when_certain(catalog):
    hours = sc.opening_hours(find(catalog, "ミュージアム知覧"))["weekdayDescriptions"]
    assert hours[0] == "月曜日: 09:00～17:00" and hours[2] == "水曜日: 定休日" and len(hours) == 7
    for name in ("照國神社", "「桜島」溶岩なぎさ公園足湯", "丸尾滝"):  # 受付時間だけ、日没まで、未確認
        assert "weekdayDescriptions" not in sc.opening_hours(find(catalog, name))


def test_every_closure_reaches_the_screen(catalog):
    for spot in catalog["spots"]:
        shown, closed = sc.opening_hours(spot), spot["facts"]["closed"]["value"]
        assert shown["closedText"] == (closed and closed["text"]) and len(shown["closures"]) == len(spot["closures"])
        # 年をまたぐ休みが文にあれば、日付でも持っている（「今日は休みの期間です」に使う）。
        # 公園はいつでも入れて記念館だけが休む石橋記念公園は別
        if closed and not closed["text"].startswith("記念館は") and re.search(r"12月\d+日〜1月\d+日", closed["text"]) and "営業" not in closed["text"]:
            assert shown["annualClosed"], spot["name"]
    zoo = sc.opening_hours(find(catalog, "鹿児島市平川動物公園"))
    assert zoo["closedText"] == "12月29日〜1月1日" and zoo["annualClosed"] == [["12-29", "01-01"]]


def test_business_status_follows_long_full_closures(catalog):
    museum = find(catalog, "維新ふるさと館")
    assert sc.business_status(museum, dt.date(2026, 12, 31)) == "CLOSED_TEMPORARILY"
    assert sc.business_status(museum, dt.date(2027, 1, 23)) == "OPERATIONAL"
    # 一部だけの休みと、年末年始の数日の休みでは、休業中にしない
    assert sc.business_status(find(catalog, "鹿児島県歴史・美術センター 黎明館"), TODAY) == "OPERATIONAL"
    assert sc.business_status(find(catalog, "黒酢の郷 桷志田"), TODAY) == "OPERATIONAL"


def test_quote():
    assert sc.q("it's") == "'it''s'"
    assert sc.q(None) == "NULL" and sc.q(True) == "TRUE" and sc.q(1.5) == "1.5"


def test_open_data_columns_become_one_shape():
    kagoshima = sc.to_common("462012_kankojoho", {
        "管理ID": 22, "名称": "維新ふるさと館", "場所": "加治屋町23-1", "電話番号": "099-239-7700", "ホームページ": ""})
    assert kagoshima == {"row": "22", "name": "維新ふるさと館", "address": "鹿児島県鹿児島市加治屋町23-1",
                         "phone": "099-239-7700", "website": None}
    minamikyushu = sc.to_common("462233_tourism", {
        "NO": 5, "名称": "ミュージアム知覧", "住所": "鹿児島県南九州市知覧町郡17880番地", "緯度": 31.36, "経度": 130.43,
        "開始時間": "09:00:00", "終了時間": "17:00:00", "利用可能曜日": "月火木金土日"})
    assert minamikyushu["open"] == "09:00" and minamikyushu["address"] == "鹿児島県南九州市知覧町郡17880番地"


def test_list_has_every_spot(catalog):
    stream = io.StringIO()
    sc.write_list(catalog, stream)
    rows = list(csv.reader(io.StringIO(stream.getvalue())))
    assert len(rows) == 51 and {len(r) for r in rows} == {11}


# --- PostgreSQL ------------------------------------------------------------

URL = os.environ.get("TEST_DATABASE_URL")
needs_postgres = pytest.mark.skipif(not (URL and URL.startswith("postgres") and shutil.which("psql")),
                                    reason="TEST_DATABASE_URL（PostgreSQL）と psql が要る")
# 本番の spots と同じ列
SPOTS = """
DROP TABLE IF EXISTS spot_facts, spot_closures, spot_topics, spot_google_links, spots CASCADE;
CREATE TABLE spots (id varchar PRIMARY KEY, name varchar NOT NULL, description text, area varchar, category varchar,
 duration_minutes integer, rating float8, image varchar, price float8, tags json, latitude float8, longitude float8,
 created_at timestamptz DEFAULT now(), updated_at timestamptz, address text, place_id text UNIQUE, phone text,
 website text, source_videos jsonb, source varchar, verification_status varchar DEFAULT 'unverified',
 verified_at timestamp, verification_score float8, business_status varchar, rating_count integer, price_level integer,
 price_range_min integer, price_range_max integer, opening_hours json, description_source varchar,
 field_provenance json, rejected_reason varchar);
INSERT INTO spots (id, name, rating) VALUES ('old-1', '前からあるスポット', 4.2);
"""


def psql(sql):
    done = subprocess.run(["psql", URL, "-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1"], input=sql,
                          capture_output=True, text=True)
    assert done.returncode == 0, done.stderr
    return done.stdout.strip()


@needs_postgres
def test_sql_on_postgres(catalog):
    migration = (BACKEND / "migrations" / "20261231_spot_catalog.sql").read_text(encoding="utf-8")
    psql(SPOTS + migration + migration)          # 2回流しても同じ
    psql(sc.to_sql(catalog, TODAY))
    before = psql("SELECT count(*), sum(jsonb_array_length(jsonb_build_array(value))) FROM spot_facts")
    psql(sc.to_sql(catalog, TODAY))              # 取り込み直しても増えない
    assert psql("SELECT count(*), sum(jsonb_array_length(jsonb_build_array(value))) FROM spot_facts") == before
    assert psql("SELECT count(*) FROM spots WHERE source = 'open_data'") == "50"
    # 前からあるスポットは変わらない
    assert psql("SELECT name, rating, source IS NULL FROM spots WHERE id = 'old-1'") == "前からあるスポット|4.2|t"
    # 公開の条件（verified / unverified）に合うのは、承認した48件だけ
    public = "SELECT count(*) FROM spots WHERE source = 'open_data' AND verification_status IN ('verified','unverified')"
    assert psql(public) == "48"
    # Google 由来の項目は空のまま
    assert psql("SELECT count(*) FROM spots WHERE source = 'open_data' AND (place_id IS NOT NULL OR rating IS NOT NULL "
                "OR price_level IS NOT NULL OR source_videos IS NOT NULL)") == "0"
    assert psql("SELECT count(*) FROM pg_class WHERE relrowsecurity AND relname LIKE 'spot\\_%'") == "4"
    # 承認を取り消して取り込み直すと、非公開に戻る
    find(catalog, "知覧特攻平和会館")["approval"] = "pending"
    psql(sc.to_sql(catalog, TODAY))
    assert psql(public) == "47"
