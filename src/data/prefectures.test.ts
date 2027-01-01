import { describe, expect, it } from 'vitest';
import type { Spot } from '../../types';
import { groupByPrefecture, joinAreas, PREFECTURES, prefectureOf, prefecturesIn, TILES } from './prefectures';

// backend/tests/itinerary/test_plan_areas.py の test_prefecture_of と同じ表
const CASES: Array<[string[], string | null]> = [
  [['鹿児島県霧島市'], '鹿児島県'],
  [['鹿児島県 鹿児島市'], '鹿児島県'],
  [['日本、〒890-0053 鹿児島県鹿児島市中央町1-1'], '鹿児島県'],
  [['霧島市', '鹿児島県霧島市牧園町高千穂'], '鹿児島県'],
  [['鹿児島'], '鹿児島県'],
  [['東京都千代田区'], '東京都'],
  [['京都市東山区'], '京都府'],
  [['札幌市中央区'], '北海道'],
  [['仙台市青葉区'], '宮城県'],
  [['大阪府大阪市福島区'], '大阪府'],
  [['福島区'], null],
  [['霧島市'], null],
  [['', ''], null],
];

describe('都道府県', () => {
  it('地域名や住所から県を決める', () => {
    for (const [texts, expected] of CASES) expect(prefectureOf(...texts)).toBe(expected);
  });
  it('47すべてを、正式な名前と短い名前で見つける', () => {
    expect(PREFECTURES.length).toBe(47);
    for (const name of PREFECTURES) {
      expect(prefectureOf(`${name}中央町`)).toBe(name);
      expect(prefectureOf(name === '北海道' ? name : name.slice(0, -1))).toBe(name);
    }
  });
  it('保存済みのプランの地域を読む', () => {
    expect(prefecturesIn(joinAreas(['宮崎県', '鹿児島県']))).toEqual(['宮崎県', '鹿児島県']);
    expect(prefecturesIn('鹿児島県鹿児島市')).toEqual(['鹿児島県']);
    expect(prefecturesIn('鹿児島')).toEqual(['鹿児島県']);
    expect(prefecturesIn('箱根')).toEqual([]);
  });
  it('選んだスポットを県ごとに分け、分からないものを残す', () => {
    const spot = (name: string, area: string, address?: string) => ({ id: name, name, area, address } as Spot);
    const { counts, unknown } = groupByPrefecture([
      spot('a', '鹿児島県霧島市'), spot('b', '霧島市', '鹿児島県霧島市1'), spot('c', '宮崎県日南市'), spot('d', '霧島市'),
    ]);
    expect(counts).toEqual({ 鹿児島県: 2, 宮崎県: 1 });
    expect(unknown.map(s => s.id)).toEqual(['d']);
  });
  it('地図の四角は47あり、重ならない', () => {
    expect(Object.keys(TILES).sort()).toEqual([...PREFECTURES].sort());
    const cells = Object.values(TILES).flatMap(([x, y, w = 1, h = 1]) =>
      Array.from({ length: w * h }, (_, i) => `${x + (i % w)},${y + Math.floor(i / w)}`));
    expect(new Set(cells).size).toBe(cells.length);
  });
});
