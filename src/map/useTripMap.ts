import { useEffect, useState, type RefObject } from 'react';
import { googleEngine } from './googleMap';
import { useGoogleMapStatus } from './googleStatus';
import { leafletEngine } from './leafletMap';
import type { TripMap, TripMapOptions } from './tripMap';

/**
 * 枠の中に地図を1枚出す。鍵があれば Google Maps、無いときと出せなかったときは今までの地図。
 * 途中で切り替わると map が新しくなるので、丸や位置は map を見て置き直す。
 */
export function useTripMap(frameRef: RefObject<HTMLElement | null>, options: TripMapOptions = {}, isEnabled = true) {
  const google = useGoogleMapStatus();
  const isGoogle = google === 'waiting' || google === 'shown';
  const [map, setMap] = useState<TripMap | null>(null);
  const [hasFailed, setFailed] = useState(false);

  useEffect(() => {
    if (!isEnabled) return;
    const engine = isGoogle ? googleEngine : leafletEngine;
    let isGone = false;
    let made: TripMap | null = null;
    engine.ready().then(() => {
      if (isGone || !frameRef.current) return;
      made = engine.create(frameRef.current, options);
      setMap(made);
    }).catch(error => {
      // Google が駄目だったときは、状態が変わって今までの地図でやり直す
      if (isGone || isGoogle) return;
      console.error('Failed to initialize map', error);
      setFailed(true);
    });
    return () => {
      isGone = true;
      made?.remove();
      setMap(null);
      setFailed(false);
    };
  }, [isEnabled, isGoogle]);

  const status: 'loading' | 'ready' | 'error' = hasFailed ? 'error' : !map || google === 'waiting' ? 'loading' : 'ready';
  return { map, status };
}
