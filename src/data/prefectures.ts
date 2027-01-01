import type { Spot } from '../../types';

/**
 * 都道府県と地域の扱い。
 * プランの行き先は「鹿児島県・宮崎県」のように「・」でつないだ1つの文字で保存する。
 * サーバー側の同じ決まりは backend/app/utils/areas.py にある。片方を変えたら、もう片方も合わせる。
 */
export const REGIONS = [
  { id: 'hokkaido_tohoku', name: '北海道・東北', prefs: ['北海道', '青森県', '岩手県', '宮城県', '秋田県', '山形県', '福島県'] },
  { id: 'kanto', name: '関東', prefs: ['茨城県', '栃木県', '群馬県', '埼玉県', '千葉県', '東京都', '神奈川県'] },
  { id: 'chubu', name: '中部', prefs: ['新潟県', '富山県', '石川県', '福井県', '山梨県', '長野県', '岐阜県', '静岡県', '愛知県'] },
  { id: 'kinki', name: '近畿', prefs: ['三重県', '滋賀県', '京都府', '大阪府', '兵庫県', '奈良県', '和歌山県'] },
  { id: 'chugoku_shikoku', name: '中国・四国', prefs: ['鳥取県', '島根県', '岡山県', '広島県', '山口県', '徳島県', '香川県', '愛媛県', '高知県'] },
  { id: 'kyushu_okinawa', name: '九州・沖縄', prefs: ['福岡県', '佐賀県', '長崎県', '熊本県', '大分県', '宮崎県', '鹿児島県', '沖縄県'] },
];

/** 北から南の順 */
export const PREFECTURES = REGIONS.flatMap(region => region.prefs);

// 県と名前が違う県庁所在地。住所が「仙台市…」で始まるときに使う
const CAPITALS: Record<string, string> = {
  札幌市: '北海道', 盛岡市: '岩手県', 仙台市: '宮城県', 水戸市: '茨城県', 宇都宮市: '栃木県', 前橋市: '群馬県',
  さいたま市: '埼玉県', 横浜市: '神奈川県', 金沢市: '石川県', 甲府市: '山梨県', 名古屋市: '愛知県', 津市: '三重県',
  大津市: '滋賀県', 神戸市: '兵庫県', 松江市: '島根県', 高松市: '香川県', 松山市: '愛媛県', 那覇市: '沖縄県',
};

/** 「鹿児島県」→「鹿児島」。「北海道」はそのまま */
const stem = (prefecture: string) => (prefecture === '北海道' ? prefecture : prefecture.slice(0, -1));

/** 地域名や住所から都道府県を1つ決める。先に渡した文字を優先する */
export const prefectureOf = (...texts: Array<string | null | undefined>): string | null => {
  for (const text of texts) {
    const found = prefectureIn(text ?? '');
    if (found) return found;
  }
  return null;
};

const prefectureIn = (text: string): string | null => {
  const hits = PREFECTURES.filter(name => text.includes(name)).sort((a, b) => text.indexOf(a) - text.indexOf(b));
  if (hits.length > 0) return hits[0];
  // 県の名前が省かれている。「福島区」（大阪市）などを県と取り違えないよう、先頭の市の名前だけを見る
  const head = text.trim().replace(/^(日本[、,\s]*)?(〒?\d{3}-?\d{4}\s*)?/, '');
  return PREFECTURES.find(name => new RegExp(`^${stem(name)}(市|$|[\\s・、,])`).test(head))
    ?? Object.entries(CAPITALS).find(([city]) => head.startsWith(city))?.[1]
    ?? null;
};

export const sortAreas = (areas: string[]) =>
  PREFECTURES.filter(name => areas.includes(name));

/** 保存されているプランの地域（「鹿児島県・宮崎県」「鹿児島」など）に入っている都道府県 */
export const prefecturesIn = (area: string): string[] =>
  sortAreas(area.split(/[・、,，]/).map(part => prefectureOf(part) ?? ''));

export const joinAreas = (areas: string[]) => areas.join('・');

/** 選んだスポットを、都道府県ごとに分ける */
export const groupByPrefecture = (spots: Spot[]) => {
  const counts: Record<string, number> = {};
  const unknown: Spot[] = [];
  for (const spot of spots) {
    const prefecture = prefectureOf(spot.area, spot.address);
    if (prefecture) counts[prefecture] = (counts[prefecture] ?? 0) + 1;
    else unknown.push(spot);
  }
  return { counts, unknown };
};

/**
 * 都道府県を四角に置きかえた日本地図の、左からの列、上からの行、幅、高さ。
 * 形と距離は正確ではない。どのあたりかを見せるために使う。
 */
export const TILES: Record<string, [x: number, y: number, w?: number, h?: number]> = {
  北海道: [11, 0, 3, 2],
  青森県: [11, 2, 2],
  秋田県: [11, 3], 岩手県: [12, 3],
  山形県: [11, 4], 宮城県: [12, 4],
  石川県: [8, 5], 富山県: [9, 5], 新潟県: [10, 5], 福島県: [11, 5, 2],
  山口県: [3, 6, 1, 2], 島根県: [4, 6], 鳥取県: [5, 6], 兵庫県: [6, 6, 1, 2], 京都府: [7, 6], 福井県: [8, 6], 岐阜県: [9, 6],
  長野県: [10, 6], 群馬県: [11, 6], 栃木県: [12, 6], 茨城県: [13, 6],
  広島県: [4, 7], 岡山県: [5, 7], 大阪府: [7, 7], 滋賀県: [8, 7], 愛知県: [9, 7], 山梨県: [10, 7], 埼玉県: [11, 7], 東京都: [12, 7], 千葉県: [13, 7, 1, 2],
  和歌山県: [7, 8], 奈良県: [8, 8], 三重県: [9, 8], 静岡県: [10, 8], 神奈川県: [11, 8, 2],
  愛媛県: [4, 9], 香川県: [5, 9], 高知県: [4, 10], 徳島県: [5, 10],
  福岡県: [1, 8], 佐賀県: [0, 8], 大分県: [2, 8], 長崎県: [0, 9], 熊本県: [1, 9], 宮崎県: [2, 9, 1, 2], 鹿児島県: [1, 10],
  沖縄県: [0, 12],
};
