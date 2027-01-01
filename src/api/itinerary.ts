/**
 * 旅程の変更API（docs/design/ITINERARY_FOUNDATION.md）
 *
 * 変更は「版（revision）」を付けて送る。見ている間に旅程が変わっていたら 409 で止まる。
 */
import { apiClient } from './client';

export interface ItineraryIssue {
  type:
    | 'start_undecided'
    | 'arrival_unconfirmed'
    | 'late_for_fixed_start'
    | 'late_for_deadline'
    | 'overlaps_previous_day';
  minutes?: number;
  at_least?: boolean;
}

export interface TravelToNext {
  mode: 'walk' | 'train' | 'car' | 'bus' | null;
  minutes: number | null;
  /** unknown: 未確認、estimated: 経路からの目安、set: 入力済みの値 */
  status: 'unknown' | 'estimated' | 'set';
}

/** その場所での過ごし方。本人の予定で、施設の案内ではない */
export interface Activity {
  name: string;
  /** 分からなければ null */
  minutes: number | null;
}

export interface ItineraryVisit {
  visit_id: string;
  number: number;
  spot_id?: string | null;
  name: string;
  category: string | null;
  note: string | null;
  arrival: string | null;
  /** 移動や滞在が未確認で、正確な時刻を出せないときは null */
  start: string | null;
  /** 終わる時刻。滞在が未確認なら null */
  end: string | null;
  estimated_start: string;
  fixed_start: boolean;
  deadline: string | null;
  /** stay_confirmed が false なら、分かっている分だけ */
  stay_minutes: number;
  stay_confirmed: boolean;
  activities: Activity[];
  travel_to_next: TravelToNext | null;
  issues: ItineraryIssue[];
}

export interface ItineraryDay {
  day: number;
  /** 前の日の最後の予定が、日付をまたいで続いている */
  continued_from: { visit_id: string; until: string; at_least: boolean } | null;
  visits: ItineraryVisit[];
}

export interface Itinerary {
  plan_id: string;
  revision: number;
  days: ItineraryDay[];
}

export interface MoveChange {
  type: 'move';
  visit_id: string;
  day: number;
  before_visit_id?: string;
  after_visit_id?: string;
  position?: 'first' | 'last';
  /** 空の日の最初の予定にするときだけ。省くと「時刻未定」 */
  start_time?: string;
}

/** 滞在と過ごし方。minutes も undecided も無ければ、activities の合計が滞在になる（空なら今の滞在のまま） */
export interface SetStayChange {
  type: 'set_stay';
  visit_id: string;
  activities: Activity[];
  minutes?: number;
  /** 滞在時間をまだ決めない */
  undecided?: true;
}

/** 足す場所。before / after / position はどれか1つ。何も無ければ、その日の最後（宿の前） */
export interface AddChange {
  type: 'add';
  spot_id: string;
  day: number;
  before_visit_id?: string;
  after_visit_id?: string;
  position?: 'first' | 'last';
  start_time?: string;
  stay_minutes?: number;
}

export interface RemoveChange {
  type: 'remove';
  visit_id: string;
}

export type ItineraryChange =
  | MoveChange
  | AddChange
  | RemoveChange
  | SetStayChange
  | { type: 'fix_start'; visit_id: string; start_time: string | null; fixed?: boolean };

/** 1回の依頼に入れられる変更の数 */
export const MAX_CHANGES = 20;

/** 変更の結果。days には変わった日だけ（preview で allDays を付けたときは全日程）、visits には変わった予定だけが入る */
export interface ItineraryChangeResult {
  plan_id: string;
  visits: Array<{ visit_id: string; name: string; new_issues: ItineraryIssue[] }>;
  days: ItineraryDay[];
}

export interface ItineraryCommitResult extends ItineraryChangeResult {
  revision: number;
  already_applied: boolean;
}

export interface ItineraryError {
  message: string;
  /** 見ている旅程が古い。読み込み直しが必要 */
  stale: boolean;
  /** 返事が届かなかった。サーバーでは済んでいるかもしれない */
  noResponse: boolean;
}

const base = (planId: string) => `/api/plans/${planId}/itinerary`;

export function getItinerary(planId: string): Promise<Itinerary> {
  return apiClient.get<Itinerary>(base(planId));
}

export function previewChanges(
  planId: string, baseRevision: number, changes: ItineraryChange[], allDays = false,
): Promise<ItineraryChangeResult> {
  return apiClient.post<ItineraryChangeResult>(`${base(planId)}/preview`, {
    base_revision: baseRevision, changes, ...(allDays && { all_days: true }),
  });
}

export function commitChanges(
  planId: string, baseRevision: number, changes: ItineraryChange[], requestId: string,
): Promise<ItineraryCommitResult> {
  return apiClient.post<ItineraryCommitResult>(`${base(planId)}/changes`, {
    base_revision: baseRevision, changes, request_id: requestId,
  });
}

export function restoreRevision(
  planId: string, baseRevision: number, toRevision: number, requestId: string,
): Promise<ItineraryCommitResult> {
  return apiClient.post<ItineraryCommitResult>(`${base(planId)}/restore`, {
    base_revision: baseRevision, to_revision: toRevision, request_id: requestId,
  });
}

/** 依頼の番号。同じ操作をやり直すときは同じ番号を使い、二重に反映されないようにする */
export function newRequestId(): string {
  return typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

/** apiClient が投げる値を、画面に出す文にそろえる（旅程APIの detail はオブジェクトのことがある） */
export function toItineraryError(error: any): ItineraryError {
  const detail = error?.detail;
  // 502 と 504 は、返事が届かなくても、サーバーでは済んでいることがある
  const noResponse = [0, 502, 504].includes(error?.status);
  if (detail && typeof detail === 'object' && !Array.isArray(detail)) {
    return { message: detail.message || '保存できませんでした', stale: detail.code === 'stale_revision', noResponse };
  }
  if (typeof detail === 'string') return { message: detail, stale: false, noResponse };
  return { message: error?.message || '入力した内容を確かめてください', stale: false, noResponse };
}
