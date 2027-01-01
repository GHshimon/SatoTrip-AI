/** スポット一覧の検索と絞り込み。画面の状態は、道の後ろ（?q=…&city=…）にも同じ形で持つ */
import type { Spot } from '@/types';
import { categoryLabel } from './labels';
import { spotHoursView, todayInJapan } from './spotHours';

export interface SpotFilters {
  words: string;
  cities: string[];
  categories: string[];
  /** 今日が休みと分かっているものを外す */
  openOnly: boolean;
}

export const NO_FILTERS: SpotFilters = { words: '', cities: [], categories: [], openOnly: false };

/** 名前の途中に「市」や「郡」があり、そこで切ってしまう市 */
const TRICKY_CITIES = /^(四日市市|廿日市市|野々市市|蒲郡市|小郡市|大和郡山市)/;

/** 市町村名。分からなければ null（都道府県名だけのものも） */
export function cityOf(spot: Pick<Spot, 'area' | 'address'>): string | null {
  for (const text of [spot.area, spot.address]) {
    const rest = (text ?? '').replace(/^.*?(北海道|東京都|京都府|大阪府|[^\s\d〒、,]{2,3}県)/, '').trim();
    const city = rest.match(TRICKY_CITIES) ?? rest.match(/^([^\s\d、,]+?郡[^\s\d、,]+?[町村]|[^\s\d、,]+?市|[^\s\d、,]+?[町村区])/);
    if (city) return city[1];
  }
  return null;
}

const normalize = (text: string) => text.normalize('NFKC').toLowerCase();

export function filterSpots(spots: Spot[], filters: SpotFilters, today = todayInJapan()): Spot[] {
  const words = normalize(filters.words).split(/\s+/).filter(Boolean);
  return spots.filter(spot => {
    const city = cityOf(spot);
    if (filters.cities.length && !(city && filters.cities.includes(city))) return false;
    if (filters.categories.length && !filters.categories.includes(spot.category)) return false;
    if (filters.openOnly && spotHoursView(spot, today)?.closedToday) return false;
    if (!words.length) return true;
    const tags = (spot.tags ?? []).map((tag: any) => (typeof tag === 'string' ? tag : tag?.value ?? ''));
    const text = normalize([spot.name, spot.description, city, categoryLabel(spot.category), ...tags].join('\n'));
    return words.every(word => text.includes(word));
  });
}

export interface CityGroup {
  /** null は、市町村が分からないもの */
  city: string | null;
  spots: Spot[];
}

/** 市ごとに分ける。市の分からないものは最後。中は名前の順 */
export function groupByCity(spots: Spot[]): CityGroup[] {
  const groups = new Map<string | null, Spot[]>();
  for (const spot of [...spots].sort((a, b) => a.name.localeCompare(b.name, 'ja'))) {
    const city = cityOf(spot);
    groups.set(city, [...(groups.get(city) ?? []), spot]);
  }
  return [...groups]
    .map(([city, list]) => ({ city, spots: list }))
    .sort((a, b) => (a.city === null ? 1 : b.city === null ? -1 : a.city.localeCompare(b.city, 'ja')));
}

/** 選べる値と件数。1件以上あるものだけ */
export function countBy(spots: Spot[], key: (spot: Spot) => string | null): [string, number][] {
  const counts = new Map<string, number>();
  for (const spot of spots) {
    const value = key(spot);
    if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ja'));
}

const list = (value: string | null) => (value ? value.split(',').filter(Boolean) : []);

export function readFilters(query: string): SpotFilters {
  const params = new URLSearchParams(query);
  return {
    words: params.get('q') ?? '',
    cities: list(params.get('city')),
    categories: list(params.get('type')),
    openOnly: params.get('open') === '1',
  };
}

export function writeFilters(filters: SpotFilters, view: 'list' | 'map' = 'list'): string {
  const params = new URLSearchParams();
  if (filters.words) params.set('q', filters.words);
  if (filters.cities.length) params.set('city', filters.cities.join(','));
  if (filters.categories.length) params.set('type', filters.categories.join(','));
  if (filters.openOnly) params.set('open', '1');
  if (view === 'map') params.set('view', 'map');
  return params.toString();
}
