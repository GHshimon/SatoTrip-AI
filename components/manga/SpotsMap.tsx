import React, { useEffect, useRef, useState } from 'react';
import type { Spot } from '../../types';
import { AppConfig } from '../../config';
import { hasPosition } from '../../src/data/position';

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
  const mapRef = useRef<any>(null);
  const layerRef = useRef<any>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [canMove, setCanMove] = useState(false);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  // Leaflet は index.html の CDN から入る。読み込みが遅れることがあるので待つ
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const startedAt = Date.now();
    const start = () => {
      const L = (window as any).L;
      if (!L) {
        if (Date.now() - startedAt > 10000) setStatus('error');
        else timer = setTimeout(start, 100);
        return;
      }
      // 指1本で画面を送れるようにする。地図の移動は［地図を動かす］を押してから
      const map = L.map(frameRef.current, { dragging: false, scrollWheelZoom: false })
        .setView(AppConfig.MAP.DEFAULT_CENTER, AppConfig.MAP.DEFAULT_ZOOM);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      }).addTo(map);
      layerRef.current = (L.markerClusterGroup
        ? L.markerClusterGroup({
          showCoverageOnHover: false,
          maxClusterRadius: 50,
          iconCreateFunction: (cluster: any) => L.divIcon({
            className: 'mg-pin-anchor',
            html: `<span class="mg-pin mg-pin--group">${cluster.getChildCount()}</span>`,
            iconSize: [44, 44],
          }),
        })
        : L.layerGroup()).addTo(map);
      mapRef.current = map;
      setStatus('ready');
    };
    start();
    return () => {
      clearTimeout(timer);
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  const placed = spots.filter(spot => hasPosition(spot.location));
  const key = placed.map(spot => spot.id).join();

  useEffect(() => {
    const map = mapRef.current;
    if (status !== 'ready' || !map || !placed.length) return;
    map.fitBounds(placed.map(spot => [spot.location!.lat, spot.location!.lng]), { padding: [28, 28], maxZoom: 14, animate: false });
  }, [status, key]);

  useEffect(() => {
    if (status !== 'ready') return;
    const L = (window as any).L;
    layerRef.current.clearLayers();
    for (const spot of placed) {
      const pin = document.createElement('span');
      pin.className = spot.id === selectedId ? 'mg-pin mg-pin--selected' : 'mg-pin';
      L.marker([spot.location!.lat, spot.location!.lng], {
        icon: L.divIcon({ className: 'mg-pin-anchor', html: pin, iconSize: [44, 44] }),
        title: spot.name,
        alt: spot.name,
        zIndexOffset: spot.id === selectedId ? 1000 : 0,
      }).on('click', () => onSelectRef.current(spot.id)).addTo(layerRef.current);
    }
  }, [status, key, selectedId]);

  useEffect(() => {
    if (status === 'ready') mapRef.current?.dragging[canMove ? 'enable' : 'disable']();
  }, [status, canMove]);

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
