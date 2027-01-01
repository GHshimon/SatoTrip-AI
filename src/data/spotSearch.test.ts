import { describe, expect, it } from 'vitest';
import type { Spot } from '@/types';
import { NO_FILTERS, cityOf, filterSpots, groupByCity, readFilters, writeFilters } from './spotSearch';

const spot = (name: string, extra: Partial<Spot> = {}): Spot => ({
  id: name, name, description: '', area: '鹿児島県霧島市', category: 'HotSpring', durationMinutes: 60,
  rating: null, image: '', ...extra,
});

describe('cityOf', () => {
  it('住所か area から市町村名を取る', () => {
    expect(cityOf({ area: '鹿児島県霧島市' })).toBe('霧島市');
    expect(cityOf({ area: '鹿児島県', address: '〒892-0000 鹿児島県鹿児島市城山町' })).toBe('鹿児島市');
    expect(cityOf({ area: '南九州市' })).toBe('南九州市');
    expect(cityOf({ area: '鹿児島県肝付郡肝付町' })).toBe('肝付郡肝付町');
  });
  it('名前の途中に「市」や「郡」がある市を、途中で切らない', () => {
    expect(cityOf({ area: '三重県四日市市諏訪町' })).toBe('四日市市');
    expect(cityOf({ area: '愛知県蒲郡市竹島町' })).toBe('蒲郡市');
  });
  it('都道府県名だけなら null', () => {
    expect(cityOf({ area: '鹿児島県' })).toBeNull();
  });
});

describe('filterSpots', () => {
  const spots = [
    spot('ＡＢＣ温泉', { description: '海が見える' }),
    spot('城山展望台', { area: '鹿児島県鹿児島市', category: 'ScenicView', tags: ['夜景'] }),
  ];
  const names = (filters: Partial<typeof NO_FILTERS>) =>
    filterSpots(spots, { ...NO_FILTERS, ...filters }).map(s => s.name);

  it('全角半角と大文字小文字を区別しない', () => {
    expect(names({ words: 'abc' })).toEqual(['ＡＢＣ温泉']);
  });
  it('空白で区切った言葉を全部含むもの。市、種類の名前、タグも対象', () => {
    expect(names({ words: '鹿児島市　夜景' })).toEqual(['城山展望台']);
    expect(names({ words: '温泉 海' })).toEqual(['ＡＢＣ温泉']);
    expect(names({ words: '温泉 夜景' })).toEqual([]);
  });
  it('市の中はどれか、市と種類は両方', () => {
    expect(names({ cities: ['霧島市', '鹿児島市'] })).toHaveLength(2);
    expect(names({ cities: ['霧島市'], categories: ['ScenicView'] })).toEqual([]);
  });
  it('今日が休みと分かっているものだけを外す', () => {
    const closed = spot('休みの館', { source: 'official', openingHours: { annualClosed: [['01-01', '01-01']] } });
    const filters = { ...NO_FILTERS, openOnly: true };
    expect(filterSpots([closed, spots[0]], filters, '2027-01-01')).toEqual([spots[0]]);
    expect(filterSpots([closed, spots[0]], filters, '2027-01-02')).toHaveLength(2);
  });
});

describe('groupByCity', () => {
  it('市の分からないものは最後', () => {
    const groups = groupByCity([spot('あ', { area: '鹿児島県' }), spot('い')]);
    expect(groups.map(g => g.city)).toEqual(['霧島市', null]);
  });
});

describe('道の後ろの形', () => {
  it('書いたものを読むと同じ', () => {
    const filters = { words: '城 山', cities: ['霧島市'], categories: ['HotSpring', 'Food'], openOnly: true };
    expect(readFilters(writeFilters(filters, 'map'))).toEqual(filters);
    expect(writeFilters(NO_FILTERS)).toBe('');
  });
});
