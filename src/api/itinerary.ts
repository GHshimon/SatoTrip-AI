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

export interface ItineraryVisit {
  visit_id: string;
  number: number;
  name: string;
  /** 移動や滞在が未確認で、正確な時刻を出せないときは null */
  start: string | null;
  estimated_start: string;
  fixed_start: boolean;
  issues: ItineraryIssue[];
}

export interface ItineraryDay {
  day: number;
  visits: ItineraryVisit[];
}

export interface Itinerary {
  plan_id: string;
  revision: number;
  days: ItineraryDay[];
}

export type ItineraryChange =
  | { type: 'fix_start'; visit_id: string; start_time: string | null; fixed?: boolean };

/** 変更の結果。days には変わった日だけ、visits には変わった予定だけが入る */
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
}

const base = (planId: string) => `/api/plans/${planId}/itinerary`;

export function getItinerary(planId: string): Promise<Itinerary> {
  return apiClient.get<Itinerary>(base(planId));
}

export function previewChanges(
  planId: string, baseRevision: number, changes: ItineraryChange[],
): Promise<ItineraryChangeResult> {
  return apiClient.post<ItineraryChangeResult>(`${base(planId)}/preview`, {
    base_revision: baseRevision, changes,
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
  if (detail && typeof detail === 'object' && !Array.isArray(detail)) {
    return { message: detail.message || '保存できませんでした', stale: detail.code === 'stale_revision' };
  }
  if (typeof detail === 'string') return { message: detail, stale: false };
  return { message: error?.message || '入力した時刻を確かめてください', stale: false };
}
