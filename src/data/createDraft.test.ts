import { describe, expect, it } from 'vitest';
import type { Spot } from '../../types';
import { DEFAULT_PLAN_REQUEST, openCreateState } from './createDraft';

const spot = (id: string, area: string) => ({ id, name: id, area } as Spot);
const KAGOSHIMA = spot('kg', '鹿児島県霧島市');
const MIYAZAKI = spot('mz', '宮崎県日南市');
const open = (draft: unknown, spots: Spot[] = []) =>
  openCreateState(draft ? JSON.stringify(draft) : null, JSON.stringify(spots));
const draft = (areas: string[], spotIds: string[] = []) => ({ request: { ...DEFAULT_PLAN_REQUEST, areas, days: 4 }, spotIds });

describe('プラン作成を開いたときの状態', () => {
  it('選んだスポットの県をすべて入れる', () => {
    expect(open(null, [KAGOSHIMA, MIYAZAKI]).request.areas).toEqual(['宮崎県', '鹿児島県']);
    expect(open(null, [KAGOSHIMA]).restored).toBe(false);
  });
  it('新しいスポットで来たら、行き先だけを選び直し、前の県は別に残す', () => {
    const state = open(draft(['宮崎県'], ['mz']), [KAGOSHIMA]);
    expect([state.request.areas, state.previousAreas, state.request.days]).toEqual([['鹿児島県'], ['宮崎県'], 4]);
  });
  it('同じスポットのまま開き直したら、手で変えた県を残す', () => {
    const state = open(draft(['宮崎県'], ['kg']), [KAGOSHIMA]);
    expect([state.request.areas, state.previousAreas]).toEqual([['宮崎県'], []]);
  });
  it('前の形の下書きと、壊れた保存を読める', () => {
    const state = open({ destination: '鹿児島県鹿児島市', days: 3, budget: 'luxury', themes: [] });
    expect([state.request.areas, state.request.days, state.request.town, state.restored]).toEqual([['鹿児島県'], 3, '', true]);
    const broken = openCreateState('{こわれ', '[1,null');
    expect([broken.request.areas, broken.spots, broken.restored]).toEqual([[], [], false]);
  });
});
