import { describe, expect, it } from 'vitest';
import { flatFolders, sortPlans, tripDayOf, tripPeriod } from './planList';
import { planTitle } from './planTitle';
import { routeUrl } from './tripView';

const plan = (id: string, checkInDate?: string, createdAt = '2026-01-01', days = 2) => ({ id, checkInDate, createdAt, days });

describe('マイしおり', () => {
  it('当日とこれから、日付なし、終わった旅の順', () => {
    const { upcoming, past } = sortPlans([
      plan('old', '2027-01-01'), plan('undated-old'), plan('later', '2027-06-01'), plan('today', '2027-05-02'),
      plan('undated-new', undefined, '2026-12-01'), plan('last', '2027-04-01'),
    ], '2027-05-03');
    expect(upcoming.map(p => p.id)).toEqual(['today', 'later', 'undated-new', 'undated-old']);
    expect(past.map(p => p.id)).toEqual(['last', 'old']);
  });
  it('何日目かと、日程の文', () => {
    expect(tripDayOf(plan('a', '2027-05-03'), '2027-05-04')).toBe(2);
    expect(tripDayOf(plan('a', '2027-05-03'), '2027-05-05')).toBeNull();
    expect(tripPeriod(plan('a', '2027-05-03', '', 3))).toBe('5/3〜5/5');
    expect(tripPeriod(plan('a', '2027-05-03', '', 1))).toBe('5/3');
    expect(tripPeriod(plan('a', undefined, '', 3))).toBe('3日間・日付は未定');
  });
  it('整理先は親の名前を付けて平らにする', () => {
    expect(flatFolders([{ id: 'c', name: '夏', parentId: 'p' }, { id: 'p', name: '九州' }]).map(f => f.label)).toEqual(['九州', '九州 / 夏']);
  });
  it('題の先頭の【】を外す。空になるなら元のまま', () => {
    expect(planTitle({ title: '【2日間】霧島の旅' })).toBe('霧島の旅');
    expect(planTitle({ title: '【旅】' })).toBe('【旅】');
  });
  it('道順の経由地は9か所まで', () => {
    const places = Array.from({ length: 12 }, (_, i) => ({ lat: i, lng: i }));
    const route = routeUrl(places)!;
    const params = new URL(route.url).searchParams;
    expect([route.cut, params.get('origin'), params.get('destination'), params.get('waypoints')!.split('|').length]).toEqual([true, '0,0', '9,9', 8]);
    expect(routeUrl([{ lat: 1, lng: 2 }])!.url).toContain('destination=1%2C2');
    expect(routeUrl([])).toBeNull();
  });
});
