import { describe, expect, it } from 'vitest';
import type { Plan, Spot } from '../../types';
import { DEFAULT_PLAN_REQUEST } from './createDraft';
import { buildPlanRequest, missingSpots, periodLabel, planFailure, summaryLine } from './planRequest';

const input = { ...DEFAULT_PLAN_REQUEST, areas: ['宮崎県', '鹿児島県'] };
const build = (days: number, checkInDate?: string) => buildPlanRequest({ ...input, days, checkInDate }, []);

describe('プランを作る依頼', () => {
  it('2日と7日は、最後の日を帰りの日にする（月末と年末をまたぐ）', () => {
    expect(build(2, '2027-04-30').check_out_date).toBe('2027-05-01');
    expect(build(7, '2027-12-29').check_out_date).toBe('2028-01-04');
    expect(build(2, '2028-02-28').check_out_date).toBe('2028-02-29');
  });
  it('日帰りは帰りの日と宿を送らない', () => {
    const request = build(1, '2027-05-03');
    expect([request.check_in_date, request.check_out_date, request.include_hotels]).toEqual(['2027-05-03', undefined, false]);
  });
  it('初日が空なら、日付を送らない', () => {
    const request = build(3, '');
    expect([request.check_in_date, request.check_out_date, request.include_hotels]).toEqual([undefined, undefined, true]);
  });
  it('人数と移動手段を送る。決めていなければ2人でおまかせ（null）', () => {
    expect([build(2).num_guests, build(2).transportation]).toEqual([2, null]);
    const request = buildPlanRequest({ ...input, numGuests: 4, transportation: 'バス' }, []);
    expect([request.num_guests, request.transportation, request.destination]).toEqual([4, 'バス', '宮崎県・鹿児島県']);
  });
});

describe('画面の言葉', () => {
  it('日程を読める形にする', () => {
    expect(periodLabel('2027-05-03', 3)).toBe('5/3（月）から5/5（水）まで、2泊3日');
    expect(periodLabel('2027-05-03', 1)).toBe('5/3（月）の日帰り');
    expect(periodLabel(undefined, 2)).toBe('1泊2日');
    expect(summaryLine({ ...input, days: 3 })).toBe('宮崎県・鹿児島県・2泊3日・2人・移動はおまかせ');
    expect(summaryLine({ ...input, days: 3, transportation: '車' })).toBe('宮崎県・鹿児島県・2泊3日・2人・車');
  });
  it('作れなかった理由を分ける', () => {
    const spots = [{ id: 'a', name: '霧島の宮' } as Spot];
    const kind = (status: number, detail: string) => planFailure({ status, detail }, spots).kind;
    expect(kind(0, 'timeout')).toBe('noReply');
    expect(kind(502, 'HTTP 502')).toBe('noReply');
    expect(kind(403, '今月のプラン生成上限に達しました。')).toBe('limit');
    expect(kind(429, '時間をおいてください')).toBe('limit');
    expect(kind(400, '選んだスポットのうち、今は使えないものがあります')).toBe('spots');
    expect(kind(400, 'この行き先には、まだスポットがありません')).toBe('noSpots');
    expect(kind(500, 'プランの作成に失敗しました。エラー: X')).toBe('other');
    expect(planFailure({ status: 400, detail: '選んだスポットのうち、今は使えないものがあります' }, spots).message).toContain('霧島の宮');
  });
});

describe('入らなかったスポット', () => {
  it('選んだのに、しおりに無いものだけ', () => {
    const picked = [{ id: 'a', name: '霧島の宮' }, { id: 'b', name: '海辺の館' }, { id: 'c', name: '丘の店' }] as Spot[];
    const plan = { spots: [{ spotId: 'a', spot: { name: '霧島の宮' } }, { spotId: 'x', spot: { name: '丘の店' } }] } as Pick<Plan, 'spots'>;
    expect(missingSpots(plan, picked).map(spot => spot.name)).toEqual(['海辺の館']);
  });
});
