"""
スポットサービス
"""
from sqlalchemy.orm import Session
from sqlalchemy import or_
from app.models.spot import Spot
from itertools import zip_longest
from typing import Dict, List, Optional
from fastapi import HTTPException, status
from app.utils.areas import PREFECTURES, prefecture_of, split_areas
from app.utils.tag_normalizer import (
    normalize_tags,
    extract_tag_values,
    tags_to_dict_list,
    dict_list_to_tags,
    create_structured_tag,
    TagSource
)
from app.schemas.tag import TagCategory
import uuid


def create_spot(db: Session, spot_data: dict) -> Spot:
    """スポットを作成"""
    spot = Spot(
        id=str(uuid.uuid4()),
        name=spot_data["name"],
        description=spot_data.get("description"),
        area=spot_data.get("area"),
        address=spot_data.get("address"),
        category=spot_data.get("category"),
        duration_minutes=spot_data.get("duration_minutes"),
        rating=spot_data.get("rating"),
        image=spot_data.get("image"),
        price=spot_data.get("price"),
        tags=spot_data.get("tags"),
        latitude=spot_data.get("latitude"),
        longitude=spot_data.get("longitude"),
        place_id=spot_data.get("place_id"),
        phone=spot_data.get("phone"),
        website=spot_data.get("website"),
        source_videos=spot_data.get("source_videos"),
    )
    db.add(spot)
    db.commit()
    db.refresh(spot)
    return spot


def _apply_public_visibility_filter(query):
    """公開スポットのみに絞り込む共通フィルタ

    - verification_status は 'verified' と 'unverified' のみ公開する。
      'unverified' は既存データ移行の経過措置（移行完了後は 'verified' のみに
      絞る想定）。'needs_review' / 'rejected' は非公開。
    - business_status が 'CLOSED_PERMANENTLY'（恒久閉業）のスポットは除外する。
      未取得（NULL）や一時休業はここでは除外しない。
    """
    query = query.filter(Spot.verification_status.in_(("verified", "unverified")))
    query = query.filter(
        or_(
            Spot.business_status.is_(None),
            Spot.business_status != "CLOSED_PERMANENTLY",
        )
    )
    return query


def get_spots(
    db: Session,
    area: Optional[str] = None,
    category: Optional[str] = None,
    keyword: Optional[str] = None,
    skip: int = 0,
    limit: int = 100,
    include_unverified: bool = False
) -> List[Spot]:
    """スポット一覧を取得（フィルタリング対応）

    include_unverified=True のときのみ公開フィルタを外し全件対象にする
    （管理者用）。デフォルトは公開挙動（検証済み・閉業除外）。
    """
    query = db.query(Spot)

    # 公開クエリは未検証・閉業を除外（管理者は include_unverified で解除）
    if not include_unverified:
        query = _apply_public_visibility_filter(query)

    if area:
        query = query.filter(_area_filter(area))
    if category:
        query = query.filter(Spot.category == category)
    if keyword:
        query = query.filter(
            or_(
                Spot.name.contains(keyword),
                Spot.description.contains(keyword)
            )
        )
    
    return query.offset(skip).limit(limit).all()


def get_spot(db: Session, spot_id: str) -> Optional[Spot]:
    """スポットを取得"""
    return db.query(Spot).filter(Spot.id == spot_id).first()


def get_spots_by_area(
    db: Session,
    area: str,
    skip: int = 0,
    limit: int = 100,
    include_unverified: bool = False
) -> List[Spot]:
    """エリア別スポット取得

    include_unverified=True のときのみ公開フィルタを外す（管理者用）。
    """
    query = db.query(Spot)
    if not include_unverified:
        query = _apply_public_visibility_filter(query)
    return query.filter(
        Spot.area.contains(area)
    ).offset(skip).limit(limit).all()


def update_spot(db: Session, spot_id: str, spot_data: dict) -> Spot:
    """スポットを更新"""
    spot = get_spot(db, spot_id)
    if not spot:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="スポットが見つかりません"
        )
    
    # 更新
    for key, value in spot_data.items():
        if value is not None:
            setattr(spot, key, value)
    
    db.commit()
    db.refresh(spot)
    return spot


def delete_spot(db: Session, spot_id: str) -> bool:
    """スポットを削除"""
    spot = get_spot(db, spot_id)
    if not spot:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="スポットが見つかりません"
        )
    
    db.delete(spot)
    db.commit()
    return True


def map_themes_to_tags(themes: List[str]) -> List[str]:
    """テーマをタグにマッピング（後方互換性のため文字列リストを返す）"""
    theme_tag_map = {
        "食べ歩き": ["グルメ", "美食", "レストラン", "カフェ"],
        "歴史・文化": ["歴史", "文化", "史跡", "伝統"],
        "自然・絶景": ["自然", "絶景", "景色", "山", "海"],
        "SNS映え": ["SNS", "インスタ", "写真", "映え"],
        "アート": ["アート", "美術", "芸術", "ギャラリー"],
        "温泉・癒し": ["温泉", "癒し", "リラックス", "スパ"],
        "穴場スポット": ["穴場", "隠れ", "ローカル"],
        "体験・アクティビティ": ["体験", "アクティビティ", "アクション"]
    }
    tags = []
    for theme in themes:
        tags.extend(theme_tag_map.get(theme, [theme]))
    result = list(set(tags))  # 重複を除去
    return result


def map_themes_to_structured_tags(themes: List[str]) -> List[dict]:
    """テーマを構造化タグにマッピング"""
    tag_strings = map_themes_to_tags(themes)
    structured_tags = normalize_tags(tag_strings, source=TagSource.THEME)
    return tags_to_dict_list(structured_tags)


def _area_filter(area: str):
    """「鹿児島県・宮崎県」のように複数の地域が入っているときは、どれかに当たるスポットを通す

    area に市町村名だけが入っているスポットは、住所の県で見る。
    """
    conditions = []
    for part in split_areas(area) or [area]:
        conditions.append(Spot.area.contains(part))
        if part in PREFECTURES:
            conditions.append(Spot.address.startswith(part))
    return or_(*conditions)


def count_spots_by_prefecture(db: Session) -> Dict[str, int]:
    """公開しているスポットの数を、都道府県ごとに数える"""
    counts: Dict[str, int] = {}
    for area, address in _apply_public_visibility_filter(db.query(Spot.area, Spot.address)):
        prefecture = prefecture_of(area, address)
        if prefecture:
            counts[prefecture] = counts.get(prefecture, 0) + 1
    return counts


def get_spots_for_plan(
    db: Session,
    area: str,
    themes: List[str],
    limit: int = 100,
    selected: Optional[List[dict]] = None,
    town: Optional[str] = None,
) -> List[Spot]:
    """プラン生成用にスポットを取得する

    並びは、利用者が選んだスポット、行きたい町のスポット、残りの候補の順。
    - selected: 利用者が選んだスポット。地域やテーマに合わなくても、公開中なら必ず入れる
    - town: とくに行きたい町。絞り込まずに、先に並べる
    - area に複数の県があるときは、件数の多い県だけで埋まらないように取り、県ごとにまとめて並べる
    """
    visible = _apply_public_visibility_filter(db.query(Spot))
    chosen = _selected_spots(visible, selected or [])

    in_town: List[Spot] = []
    if town:
        in_town = visible.filter(
            _area_filter(area), or_(Spot.area.contains(town), Spot.address.contains(town))
        ).limit(limit).all()

    groups = [_area_spots(db, part, themes, limit) for part in split_areas(area) or [area]]
    fair = [spot for row in zip_longest(*groups) for spot in row if spot]
    first = {spot.id: spot for spot in chosen + in_town}
    kept = {**first, **{spot.id: spot for spot in fair if spot.id not in first}}
    kept = dict(list(kept.items())[:max(limit, len(chosen))])
    by_area = {spot.id: spot for group in groups for spot in group}
    return [spot for id, spot in kept.items() if id in first] + [
        spot for id, spot in by_area.items() if id in kept and id not in first
    ]


def _selected_spots(visible, selected: List[dict]) -> List[Spot]:
    """選んだスポットを、選んだ順に取る。IDがない古い形は名前で探す"""
    ids = [s["id"] for s in selected if s.get("id")]
    names = [s["name"] for s in selected if not s.get("id") and s.get("name")]
    if not ids and not names:
        return []
    found = visible.filter(or_(Spot.id.in_(ids), Spot.name.in_(names))).all()
    order = {key: index for index, key in enumerate(ids + names)}
    return sorted(found, key=lambda spot: order.get(spot.id, order.get(spot.name, len(order))))


def _area_spots(
    db: Session,
    area: str,
    themes: List[str],
    limit: int
) -> List[Spot]:
    """1つの地域のスポットを取得（エリアとテーマでフィルタリング）"""
    # テーマをタグにマッピング
    tags = map_themes_to_tags(themes)
    
    # エリアでフィルタリング
    # プランには未検証・閉業スポットを出さないため、常に公開フィルタを適用する。
    query = _apply_public_visibility_filter(db.query(Spot)).filter(_area_filter(area))
    
    # タグでフィルタリング（JSON配列内の検索）
    if tags:
        # データベースのタグ形式を確認するため、サンプルスポットを取得
        sample_spots = query.limit(3).all()
        
        # JSON配列内の要素を検索（PostgreSQL/SQLite対応）
        # SQLAlchemyのJSON型では、配列内の要素検索は複雑なため、
        # まずはタグフィルタリングを緩和して、エリアのみでフィルタリング
        # または、Python側でフィルタリングする方法に変更
        tag_filters = []
        for tag in tags:
            # JSON配列内の文字列要素を検索
            # PostgreSQLの場合: tags @> '["tag"]'::jsonb
            # SQLiteの場合: JSON_EXTRACT(tags, '$') LIKE '%tag%'
            # より確実な方法として、Python側でフィルタリング
            pass
        
        # タグフィルタリングを一旦スキップ（後でPython側でフィルタリング）
        # query = query.filter(or_(*tag_filters))
    
    result = query.limit(limit * 2).all()  # タグフィルタリング前なので多めに取得
    
    # Python側でタグフィルタリング（構造化タグ対応）
    if tags and result:
        filtered_result = []
        for spot in result:
            spot_tags = spot.tags or []
            if not spot_tags:
                continue
            
            # タグを構造化タグに変換
            if isinstance(spot_tags, list) and spot_tags:
                if isinstance(spot_tags[0], dict):
                    # 既に構造化タグ形式（辞書リスト）
                    spot_tag_objects = dict_list_to_tags(spot_tags)
                elif isinstance(spot_tags[0], str):
                    # 文字列リスト形式
                    spot_tag_objects = normalize_tags(spot_tags, source=TagSource.THEME)
                else:
                    continue
            else:
                continue
            
            spot_tag_values = [tag.value for tag in spot_tag_objects]
            spot_tag_normalized = [tag.normalized for tag in spot_tag_objects]
            
            # 検索タグとマッチするかチェック（値または正規化された値でマッチ）
            matched = False
            for search_tag in tags:
                # 検索タグも正規化
                from app.utils.tag_normalizer import normalize_tag_value
                normalized_search_tag = normalize_tag_value(search_tag)
                
                if (search_tag in spot_tag_values or 
                    normalized_search_tag in spot_tag_normalized or
                    any(search_tag in value or value in search_tag for value in spot_tag_values)):
                    matched = True
                    break
            
            if matched:
                filtered_result.append(spot)

        # タグに一致するスポットが無い場合は、エリアのみの候補にフォールバックする。
        # テーマは「観光」「グルメ」等の汎用カテゴリにマッピングされる一方、スポットの
        # タグは動画由来の具体的キーワードが中心で一致しないことが多く、ここで空になると
        # プラン生成が「スポットは必須です」で必ず失敗するため（result はこの時点で
        # エリア絞り込み済みの候補を保持している）。
        if filtered_result:
            result = filtered_result[:limit]
        else:
            result = result[:limit]
    else:
        result = result[:limit]  # 制限を適用
    
    return result

