import type { Spot } from '@/types';

/**
 * 自治体の公開データの出典（docs/design/SPOT_CATALOG.md）。
 * CC BY 4.0 なので、公開データのスポットを出す画面には必ず出典を出す。
 */
export const OPEN_DATA_LICENSE_URL = 'https://creativecommons.org/licenses/by/4.0/deed.ja';

const CREDITS: { city: string; title: string; url: string }[] = [
  // 鹿児島市は、位置を同じ市の別の公開データ（AED設置施設、教育・文化施設、公園）から取っている
  { city: '鹿児島市', title: '鹿児島市「観光情報」「AED設置施設」「教育・文化施設」「公園」', url: 'https://data.bodik.jp/organization/462012' },
  { city: '霧島市', title: '霧島市「観光施設一覧」', url: 'https://data.bodik.jp/dataset/462187_tourism' },
  { city: '南九州市', title: '南九州市「観光施設一覧」', url: 'https://data.bodik.jp/dataset/462233_tourism' },
];

export function openDataCredit(spot: Pick<Spot, 'source' | 'area'>): { title: string; url: string } | null {
  if (spot.source !== 'open_data') return null;
  return CREDITS.find(credit => spot.area.includes(credit.city))
    ?? { title: '自治体の公開データ', url: 'https://data.bodik.jp/' };
}
