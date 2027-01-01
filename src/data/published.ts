import type { Spot } from '@/types';

/** 公開しているスポットか。backend の _apply_public_visibility_filter と同じ決まり */
export const isPublished = (spot: Pick<Spot, 'verificationStatus' | 'businessStatus'>): boolean =>
  (!spot.verificationStatus || ['verified', 'unverified'].includes(spot.verificationStatus))
  && spot.businessStatus !== 'CLOSED_PERMANENTLY';
