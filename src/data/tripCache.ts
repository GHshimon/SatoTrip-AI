/** 当日の画面で、通信が無いときに出す写し。最後に読んだ1冊分だけ。ログアウトで消す */
import type { Itinerary } from '../api/itinerary';
import type { Plan } from '../../types';

const KEY = 'satotrip_today_cache';

export interface TripCache { planId: string; readAt: string; plan: Plan; itinerary: Itinerary }

export const saveTripCache = (value: TripCache): void => {
  try {
    localStorage.setItem(KEY, JSON.stringify(value));
  } catch { /* 残せないときは、通信があるときだけ出る */ }
};

export const readTripCache = (planId: string): TripCache | null => {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    return saved?.planId === planId && saved.plan && saved.itinerary ? saved : null;
  } catch {
    return null;
  }
};

export const clearTripCache = (): void => {
  try {
    localStorage.removeItem(KEY);
  } catch { /* 保存領域が使えなければ、写しも無い */ }
};
