import React, { useEffect, useRef, useState } from 'react';
import type { Spot } from '../../types';
import { AppConfig } from '../../config';
import { hasPosition } from '../../src/data/position';
import { useTripMap } from '../../src/map/useTripMap';

interface SpotsMapProps {
  spots: Spot[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

/**
 * 一覧の地図。丸いピンだけを置き、吹き出しは出さない（押したスポットは、地図の下の短冊で見せる）。
 * 管理画面の地図（components/SpotMap.tsx）とは別。
 */
export function SpotsMap({ spots, selectedId, onSelect }: SpotsMapProps) {
  const frameRef = useRef<HTMLDivElement>(null);
  const { map, status } = useTripMap(frameRef, { clusters: true, zoomButtons: true });
  const [canMove, setCanMove] = useState(false);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  const placed = spots.filter(spot => hasPosition(spot.location));
  const key = placed.map(spot => spot.id).join();

  useEffect(() => {
    if (!map || placed.length) return;
    const [lat, lng] = AppConfig.MAP.DEFAULT_CENTER;
    map.setView({ center: { lat, lng }, zoom: AppConfig.MAP.DEFAULT_ZOOM });
  }, [map]);

  useEffect(() => {
    if (placed.length) map?.fit(placed.map(spot => spot.location!), 14);
  }, [map, key]);

  useEffect(() => {
    map?.setPins(placed.map(spot => ({
      lat: spot.location!.lat,
      lng: spot.location!.lng,
      title: spot.name,
      className: spot.id === selectedId ? 'mg-pin mg-pin--selected' : 'mg-pin',
      isFront: spot.id === selectedId,
      onClick: () => onSelectRef.current(spot.id),
    })));
  }, [map, key, selectedId]);

  // 指1本で画面を送れるようにする。地図の移動は［地図を動かす］を押してから
  useEffect(() => map?.setMovable(canMove), [map, canMove]);

  const missing = spots.length - placed.length;
  return (
    <section aria-label="地図" className="mg-stack">
      <div className="mg-map">
        <div ref={frameRef} className="mg-map-canvas" />
        {status !== 'ready' && (
          <p className="mg-map-status" role="status">
            {status === 'loading' ? '地図を読み込んでいます。' : '地図を読み込めませんでした。下の一覧で選べます。'}
          </p>
        )}
      </div>
      {missing > 0 && <p className="mg-note">位置が分からない{missing}件は、地図に出ません。</p>}
      {status === 'ready' && (
        <div className="mg-inline">
          <button type="button" className="mg-chip" aria-pressed={canMove} onClick={() => setCanMove(!canMove)}>地図を動かす</button>
        </div>
      )}
    </section>
  );
}
