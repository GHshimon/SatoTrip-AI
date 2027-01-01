/**
 * プラン管理API
 */
import { apiClient } from './client';
import { Plan, PlanRequest } from '../../types';

export interface PlanGenerateRequest {
  /** 複数の県は「鹿児島県・宮崎県」のように「・」でつなぐ */
  destination: string;
  /** とくに行きたい町。そのスポットを優先する */
  town?: string;
  days: number;
  budget: string;
  themes: string[];
  pending_spots: any[];
  check_in_date?: string;
  check_out_date?: string;
  num_guests?: number;
  /** 車・電車・バス・徒歩。null は区間ごとにおまかせ */
  transportation?: string | null;
  /** false で宿泊施設をプランに含めない（自分で手配する場合） */
  include_hotels?: boolean;
}

export interface PlanCreateRequest {
  title: string;
  area: string;
  days: number;
  people?: number;
  budget?: number;
  thumbnail?: string;
  spots: any[];
  grounding_urls?: string[];
}

export interface PlanSpotUpdate {
  id: string;
  startTime?: string;
  durationMinutes?: number;
  transportDuration?: number;
  transportMode?: string;
  order?: number;
}

export interface PlanUpdateRequest {
  title?: string;
  area?: string;
  days?: number;
  people?: number;
  budget?: number;
  thumbnail?: string;
  spots?: PlanSpotUpdate[];
  grounding_urls?: string[];
  is_favorite?: boolean;
  folder_id?: string | null;
  check_in_date?: string;
  check_out_date?: string | null;
  /** 編集を始めたときの版。その後に旅程が変わっていると 409 になる */
  base_revision?: number;
}

export interface RouteInfo {
  geometry: [number, number][];
  distance_meters: number;
  distance_km: number;
  duration_seconds: number;
  duration_minutes: number;
  source: string;
}

export interface PlanUsage {
  can_generate: boolean;
  message: string;
  remaining: number | null;
  plan_name: string;
  plan_features?: Record<string, any>;
}

export interface PlanRouteResponse {
  plan_id: string;
  day: number | null;
  route: RouteInfo;
}

/**
 * AIプラン生成
 */
export async function generatePlan(request: PlanGenerateRequest): Promise<Plan> {
  // AI生成は Gemini 呼び出し＋ルート計算で数十秒かかる（実測約60〜70秒）。
  // 加えて無料枠のバックエンドは初回アクセス時にコールドスタート（起動に30〜60秒）が
  // 入るため、120秒だと「起動＋生成」で超過することがある。余裕を持って180秒にする。
  const response = await apiClient.post<any>('/api/plans/generate-plan', request, 180000);
  // バックエンドのレスポンスをフロントエンドのPlan型に変換
  return transformPlanResponse(response);
}

/**
 * プラン一覧取得
 */
export async function getPlans(): Promise<Plan[]> {
  const response = await apiClient.get<any[]>('/api/plans');
  return response.map(transformPlanResponse);
}

/**
 * プラン詳細取得
 */
export async function getPlan(id: string): Promise<Plan> {
  const response = await apiClient.get<any>(`/api/plans/${id}`);
  return transformPlanResponse(response);
}

/**
 * プラン作成
 */
export async function createPlan(planData: PlanCreateRequest): Promise<Plan> {
  const response = await apiClient.post<any>('/api/plans', planData);
  return transformPlanResponse(response);
}

/**
 * プラン更新
 */
export async function updatePlan(id: string, planData: PlanUpdateRequest): Promise<Plan> {
  const response = await apiClient.put<any>(`/api/plans/${id}`, planData);
  return transformPlanResponse(response);
}

/**
 * プラン削除
 */
export async function deletePlan(id: string): Promise<void> {
  await apiClient.delete(`/api/plans/${id}`);
}

/** 返事が届かなかった削除をやり直せるように、もう無いものは消せたとみなす */
export async function deletePlanIfThere(id: string): Promise<void> {
  try {
    await deletePlan(id);
  } catch (error) {
    if ((error as { status?: number }).status !== 404) throw error;
  }
}

/**
 * プラン生成の使用量と現在の契約プラン名を取得
 */
export async function getPlanUsage(): Promise<PlanUsage> {
  return apiClient.get<PlanUsage>('/api/plans/usage');
}

/**
 * プランのルート情報取得
 */
export async function getPlanRoute(
  planId: string,
  day?: number,
  transportation?: string,
): Promise<PlanRouteResponse> {
  const qs = new URLSearchParams();
  if (day !== undefined) qs.set('day', String(day));
  if (transportation) qs.set('transportation', transportation);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  const response = await apiClient.get<PlanRouteResponse>(`/api/plans/${planId}/route${suffix}`);
  return response;
}

/**
 * バックエンドのレスポンスをフロントエンドのPlan型に変換
 */
function transformPlanResponse(data: any): Plan {
  // spots内のタグを文字列のリストに変換
  const transformedSpots = (data.spots || []).map((spot: any) => {
    try {
      // spot.spot.tagsを処理
      if (spot && spot.spot && spot.spot.tags && Array.isArray(spot.spot.tags)) {
        const transformedTags = spot.spot.tags.map((tag: any) => {
          if (typeof tag === 'string') {
            return tag;
          } else if (tag && typeof tag === 'object') {
            // 構造化タグオブジェクトの場合はvalueまたはnormalizedを使用
            return tag.value || tag.normalized || String(tag);
          }
          return String(tag);
        });
        return {
          ...spot,
          spot: {
            ...spot.spot,
            tags: transformedTags
          }
        };
      }
      // spot.tagsを直接処理（spot.spotがない場合）
      if (spot && spot.tags && Array.isArray(spot.tags) && !spot.spot) {
        const transformedTags = spot.tags.map((tag: any) => {
          if (typeof tag === 'string') {
            return tag;
          } else if (tag && typeof tag === 'object') {
            return tag.value || tag.normalized || String(tag);
          }
          return String(tag);
        });
        return {
          ...spot,
          tags: transformedTags
        };
      }
    } catch (error) {
      // エラーが発生した場合は元のspotを返す
    }
    return spot;
  });

  return {
    id: data.id,
    title: data.title,
    area: data.area,
    days: data.days,
    people: data.people || 2,
    budget: data.budget || 0,
    createdAt: data.created_at || new Date().toLocaleDateString(),
    thumbnail: data.thumbnail || '',
    spots: transformedSpots,
    groundingUrls: data.grounding_urls || [],
    isFavorite: data.is_favorite || false,
    folderId: data.folder_id || null,
    excludedSpots: data.excluded_spots || null, // 除外されたスポット情報
    checkInDate: data.check_in_date || undefined,
    checkOutDate: data.check_out_date || undefined,
    revision: data.revision,
  };
}

