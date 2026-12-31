import { apiClient } from './client';

/** 一覧は1枚、詳細を開いたときは最大5枚。1枚ごとに Google の無料枠を使う */
export const DETAIL_PHOTO_COUNT = 5;

export interface SpotPhotoData {
  /** Google の短期アドレス。保存や使い回しをしない */
  url: string;
  authors: { name: string; url: string | null; avatar: string | null }[];
}

/** spot.image が画像のアドレスではなく、Google の写真の参照か */
export const isGooglePhoto = (image?: string | null): image is string => !!image?.startsWith('/api/spots/photo?');

export async function getSpotPhotos(image: string, limit: number): Promise<SpotPhotoData[]> {
  const ref = new URLSearchParams(image.slice(image.indexOf('?'))).get('ref') || '';
  return apiClient.get<SpotPhotoData[]>(`/api/spots/photos?ref=${encodeURIComponent(ref)}&limit=${limit}`);
}
