"""
都道府県と地域の文字の扱い

プランの行き先は「鹿児島県・宮崎県」のように「・」でつないだ1つの文字で持つ。
画面側の同じ決まりは src/data/prefectures.ts にある。片方を変えたら、もう片方も合わせる。
"""
import re
from typing import List, Optional

PREFECTURES = (
    "北海道 青森県 岩手県 宮城県 秋田県 山形県 福島県 茨城県 栃木県 群馬県 埼玉県 千葉県 東京都 神奈川県 "
    "新潟県 富山県 石川県 福井県 山梨県 長野県 岐阜県 静岡県 愛知県 三重県 滋賀県 京都府 大阪府 兵庫県 奈良県 和歌山県 "
    "鳥取県 島根県 岡山県 広島県 山口県 徳島県 香川県 愛媛県 高知県 福岡県 佐賀県 長崎県 熊本県 大分県 宮崎県 鹿児島県 沖縄県"
).split()

# 県と名前が違う県庁所在地。住所が「仙台市…」で始まるときに使う
_CAPITALS = {
    "札幌市": "北海道", "盛岡市": "岩手県", "仙台市": "宮城県", "水戸市": "茨城県", "宇都宮市": "栃木県",
    "前橋市": "群馬県", "さいたま市": "埼玉県", "横浜市": "神奈川県", "金沢市": "石川県", "甲府市": "山梨県",
    "名古屋市": "愛知県", "津市": "三重県", "大津市": "滋賀県", "神戸市": "兵庫県", "松江市": "島根県",
    "高松市": "香川県", "松山市": "愛媛県", "那覇市": "沖縄県",
}


def split_areas(text: Optional[str]) -> List[str]:
    """「鹿児島県・宮崎県」を ["鹿児島県", "宮崎県"] に分ける"""
    parts = (part.strip() for part in re.split(r"[・、,，]", text or ""))
    return list(dict.fromkeys(part for part in parts if part))


def prefecture_stem(area: str) -> str:
    """「鹿児島県」→「鹿児島」。「北海道」と、県の名前ではない文字はそのまま"""
    return area[:-1] if area in PREFECTURES and area != "北海道" else area


def prefecture_of(*texts: Optional[str]) -> Optional[str]:
    """地域名や住所から都道府県を1つ決める。先に渡した文字を優先し、分からなければ None"""
    for text in texts:
        found = _prefecture_in(text or "")
        if found:
            return found
    return None


def _prefecture_in(text: str) -> Optional[str]:
    hits = [(text.index(name), name) for name in PREFECTURES if name in text]
    if hits:
        return min(hits)[1]
    # 県の名前が省かれている。「福島区」（大阪市）などを県と取り違えないよう、先頭の市の名前だけを見る
    head = re.sub(r"^(日本[、,\s]*)?(〒?\d{3}-?\d{4}\s*)?", "", text.strip())
    for name in PREFECTURES:
        if re.match(rf"{prefecture_stem(name)}(市|$|[\s　・、,])", head):
            return name
    return next((name for city, name in _CAPITALS.items() if head.startswith(city)), None)
