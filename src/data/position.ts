import type { Spot } from '@/types';

/** 位置が分かっているか。位置のないスポットはプランに緯度0、経度0で保存されるので、それも「なし」とみなす */
export const hasPosition = (location: Spot['location'] | null): location is NonNullable<Spot['location']> =>
  !!location && !!location.lat && !!location.lng;
