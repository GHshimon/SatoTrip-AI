import { useSyncExternalStore } from 'react';
import { AppConfig } from '../../config';

/**
 * Google の地図の状態。画面を開き直すまで共通。
 * - off: 鍵が無い。今までの地図（OpenStreetMap）を使う
 * - waiting: 鍵はあるが、まだ Google の地図が出ていない
 * - shown: Google の地図が実際に出た
 * - failed: 鍵、上限、通信などで出せなかった。今までの地図へ戻す
 */
export type GoogleMapStatus = 'off' | 'waiting' | 'shown' | 'failed';

let status: GoogleMapStatus = AppConfig.MAP.GOOGLE_KEY ? 'waiting' : 'off';
const listeners = new Set<() => void>();

export const googleMapStatus = () => status;

function change(next: GoogleMapStatus) {
  if (status === next) return;
  status = next;
  listeners.forEach(listener => listener());
}

export const markGoogleShown = () => { if (status === 'waiting') change('shown'); };

export function markGoogleFailed(reason: string) {
  if (status === 'failed') return;
  console.warn(`Google の地図を出せないため、今までの地図に切り替えます: ${reason}`);
  change('failed');
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export const useGoogleMapStatus = () => useSyncExternalStore(subscribe, googleMapStatus);

/**
 * 地図のある画面で、Google の写真を隠すか。
 * Google の写真は Google 以外の地図と一緒に出せないので、Google の地図が実際に出たあとだけ見せる。
 */
export const useHidePhotosNearMap = () => useGoogleMapStatus() !== 'shown';
