/** 読んだスポット。一覧へ戻ったときと、詳細を開いた直後に先に出す */
import type { Spot } from '@/types';

const byId = new Map<string, Spot>();
const byArea = new Map<string, Spot[]>();

export const cachedSpot = (id: string) => byId.get(id);
export const cachedArea = (area: string) => byArea.get(area);
export function rememberSpots(spots: Spot[], area?: string) {
  spots.forEach(spot => byId.set(spot.id, spot));
  if (area) byArea.set(area, spots);
}
