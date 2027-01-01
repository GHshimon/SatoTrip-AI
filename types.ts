import type { SpotClosure } from './src/data/spotHours';

export interface User {
  id: string;
  /** ログインID（退会時の確認入力などに使用。モックデータには無い場合がある） */
  username?: string;
  name: string;
  avatar: string;
  role: 'user' | 'admin';
}

// スポットカテゴリの定義（全画面で統一）
export type SpotCategory = 'History' | 'Nature' | 'Food' | 'Culture' | 'Shopping' | 'Art' | 'Relax' | 'Tourism' | 'Experience' | 'Event' | 'HotSpring' | 'ScenicView' | 'Cafe' | 'Hotel' | 'Drink' | 'Fashion' | 'Date' | 'Drive';

// カテゴリリスト（表示順序を統一）
export const SPOT_CATEGORIES: SpotCategory[] = [
  'History',
  'Nature',
  'Food',
  'Culture',
  'Shopping',
  'Art',
  'Relax',
  'Tourism',
  'Experience',
  'Event',
  'HotSpring',
  'ScenicView',
  'Cafe',
  'Hotel',
  'Drink',
  'Fashion',
  'Date',
  'Drive'
];

// カテゴリの日本語名マッピング
export const SPOT_CATEGORY_LABELS: Record<SpotCategory, string> = {
  'History': '歴史',
  'Nature': '自然',
  'Food': 'グルメ',
  'Culture': '文化',
  'Shopping': 'ショッピング',
  'Art': 'アート',
  'Relax': 'リラックス',
  'Tourism': '観光',
  'Experience': '体験',
  'Event': 'イベント',
  'HotSpring': '温泉',
  'ScenicView': '絶景',
  'Cafe': 'カフェ',
  'Hotel': 'ホテル',
  'Drink': '飲み物',
  'Fashion': 'ファッション',
  'Date': 'デート',
  'Drive': 'ドライブ'
};

export interface Spot {
  id: string;
  name: string;
  description: string;
  area: string;
  address?: string;
  category: SpotCategory;
  durationMinutes: number;
  /** Places由来の評価のみ。自社評価は持たないため未取得は null（0埋め禁止）。利用者の画面には出さない */
  rating: number | null;
  /** userRatingCount。rating と同じく利用者の画面には出さない */
  ratingCount?: number | null;
  image: string;
  price?: number;
  /** priceLevel 序数 0..4（金額ではない）。表示は価格帯記号へ変換 */
  priceLevel?: number | null;
  /** priceRange.startPrice（円）。min/max が揃った時のみ概算表示 */
  priceRangeMin?: number | null;
  /** priceRange.endPrice（円） */
  priceRangeMax?: number | null;
  /** OPERATIONAL|CLOSED_TEMPORARILY|CLOSED_PERMANENTLY */
  businessStatus?: string | null;
  /** regularOpeningHours（曜日別説明と periods） */
  openingHours?: {
    weekdayDescriptions?: string[];
    periods?: any[];
    // ここから下はsource が 'open_data' か 'official' のスポットだけ。画面には src/data/spotHours.ts を通して出す
    hoursText?: string | null;
    closedText?: string | null;
    /** 毎年の休み。['12-29', '01-01'] の形 */
    annualClosed?: [string, string][];
    closures?: SpotClosure[];
    checkedOn?: string | null;
  } | null;
  /** スポットの出所。'open_data' は自治体の公開データで、出典の表示が必須。'official' は公式サイトなどで確かめた値だけ */
  source?: string | null;
  /** 紹介文の出所（'ai'|'manual'|'places'）。'ai' の時は免責ラベルを表示 */
  descriptionSource?: string | null;
  /** verified|needs_review|rejected|unverified */
  verificationStatus?: string | null;
  tags?: string[]; // Added for AI/SNS tags
  location?: {
    lat: number;
    lng: number;
  };
  placeId?: string;
  phone?: string;
  website?: string;
  sourceVideos?: Array<{ url?: string; title?: string; keyword?: string; imported_at?: string }>;
  created_at?: string;  // ISO 8601形式の日時文字列
  updated_at?: string;  // ISO 8601形式の日時文字列
}

export interface PlanSpot {
  id: string; // Unique ID for this instance in the plan
  spotId: string;
  spot: Spot;
  day: number;
  startTime?: string;
  note?: string;
  transportMode?: 'walk' | 'train' | 'car' | 'bus';
  transportDuration?: number;
  isMustVisit?: boolean; // Flag for user-selected spots
  originalQuery?: string; // Log the search query used if generated dynamically
  // 旅程の計算（itinerary_engine.py）が付ける項目
  /** startTime は並べるための仮の時刻。確かな時刻として出さない */
  timeUncertain?: boolean;
  /** その日の開始時刻がまだ決まっていない */
  timeUndecided?: boolean;
  /** 滞在時間に未確認の分がある。spot.durationMinutes は分かっている分だけ */
  stayUnknown?: boolean;
  /** 本人が決めた過ごし方。minutes が分からなければ null */
  activities?: { name: string; minutes: number | null }[];
  /** unknown なら transportDuration は仮の値 */
  transportStatus?: 'unknown' | 'estimated';
}

export interface Plan {
  id: string;
  title: string;
  area: string;
  days: number;
  people: number;
  budget: number;
  createdAt: string;
  thumbnail: string;
  spots: PlanSpot[];
  groundingUrls?: string[];
  isFavorite?: boolean;
  folderId?: string | null;
  excludedSpots?: Array<{ name: string; reason: string }> | null; // 除外されたスポット情報（プラン生成時のみ）
  checkInDate?: string; // チェックイン日（YYYY-MM-DD形式）
  checkOutDate?: string; // チェックアウト日（YYYY-MM-DD形式）
  revision?: number; // 旅程の版。保存のとき base_revision に入れて送る
}

export interface PlanFolder {
  id: string;
  name: string;
  parentId?: string | null;
  createdAt: string;
  children?: PlanFolder[]; // For tree structure in UI
}

export interface Hotel {
  id: string;
  name: string;
  area: string;
  address: string;
  pricePerNight: number;
  rating: number;
  reviewCount: number;
  image: string;
  tags: string[];
  features: string[];
}

export interface AdminStat {
  label: string;
  value: string;
  change: string;
  trend: 'up' | 'down';
  icon: string;
  color: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  timestamp: Date;
}

export interface PlanRequest {
  /** 行き先の都道府県（北から南の順） */
  areas: string[];
  /** とくに行きたい町（任意） */
  town: string;
  days: number;
  budget: string;
  themes: string[];
  checkInDate?: string;
  checkOutDate?: string;
  numGuests?: number;
  /** 主な移動手段（おまかせ・車・電車・バス・徒歩） */
  transportation?: string;
  /** false で宿泊施設の提案をスキップ（自分で手配する場合） */
  includeHotels?: boolean;
}

export interface HotelCategory {
  name: string;
  description: string;
  icon: string;
}

export interface HotelSearchLink {
  name: string;
  area: string;
  link: string;
  type: string;
  affiliate: string;
  description: string;
  error?: string;
}

export interface HotelSearchRequest {
  area: string;
  category?: string;
  hotelName?: string;
  checkIn?: string;
  checkOut?: string;
  numGuests?: number;
}

export interface HotelSearchResult {
  area: string;
  category?: string;
  hotel_name?: string;
  check_in?: string;
  check_out?: string;
  num_guests: number;
  search_query: string;
  links: {
    rakuten: HotelSearchLink;
    yahoo: HotelSearchLink;
    jalan: HotelSearchLink;
  };
  errors?: Array<{
    site: string;
    affiliate: string;
    error: string;
  }>;
}