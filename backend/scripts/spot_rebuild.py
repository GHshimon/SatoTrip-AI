"""
前からある17件を、公開データと公式サイトの値で作り直す（docs/design/SPOT_CATALOG.md「前からの17件」）

    python scripts/spot_rebuild.py check      # 中身の点検
    python scripts/spot_rebuild.py sql        # 本番用のSQL（画面に出すだけ。DBにはつながない）
    python scripts/spot_rebuild.py rollback   # 元に戻すSQL
    python scripts/spot_rebuild.py cleanup    # 控えを消すSQL（2週間たって問題がなければ）

--no-plans を付けると、保存済みプランには触らない。Python の標準機能だけで動く。SQL は手で実行する。
"""
import argparse
import datetime as dt
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import spot_catalog as sc  # noqa: E402

REBUILD = sc.CATALOG.with_name("kagoshima_rebuild17.json")

# 作り直す行でも隠す行でも、必ず空にする列（Google の値、AIが付けたタグと金額、動画の題名）
CLEARED = ("rating", "rating_count", "price", "price_level", "price_range_min", "price_range_max", "tags",
           "source_videos", "verification_score")
# 隠す行は、別の施設のものだった値も空にする
CLEARED_WHEN_HIDDEN = CLEARED + ("address", "phone", "website", "latitude", "longitude", "place_id", "image",
                                 "opening_hours", "business_status", "field_provenance", "verified_at")
# 写真の参照。サーバーは place_id だけを使うので、期限のある写真の名前は残さない
PHOTO = "'/api/spots/photo?ref=places%2F' || place_id || '%2Fphotos%2Fcurrent'"


def load():
    return sc.load(REBUILD)


def check(catalog):
    problems = sc.check(catalog)
    ids = [s["id"] for s in catalog["spots"]] + [h["id"] for h in catalog["hide"]]
    if len(ids) != 17 or len(set(ids)) != 17:
        problems.append("17件そろっていないか、同じIDが2回ある")
    problems += [f'{h["name"]}: 隠す理由がない' for h in catalog["hide"] if not h["reason"]]
    return problems


def ids_sql(rows):
    return "(" + ", ".join(sc.q(r["id"]) for r in rows) + ")"


def clear(columns, where, extra=""):
    return f"UPDATE spots SET {', '.join(f'{c} = NULL' for c in columns)}{extra}, updated_at = now() WHERE id IN {where};"


def without_key(column):
    """控えに Google の鍵を残さない。古い写真のURLは、今の画面が使っている形に直して控える"""
    return (f"CASE WHEN {column} ~ '^https://places[.]googleapis[.]com/v1/places/[^/?]+/photos/[^/?]+/media' "
            f"THEN '/api/spots/photo?ref=' || replace(substring({column} from '/v1/(places/[^/?]+/photos/[^/?]+)/media'), "
            f"'/', '%2F') WHEN {column} ~ '[?&]key=' THEN NULL ELSE {column} END")


def to_sql(catalog, today, plans=True):
    """1つのトランザクション。前提が違えば何も変えずに止まる"""
    problems = check(catalog)
    if problems:
        raise ValueError("\n".join(problems))
    keep, hide = ids_sql(catalog["spots"]), ids_sql(catalog["hide"])
    every = ids_sql(catalog["spots"] + catalog["hide"])
    photo = ids_sql([s for s in catalog["spots"] if s["keep_photo"]])
    no_photo = [s for s in catalog["spots"] if not s["keep_photo"]]
    out = [
        "-- backend/scripts/spot_rebuild.py が作ったSQL。前からの17件を作り直す",
        "SET standard_conforming_strings = on;", "BEGIN;",
        "LOCK TABLE spots, plans IN SHARE ROW EXCLUSIVE MODE;",
        f"DO $$ BEGIN IF (SELECT count(*) FROM spots WHERE id IN {every} AND coalesce(source, '') "
        "NOT IN ('open_data', 'official')) <> 17 THEN RAISE EXCEPTION '前の17件がそろっていないか、もう作り直してある'; "
        "END IF; END $$;",
        "-- 控え。Supabase の公開APIからは読めない",
        f"CREATE TABLE rebuild17_spots AS SELECT * FROM spots WHERE id IN {every};",
        f"UPDATE rebuild17_spots SET image = {without_key('image')};",
        "ALTER TABLE rebuild17_spots ENABLE ROW LEVEL SECURITY;",
        "-- 作り直す",
        clear(CLEARED, keep),
        *sc.spot_statements(catalog, today),
        f"UPDATE spots SET image = {PHOTO} WHERE id IN {photo};",
        *([f"UPDATE spots SET image = NULL, place_id = NULL WHERE id IN {ids_sql(no_photo)};"] if no_photo else []),
        "-- 公的な出典がないものは隠す（行は消さない）",
        clear(CLEARED_WHEN_HIDDEN, hide, ", verification_status = 'needs_review'"),
    ]
    if plans:
        out += plan_statements(every, hide)
    return "\n".join(out + ["COMMIT;"]) + "\n"


def plan_statements(every, hide):
    """プランの中の写しを直す。名前と説明は作り直した行だけ新しくし、順番、時刻、メモ、滞在時間は変えない"""
    hits = f"EXISTS (SELECT 1 FROM jsonb_array_elements(p.spots::jsonb) x WHERE x->>'spotId' IN {every})"
    fresh = ("jsonb_build_object('name', s.name, 'description', s.description, 'area', s.area, 'category', s.category, "
             "'source', s.source, 'image', coalesce(s.image, ''), 'rating', NULL, 'tags', '[]'::jsonb)")
    return [
        "-- 保存済みプランの控え",
        f"CREATE TABLE rebuild17_plans AS SELECT id, spots::jsonb AS spots, thumbnail, revision FROM plans p WHERE {hits};",
        "UPDATE rebuild17_plans p SET thumbnail = " + without_key("thumbnail") + ", spots = (SELECT jsonb_agg("
        "CASE WHEN e->'spot'->>'image' IS NULL THEN e ELSE jsonb_set(e, '{spot,image}', "
        f"coalesce(to_jsonb({without_key("(e->'spot'->>'image')")}), '\"\"'::jsonb)) END ORDER BY n) "
        "FROM jsonb_array_elements(p.spots) WITH ORDINALITY t(e, n));",
        "ALTER TABLE rebuild17_plans ENABLE ROW LEVEL SECURITY;",
        "-- 評価、位置、写真のURLの写しを外す。開いたままの画面が古い写しで上書きしないよう、版を1つ進める",
        "UPDATE plans p SET revision = p.revision + 1, spots = (SELECT jsonb_agg(CASE "
        f"WHEN s.id IS NULL OR s.id NOT IN {every} THEN e "
        f"WHEN s.id IN {hide} THEN jsonb_set(e, '{{spot}}', (e->'spot') - 'location' "
        "|| '{\"rating\": null, \"image\": \"\", \"tags\": []}'::jsonb) "
        f"ELSE jsonb_set(e, '{{spot}}', (e->'spot') - 'location' || {fresh} || "
        "CASE WHEN s.latitude IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('location', "
        "jsonb_build_object('lat', s.latitude, 'lng', s.longitude)) END) END ORDER BY n) "
        "FROM jsonb_array_elements(p.spots::jsonb) WITH ORDINALITY t(e, n) LEFT JOIN spots s ON s.id = e->>'spotId')::json, "
        "thumbnail = CASE WHEN thumbnail ~ 'places([.]googleapis|%2F|/)' THEN coalesce((SELECT s.image FROM spots s WHERE "
        "s.place_id IS NOT NULL AND s.image IS NOT NULL AND position(s.place_id in thumbnail) > 0 LIMIT 1), '') "
        f"ELSE thumbnail END WHERE {hits};",
    ]


def rollback_sql(plans=True):
    """控えから戻す。写真のURLは鍵を外した形で戻る（画面の見え方は同じ）"""
    columns = [
        "name", "description", "area", "category", "duration_minutes", "rating", "image", "price", "tags", "latitude",
        "longitude", "updated_at", "address", "place_id", "phone", "website", "source_videos", "source",
        "verification_status", "verified_at", "verification_score", "business_status", "rating_count", "price_level",
        "price_range_min", "price_range_max", "opening_hours", "description_source", "field_provenance", "rejected_reason"]
    out = ["-- 前からの17件を、作り直す前に戻す", "BEGIN;",
           "UPDATE spots s SET " + ", ".join(f"{c} = b.{c}" for c in columns) + " FROM rebuild17_spots b WHERE s.id = b.id;",
           "DELETE FROM spot_facts WHERE spot_id IN (SELECT id FROM rebuild17_spots);",
           "DELETE FROM spot_closures WHERE spot_id IN (SELECT id FROM rebuild17_spots);"]
    if plans:
        out += ["-- 作り直したあとに本人が編集したプランは、上書きしないで残す",
                "UPDATE plans p SET spots = b.spots::json, thumbnail = b.thumbnail, revision = p.revision + 1 "
                "FROM rebuild17_plans b WHERE p.id = b.id AND p.revision = b.revision + 1;",
                "DROP TABLE rebuild17_plans;"]
    return "\n".join(out + ["DROP TABLE rebuild17_spots;", "COMMIT;"]) + "\n"


def main(argv=None):
    parser = argparse.ArgumentParser(description="前からの17件の作り直し")
    parser.add_argument("command", choices=["check", "sql", "rollback", "cleanup"])
    parser.add_argument("--no-plans", action="store_true")
    parser.add_argument("--today", type=dt.date.fromisoformat, default=dt.date.today())
    args = parser.parse_args(argv)
    if args.command == "check":
        problems = check(load())
        print("\n".join(problems) or "17件、問題なし")
        return 1 if problems else 0
    if args.command == "sql":
        sys.stdout.write(to_sql(load(), args.today, not args.no_plans))
    elif args.command == "rollback":
        sys.stdout.write(rollback_sql(not args.no_plans))
    else:
        print("DROP TABLE IF EXISTS rebuild17_spots, rebuild17_plans;")
    return 0


if __name__ == "__main__":
    sys.exit(main())
