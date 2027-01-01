import type { PlanRequest, Spot } from '../../types';
import { groupByPrefecture, prefecturesIn, sortAreas } from './prefectures';

export const DEFAULT_PLAN_REQUEST: PlanRequest = {
  areas: [],
  town: '',
  days: 2,
  budget: 'standard',
  themes: [],
  checkInDate: undefined,
  checkOutDate: undefined,
  numGuests: 2,
};

export interface CreateDraft {
  request: PlanRequest;
  /** request.areas を決めたときに選んでいたスポット。変わったら、行き先を選び直す */
  spotIds: string[];
}

export interface CreateState extends CreateDraft {
  spots: Spot[];
  /** 前の入力を使っている */
  restored: boolean;
  /** 前の入力で選んでいて、今回のスポットには無い都道府県 */
  previousAreas: string[];
}

const parse = (raw: string | null): unknown => {
  try {
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null; // 壊れた保存は無視
  }
};

const readDraft = (raw: string | null): CreateDraft => {
  const saved = (parse(raw) ?? {}) as Partial<CreateDraft> & { destination?: string };
  // 前の形は、PlanRequest をそのまま保存し、行き先は destination の文字1つだった
  const { destination, ...fields } = (saved.request ?? saved) as Partial<PlanRequest> & { destination?: string };
  const areas = Array.isArray(fields.areas) ? sortAreas(fields.areas) : prefecturesIn(destination ?? '');
  return { request: { ...DEFAULT_PLAN_REQUEST, ...fields, areas }, spotIds: saved.spotIds ?? [] };
};

const sameSpots = (ids: string[], spots: Spot[]) =>
  ids.length === spots.length && spots.every(spot => ids.includes(spot.id));

/** 選んだスポットの住所から、行き先の都道府県を決める */
export const areasOfSpots = (spots: Spot[]) => sortAreas(Object.keys(groupByPrefecture(spots).counts));

/**
 * プラン作成を開いたときの状態。
 * 新しくスポットを選んで来たときは、前の入力の行き先より、選んだスポットの県を優先する。
 * 同じスポットのまま開き直したときは、手で足した県や外した県を残す。
 */
export const openCreateState = (rawDraft: string | null, rawSpots: string | null): CreateState => {
  const draft = readDraft(rawDraft);
  const parsed = parse(rawSpots);
  const spots = (Array.isArray(parsed) ? parsed : []).filter(
    (s): s is Spot => !!s && typeof s === 'object' && typeof s.id === 'string'
  );
  const restored = JSON.stringify(draft.request) !== JSON.stringify({ ...DEFAULT_PLAN_REQUEST });
  if (spots.length === 0 || sameSpots(draft.spotIds, spots)) {
    return { ...draft, spotIds: spots.map(s => s.id), spots, restored, previousAreas: [] };
  }
  const areas = areasOfSpots(spots);
  return {
    request: { ...draft.request, areas, town: '' },
    spotIds: spots.map(s => s.id),
    spots,
    restored,
    previousAreas: draft.request.areas.filter(pref => !areas.includes(pref)),
  };
};
