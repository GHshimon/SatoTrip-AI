"""
独自スポットデータベースの取り込み（docs/design/SPOT_CATALOG.md）

    python scripts/spot_catalog.py check    # 中身の点検
    python scripts/spot_catalog.py list     # 承認用の一覧（CSV）
    python scripts/spot_catalog.py sql      # 取り込み用のSQL（画面に出すだけ。DBにはつながない）
    python scripts/spot_catalog.py fetch 462233_tourism   # 公開データを共通の形で読む

Python の標準機能だけで動く。SQL は手で実行する。
"""
import argparse
import csv
import datetime as dt
import json
import re
import sys
import urllib.parse
import urllib.request
import uuid
from pathlib import Path

CATALOG = Path(__file__).resolve().parent.parent / "spot_catalog" / "kagoshima_first50.json"
API = "https://data.bodik.jp/api/3/action/datastore_search"
NAMESPACE = uuid.UUID("6f1f1c52-7f0e-5f0b-9f5e-2f1f0c6b7a10")  # 変えると全スポットのIDが変わる

FIELDS = ("address", "phone", "position", "website", "hours", "closed", "fee")
REVIEW_DAYS = {"address": 365, "position": 365, "hours": 90, "closed": 90, "fee": 90, "phone": 30, "website": 30}
CATEGORIES = {"History", "Nature", "Food", "Culture", "Shopping", "Art", "Relax", "Tourism", "Experience",
              "Event", "HotSpring", "ScenicView", "Cafe", "Hotel", "Drink", "Fashion", "Date", "Drive"}
WEEKDAYS = "月火水木金土日"
FULL_SCOPES = {"全館", "全体"}
KAGOSHIMA_BOUNDS = (27.0, 32.4, 128.3, 131.3)  # 南, 北, 西, 東
# Google とその地図の値は、候補にも裏取りにも使わない
FORBIDDEN_HOSTS = re.compile(r"(^|\.)(google\.[a-z.]+|goo\.gl|googleapis\.com)$")

# 市町村ごとの項目名 → 共通の項目名
COLUMNS = {
    "462012_kankojoho": {"row": "管理ID", "name": "名称", "address": "場所", "phone": "電話番号", "website": "ホームページ"},
    "462187_tourism": {"row": "ID", "name": "名称", "address": "所在地_連結表記", "lat": "緯度", "lng": "経度",
                       "phone": "連絡先電話番号", "website": "URL", "open": "開始時間", "close": "終了時間",
                       "weekdays": "利用可能曜日"},
    "462233_tourism": {"row": "NO", "name": "名称", "address": "住所", "lat": "緯度", "lng": "経度",
                       "phone": "連絡先電話番号", "website": "URL", "open": "開始時間", "close": "終了時間",
                       "weekdays": "利用可能曜日"},
}
ADDRESS_PREFIX = {"462012_kankojoho": "鹿児島県鹿児島市"}


def load(path=CATALOG):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def spot_id(spot):
    """公開データの行から決まるID。取り込み直しても変わらない。前からあるスポットは元のIDのまま"""
    return spot.get("id") or str(uuid.uuid5(NAMESPACE, spot["key"]))


def spot_source(spot):
    """公開データの値を1つでも使っていれば open_data（出典の表示が要る）。なければ official"""
    from_open_data = any(f["status"] == "open_data_only" for f in spot["facts"].values())
    return "open_data" if spot["dataset"] or from_open_data else "official"


# --- 点検 -----------------------------------------------------------------

def check(catalog):
    """決まりに反するところを文で返す。空なら合格"""
    problems, seen = [], set()
    for spot in catalog["spots"]:
        where = f'{spot.get("name")}（{spot.get("key")}）'

        def bad(message):
            problems.append(f"{where}: {message}")

        if spot["key"] in seen:
            bad("同じ行が2回ある")
        seen.add(spot["key"])
        if spot["dataset"] is not None and spot["dataset"] not in catalog["datasets"]:
            bad("公開データの出典がない")
        if spot["category"] not in CATEGORIES:
            bad(f'分類「{spot["category"]}」は画面にない')
        if spot["approval"] not in ("pending", "approved", "rejected"):
            bad("承認の状態が正しくない")
        if not spot["facts"].get("address", {}).get("value"):
            bad("住所がない")
        for field, fact in spot["facts"].items():
            if field not in FIELDS:
                bad(f"知らない項目 {field}")
            if fact["status"] not in ("confirmed", "open_data_only", "unconfirmed"):
                bad(f"{field} の状態が正しくない")
            dataset = fact.get("dataset", spot["dataset"])
            if dataset not in catalog["datasets"] and (dataset or fact["status"] == "open_data_only"):
                bad(f"{field} の公開データの出典がない")
            if (fact["status"] == "unconfirmed") != (fact["value"] is None):
                bad(f"{field} の未確認と値が合わない")
            if fact["status"] == "confirmed" and not (fact.get("source_url") and fact.get("checked_at")):
                bad(f"{field} に出典か確認日がない")
        for url in _urls(spot):
            parsed = urllib.parse.urlparse(url)
            if parsed.scheme not in ("http", "https") or not parsed.hostname:
                bad(f"URLが正しくない {url}")
            elif FORBIDDEN_HOSTS.search(parsed.hostname):
                bad(f"Google の値は出典にできない {url}")
        position = spot["facts"].get("position", {}).get("value")
        if position:
            south, north, west, east = KAGOSHIMA_BOUNDS
            if not (south <= position["lat"] <= north and west <= position["lng"] <= east):
                bad("位置が鹿児島県の外にある")
        hours = spot["facts"].get("hours", {}).get("value")
        if hours:
            times = [hours.get(name) for name in ("open", "last_entry", "close") if hours.get(name)]
            if any(not re.fullmatch(r"[0-2]\d:[0-5]\d", t) for t in times) or times != sorted(times):
                bad("営業時間が正しくない")
        for closure in spot["closures"]:
            if closure["to"] and closure["to"] < closure["from"]:
                bad("臨時休館の終わりが始まりより前")
    return problems


def _urls(spot):
    for fact in spot["facts"].values():
        if fact.get("source_url"):
            yield fact["source_url"]
    if spot["facts"].get("website", {}).get("value"):
        yield spot["facts"]["website"]["value"]
    for closure in spot["closures"]:
        yield closure["source_url"]


# --- 今の画面で使える形にする -----------------------------------------------

def opening_hours(spot):
    """画面とプランづくりに出す時間と休み（src/data/spotHours.ts が読む）

    曜日の表だけでは年末年始や「第3月曜」の休みが抜けるので、休みの文と臨時休館を必ず一緒に入れる。
    曜日の表は、開店と閉店がそろい、受付などの条件つきでないときだけ作る。
    """
    hours, closed = spot["facts"]["hours"]["value"], spot["facts"]["closed"]["value"] or {}
    result = {
        "hoursText": hours_text(spot) if hours else None,
        "closedText": closed.get("text"),
        "annualClosed": closed.get("annual", []),
        "closures": [{"from": c["from"], "to": c["to"], "scope": c["scope"], "isFull": c["scope"] in FULL_SCOPES,
                      "reason": c["reason"]} for c in spot["closures"]],
        "checkedOn": min((spot["facts"][f]["checked_at"] for f in ("hours", "closed")
                          if spot["facts"][f].get("checked_at")), default=None),
    }
    if hours and not hours.get("label") and hours["open"] and hours["close"]:
        days = closed.get("weekdays", [])
        result["weekdayDescriptions"] = [
            f"{day}曜日: " + ("定休日" if day in days else f'{hours["open"]}～{hours["close"]}') for day in WEEKDAYS]
    return result


def business_status(spot, today):
    """全体の休みが7日を超えて続く間だけ、休業中にする（年末年始は臨時休館の表だけに入れる）"""
    for c in spot["closures"]:
        start = dt.date.fromisoformat(c["from"])
        end = dt.date.fromisoformat(c["to"]) if c["to"] else None
        if c["scope"] in FULL_SCOPES and start <= today and (end is None or (end >= today and (end - start).days > 7)):
            return "CLOSED_TEMPORARILY"
    return "OPERATIONAL"


# --- SQL -------------------------------------------------------------------

def q(value):
    """SQLの値にする"""
    if value is None:
        return "NULL"
    if isinstance(value, bool):
        return "TRUE" if value else "FALSE"
    if isinstance(value, (int, float)):
        return repr(value)
    if isinstance(value, (dict, list)):
        value = json.dumps(value, ensure_ascii=False)
    if "\x00" in value:
        raise ValueError("使えない文字がある")
    return "'" + value.replace("'", "''") + "'"


def to_sql(catalog, today):
    """取り込みのSQL。承認していないスポットは needs_review で入り、一覧にもプランにも出ない"""
    problems = check(catalog)
    if problems:
        raise ValueError("\n".join(problems))
    return "\n".join(["-- backend/scripts/spot_catalog.py が作ったSQL。先に migrations/20261231_spot_catalog.sql を実行する",
                      "SET standard_conforming_strings = on;", "BEGIN;", *spot_statements(catalog, today), "COMMIT;"]) + "\n"


def spot_statements(catalog, today):
    out = []
    for spot in catalog["spots"]:
        facts, sid = spot["facts"], spot_id(spot)
        status = {"approved": "verified", "pending": "needs_review", "rejected": "rejected"}[spot["approval"]]
        value = {field: facts.get(field, {}).get("value") for field in FIELDS}
        position = value["position"] or {}
        row = {
            "id": sid, "name": spot["name"], "description": spot["description"], "description_source": "ai",
            "area": f'鹿児島県{spot["city"]}', "address": value["address"], "category": spot["category"],
            "latitude": position.get("lat"), "longitude": position.get("lng"), "phone": value["phone"],
            "website": value["website"], "source": spot_source(spot), "verification_status": status,
            "business_status": business_status(spot, today), "opening_hours": opening_hours(spot),
            "verified_at": max((f["checked_at"] for f in facts.values() if f.get("checked_at")), default=None),
            "rejected_reason": "admin" if status == "rejected" else None,
            "field_provenance": {field: fact["status"] for field, fact in facts.items()},
        }
        names = list(row)
        out.append(f"INSERT INTO spots ({', '.join(names)}) VALUES ({', '.join(q(row[n]) for n in names)})\n"
                   "ON CONFLICT (id) DO UPDATE SET "
                   + ", ".join(f"{n} = EXCLUDED.{n}" for n in names if n != "id") + ", updated_at = now();")
        # このスポットの出典と休みは、毎回まるごと入れ替える
        out.append(f"DELETE FROM spot_facts WHERE spot_id = {q(sid)};")
        for field, fact in facts.items():
            checked = fact.get("checked_at")
            from_open_data = fact["status"] == "open_data_only"
            # 位置などを同じ市の別の公開データから取ったときは、fact の dataset がその出典
            dataset = catalog["datasets"].get(fact.get("dataset", spot["dataset"]))
            due = None
            if fact["value"] is not None:
                base = dt.date.fromisoformat(checked or catalog["prepared_on"])
                due = (base + dt.timedelta(days=REVIEW_DAYS[field])).isoformat()
            as_json = None if fact["value"] is None else json.dumps(fact["value"], ensure_ascii=False)
            od = fact.get("open_data_value")
            cells = [sid, field, as_json, fact["status"],
                     f'{dataset["municipality"]}「{dataset["title"]}」' if from_open_data else None,
                     dataset["url"] if from_open_data else fact.get("source_url"),
                     dataset["license"] if from_open_data else None,
                     None if od is None else json.dumps(od, ensure_ascii=False),
                     fact.get("note"), checked, due]
            out.append("INSERT INTO spot_facts (spot_id, field, value, status, source_name, source_url, license, "
                       f"open_data_value, note, checked_at, review_due) VALUES ({', '.join(q(c) for c in cells)});")
        out.append(f"DELETE FROM spot_closures WHERE spot_id = {q(sid)};")
        for c in spot["closures"]:
            cells = [sid, c["from"], c["to"], c["scope"], c["scope"] in FULL_SCOPES, c["reason"], c["source_url"]]
            out.append("INSERT INTO spot_closures (spot_id, starts_on, ends_on, scope, is_full, reason, source_url) "
                       f"VALUES ({', '.join(q(c) for c in cells)});")
    return out


# --- 承認用の一覧 ------------------------------------------------------------

def hours_text(spot):
    fact = spot["facts"]["hours"]
    hours = fact["value"]
    if not hours:
        return "未確認"
    text = hours.get("label", "")
    if hours["open"]:
        text = f'{text} {hours["open"]}〜{hours["close"] or ""}'.strip()
    if hours.get("last_entry"):
        text += f'（入場{hours["last_entry"]}まで）'
    return "。".join(filter(None, [text, hours.get("note")]))


def write_list(catalog, stream):
    writer = csv.writer(stream)
    writer.writerow(["番号", "市", "名前", "時間", "休み", "料金", "臨時休館", "公開データと違った点", "気づき", "出典", "承認"])
    for number, spot in enumerate(catalog["spots"], 1):
        facts = spot["facts"]
        closures = " / ".join(f'{c["scope"]} {c["from"]}〜{c["to"] or "未定"} {c["reason"]}' for c in spot["closures"])
        changed = "、".join(field for field, fact in facts.items() if "open_data_value" in fact)
        source = next((f["source_url"] for name in ("hours", "address") for f in [facts[name]] if f.get("source_url")), "")
        writer.writerow([number, spot["city"], spot["name"], hours_text(spot),
                         (facts["closed"]["value"] or {}).get("text", "未確認"), facts["fee"]["value"] or "未確認",
                         closures, changed, " ".join(spot["notes"]), source, spot["approval"]])


# --- 公開データを読む ---------------------------------------------------------

def to_common(dataset, record):
    """市町村ごとに違う項目名を、共通の形にそろえる"""
    columns = COLUMNS[dataset]
    row = {}
    for common, original in columns.items():
        value = record.get(original)
        value = value.strip() if isinstance(value, str) else value
        row[common] = None if value == "" else value
    row["row"] = str(row["row"])
    if row.get("address"):
        prefix = ADDRESS_PREFIX.get(dataset, "")
        if not row["address"].startswith("鹿児島県"):
            row["address"] = prefix + row["address"]
    for name in ("open", "close"):
        if row.get(name):
            row[name] = row[name][:5]
    return row


def fetch(dataset, resource_id, page=100):
    rows = []
    while True:
        query = urllib.parse.urlencode({"resource_id": resource_id, "limit": page, "offset": len(rows)})
        with urllib.request.urlopen(f"{API}?{query}", timeout=30) as response:
            records = json.load(response)["result"]["records"]
        rows += [to_common(dataset, record) for record in records]
        if len(records) < page:
            return rows


def main(argv=None):
    parser = argparse.ArgumentParser(description="独自スポットデータベースの取り込み")
    parser.add_argument("command", choices=["check", "list", "sql", "fetch"])
    parser.add_argument("dataset", nargs="?", choices=sorted(COLUMNS))
    parser.add_argument("--today", type=dt.date.fromisoformat, default=dt.date.today())
    args = parser.parse_args(argv)
    catalog = load()
    if args.command == "check":
        problems = check(catalog)
        print("\n".join(problems) or f'{len(catalog["spots"])}件、問題なし')
        return 1 if problems else 0
    if args.command == "list":
        write_list(catalog, sys.stdout)
    elif args.command == "sql":
        sys.stdout.write(to_sql(catalog, args.today))
    else:
        if not args.dataset:
            parser.error("fetch には公開データの名前が要る")
        json.dump(fetch(args.dataset, catalog["datasets"][args.dataset]["resource_id"]), sys.stdout,
                  ensure_ascii=False, indent=1)
    return 0


if __name__ == "__main__":
    sys.exit(main())
