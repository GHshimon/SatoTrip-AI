/**
 * スポット管理API
 */
import { apiClient } from './client';
import { Spot } from '@/types';

export interface SpotsFilters {
  area?: string;
  category?: string;
  keyword?: string;
  skip?: number;
  limit?: number;
}

export interface SpotCreateRequest {
  name: string;
  description?: string;
  area?: string;
  address?: string;
  category?: string;
  duration_minutes?: number;
  rating?: number;
  image?: string;
  price?: number;
  tags?: string[];
  latitude?: number;
  longitude?: number;
  place_id?: string;
  phone?: string;
  website?: string;
}

export interface SpotUpdateRequest {
  name?: string;
  description?: string;
  area?: string;
  address?: string;
  category?: string;
  duration_minutes?: number;
  rating?: number;
  image?: string;
  price?: number;
  tags?: string[];
  latitude?: number;
  longitude?: number;
  place_id?: string;
  phone?: string;
  website?: string;
}

/**
 * スポット一覧取得（フィルタリング対応）
 */
export async function getSpots(filters: SpotsFilters = {}): Promise<Spot[]> {
  const params = new URLSearchParams();
  if (filters.area) params.append('area', filters.area);
  if (filters.category) params.append('category', filters.category);
  if (filters.keyword) params.append('keyword', filters.keyword);
  if (filters.skip !== undefined) params.append('skip', filters.skip.toString());
  if (filters.limit !== undefined) params.append('limit', filters.limit.toString());

  const queryString = params.toString();
  const endpoint = `/api/spots${queryString ? `?${queryString}` : ''}`;

  const response = await apiClient.get<any[]>(endpoint);
  return response.map(transformSpotResponse);
}

/**
 * 公開しているスポットの数（都道府県ごと）
 */
export async function getPrefectureCounts(): Promise<Record<string, number>> {
  return apiClient.get<Record<string, number>>('/api/spots/prefectures');
}

/**
 * スポット詳細取得
 */
export async function getSpot(id: string): Promise<Spot> {
  const response = await apiClient.get<any>(`/api/spots/${id}`);
  return transformSpotResponse(response);
}

/**
 * エリア別スポット取得
 */
export async function getSpotsByArea(area: string, skip: number = 0, limit: number = 100): Promise<Spot[]> {
  const response = await apiClient.get<any[]>(`/api/spots/area/${encodeURIComponent(area)}?skip=${skip}&limit=${limit}`);
  return response.map(transformSpotResponse);
}

/**
 * スポット作成（管理者のみ）
 */
export async function createSpot(spotData: SpotCreateRequest): Promise<Spot> {
  const response = await apiClient.post<any>('/api/spots', spotData);
  return transformSpotResponse(response);
}

/**
 * スポット更新（管理者のみ）
 */
export async function updateSpot(id: string, spotData: SpotUpdateRequest): Promise<Spot> {
  const response = await apiClient.put<any>(`/api/spots/${id}`, spotData);
  return transformSpotResponse(response);
}

/**
 * スポット削除（管理者のみ）
 */
export async function deleteSpot(id: string): Promise<void> {
  await apiClient.delete(`/api/spots/${id}`);
}


/**
 * スポットリサーチ（管理者のみ）
 */
export async function researchSpot(spotName: string): Promise<Partial<SpotCreateRequest>> {
  const response = await apiClient.post<any>('/api/spots/research', { spot_name: spotName });
  return {
    name: response.name,
    area: response.area,
    address: response.address,
    category: response.category,
    description: response.description,
    price: response.price,
    image: response.image,
    duration_minutes: response.duration_minutes
  };
}

export interface BulkAddRequest {
  prefecture: string;
  max_results_per_keyword?: number;
  max_keywords?: number;
  max_total_videos?: number;
  add_location?: boolean;
  run_async?: boolean;
  category?: string;
}

export interface BulkAddResponse {
  success: boolean;
  imported: number;
  created?: number;
  merged?: number;
  errors: number;
  skipped: number;
  total_keywords: number;
  quota_exceeded: boolean;
  processed_keywords: number;
  failed_keywords: number;
  total_videos: number;
  location_updated?: number;
  location_errors?: number;
  // 3値検証（verify_spot_candidate）の内訳
  verified_count?: number;
  needs_review_count?: number;
  rejected_count?: number;
  // 月次 Enterprise 予算ガード（Place Details）
  details_budget_used?: number;
  details_budget_soft_limit?: number;
  details_budget_exhausted?: boolean;
  places_search_count?: number;
  places_hit_count?: number;
  places_miss_count?: number;
  details_call_count?: number;
  gemini_enrich_call_count?: number;
  geo_filled_count?: number;
  places_hit_rate?: number;
  error?: string;
  job_id?: string;
  job_status?: string;
}

export type BulkAddJobStatus = 'pending' | 'processing' | 'completed' | 'failed';

/**
 * 都道府県名で複数キーワード検索してまとめてスポットを追加（管理者のみ）
 */
export async function bulkAddSpotsByPrefecture(
  prefecture: string,
  options?: { max_results_per_keyword?: number; max_keywords?: number; max_total_videos?: number; add_location?: boolean; run_async?: boolean; category?: string }
): Promise<BulkAddResponse> {
  const request: BulkAddRequest = {
    prefecture,
    max_results_per_keyword: options?.max_results_per_keyword ?? 5,
    max_keywords: options?.max_keywords,
    max_total_videos: options?.max_total_videos,
    add_location: options?.add_location ?? true,
    run_async: options?.run_async,
    category: options?.category
  };
  const response = await apiClient.post<BulkAddResponse>('/api/spots/bulk-add-by-prefecture', request);
  return response;
}

export interface PlacesUsage {
  used: number;
  soft_limit: number;
  budget: number;
  remaining: number;
  exhausted: boolean;
  month: string;
}

/** 今月の Place Details 使用量と月次予算状態を取得（管理者のみ） */
export async function getPlacesUsage(): Promise<PlacesUsage> {
  return apiClient.get<PlacesUsage>('/api/spots/places-usage');
}

export async function getBulkAddJobStatus(jobId: string): Promise<BulkAddResponse> {
  const response = await apiClient.get<BulkAddResponse>(`/api/spots/bulk-add-jobs/${encodeURIComponent(jobId)}`);
  return response;
}

export async function getSearchKeywordsConfig(): Promise<Record<string, any>> {
  const response = await apiClient.get<Record<string, any>>('/api/spots/config/search-keywords');
  return response;
}

// タグ管理API
export interface TagStats {
  value: string;
  count: number;
  category?: string;
  normalized: string;
}

export interface TagResponse {
  tags: TagStats[];
  total: number;
  categories: Record<string, { name: string; description: string }>;
}

export interface TagNormalizeRequest {
  tags: string[];
}

export interface TagNormalizeResponse {
  normalized_tags: Array<{
    value: string;
    category?: string;
    priority: number;
    source: string;
    normalized: string;
  }>;
  original_tags: string[];
}

/**
 * タグ一覧取得（統計情報付き）
 */
export async function getTags(category?: string): Promise<TagResponse> {
  const params = new URLSearchParams();
  if (category) params.append('category', category);
  const queryString = params.toString();
  const endpoint = `/api/spots/tags${queryString ? `?${queryString}` : ''}`;
  return apiClient.get<TagResponse>(endpoint);
}

/**
 * 推奨タグ一覧取得
 */
export async function getRecommendedTags(category?: string): Promise<string[]> {
  const params = new URLSearchParams();
  if (category) params.append('category', category);
  const queryString = params.toString();
  const endpoint = `/api/spots/tags/recommended${queryString ? `?${queryString}` : ''}`;
  return apiClient.get<string[]>(endpoint);
}

/**
 * タグ正規化
 */
export async function normalizeTags(tags: string[]): Promise<TagNormalizeResponse> {
  return apiClient.post<TagNormalizeResponse>('/api/spots/tags/normalize', { tags });
}

/**
 * バックエンドのレスポンスをフロントエンドのSpot型に変換
 */
/**
 * tags を配列に正規化する。
 * バックエンドが JSON 文字列（例 '["a","b"]'）や null を返すケースがあり、
 * そのまま渡すと UI 側の `.map` で実行時エラー（白画面）になるため。
 */
function normalizeTagsArray(tags: any): any[] {
  if (Array.isArray(tags)) return tags;
  if (typeof tags === 'string') {
    try {
      const parsed = JSON.parse(tags);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return tags ? [tags] : [];
    }
  }
  return [];
}

export function transformSpotResponse(data: any): Spot {
  return {
    id: data.id,
    name: data.name,
    description: data.description || '',
    area: data.area || '',
    address: data.address || undefined,
    category: data.category as any || 'Culture',
    durationMinutes: data.duration_minutes || 60,
    // Places由来のみ。未取得は null（0埋めしない）
    rating: data.rating ?? null,
    ratingCount: data.rating_count ?? null,
    image: data.image || '',
    price: data.price,
    priceLevel: data.price_level ?? null,
    priceRangeMin: data.price_range_min ?? null,
    priceRangeMax: data.price_range_max ?? null,
    businessStatus: data.business_status ?? null,
    openingHours: data.opening_hours ?? null,
    source: data.source ?? null,
    descriptionSource: data.description_source ?? null,
    verificationStatus: data.verification_status ?? null,
    tags: normalizeTagsArray(data.tags),
    location: data.latitude && data.longitude
      ? { lat: data.latitude, lng: data.longitude }
      : undefined,
    placeId: data.place_id || undefined,
    phone: data.phone || undefined,
    website: data.website || undefined,
    sourceVideos: data.source_videos || undefined,
    created_at: data.created_at,
    updated_at: data.updated_at,
  };
}

