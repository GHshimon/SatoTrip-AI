/** スポット詳細の外への行き先。データの値をそのまま href にしない */
import type { Spot } from '@/types';
import { hasPosition } from './position';

export function mapsUrl(spot: Pick<Spot, 'location' | 'placeId'>): string | null {
  if (!hasPosition(spot.location)) return null;
  const params = new URLSearchParams({ api: '1', query: `${spot.location.lat},${spot.location.lng}` });
  if (spot.placeId) params.set('query_place_id', spot.placeId);
  return `https://www.google.com/maps/search/?${params}`;
}

/** http と https だけ */
export function safeHttpUrl(value: string | null | undefined): string | null {
  return value && /^https?:\/\/[^\s]+$/i.test(value.trim()) ? value.trim() : null;
}

export function telHref(phone: string | null | undefined): string | null {
  const digits = (phone ?? '').normalize('NFKC').replace(/[^\d+]/g, '');
  return digits.length >= 3 ? `tel:${digits}` : null;
}
