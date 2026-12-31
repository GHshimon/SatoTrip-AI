import React, { useEffect, useRef, useState } from 'react';

export interface OrderPin {
  number: number;
  day: number;
  name: string;
  lat: number;
  lng: number;
}

interface OrderMapProps {
  pins: OrderPin[];
  /** 目立たせる日。変更案では、元の日と移す先の2日 */
  focusDays: number[];
  /** 位置が分からず、地図に出せない予定の数 */
  missing: number;
  isProposal: boolean;
}

/** 同じ場所の予定は、1本のピンに番号を並べる */
const groupByPlace = (pins: OrderPin[]): OrderPin[][] => {
  const groups = new Map<string, OrderPin[]>();
  for (const pin of pins) {
    const key = `${pin.lat.toFixed(4)},${pin.lng.toFixed(4)}`;
    groups.set(key, [...(groups.get(key) ?? []), pin]);
  }
  return [...groups.values()];
};

/**
 * 順番の画面の実際の地図。番号だけを置き、線は引かない（道のりを取得していない区間を、つながって見せない）。
 */
export const OrderMap: React.FC<OrderMapProps> = ({ pins, focusDays, missing, isProposal }) => {
  const frameRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const layerRef = useRef<any>(null);
  const viewBeforeProposal = useRef<{ center: any; zoom: number } | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [isLarge, setIsLarge] = useState(false);
  const [wholeTrip, setWholeTrip] = useState(true);
  const hasPins = pins.length > 0;

  // Leaflet は index.html の CDN から入る。読み込みが遅れることがあるので待つ
  useEffect(() => {
    if (!hasPins) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const startedAt = Date.now();
    const start = () => {
      const L = (window as any).L;
      if (!L) {
        if (Date.now() - startedAt > 10000) setStatus('error');
        else timer = setTimeout(start, 100);
        return;
      }
      // 小さい地図の上でも、指1本で画面を送れるようにする。地図の移動は［拡大］してから
      const map = L.map(frameRef.current, { dragging: false, scrollWheelZoom: false, zoomControl: false });
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      }).addTo(map);
      layerRef.current = L.layerGroup().addTo(map);
      mapRef.current = map;
      setStatus('ready');
    };
    start();
    return () => {
      clearTimeout(timer);
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, [hasPins]);

  const focusKey = focusDays.join();
  const pinKey = JSON.stringify(pins);

  useEffect(() => {
    const map = mapRef.current;
    if (status !== 'ready' || !map) return;
    const L = (window as any).L;
    layerRef.current.clearLayers();
    for (const group of groupByPlace(pins)) {
      const isFocused = group.some(pin => focusDays.includes(pin.day));
      const label = document.createElement('span');
      label.className = `order-pin${isFocused ? ' order-pin--focus' : ''}`;
      label.textContent = group.map(pin => pin.number).join('・');
      L.marker([group[0].lat, group[0].lng], {
        icon: L.divIcon({ className: 'order-pin-anchor', html: label, iconSize: [0, 0] }),
        title: group.map(pin => `${pin.number} ${pin.name}`).join('、'),
        keyboard: false,
        interactive: false,
        zIndexOffset: isFocused ? 1000 : 0,
      }).addTo(layerRef.current);
    }
  }, [status, pinKey, focusKey]);

  // 変更案の間だけ対象の日へ寄り、終わったら元の位置と倍率に戻す
  const inView = pins.filter(pin => (wholeTrip && !isProposal) || focusDays.includes(pin.day));
  const viewKey = JSON.stringify((inView.length ? inView : pins).map(pin => [pin.lat, pin.lng]));
  useEffect(() => {
    const map = mapRef.current;
    if (status !== 'ready' || !map) return;
    if (isProposal) {
      viewBeforeProposal.current ??= { center: map.getCenter(), zoom: map.getZoom() };
    } else if (viewBeforeProposal.current) {
      const { center, zoom } = viewBeforeProposal.current;
      viewBeforeProposal.current = null;
      map.setView(center, zoom, { animate: false });
      return;
    }
    map.fitBounds(JSON.parse(viewKey), { padding: [28, 28], maxZoom: 14, animate: false });
  }, [status, viewKey, isProposal]);

  useEffect(() => {
    const map = mapRef.current;
    if (status !== 'ready' || !map) return;
    map.invalidateSize();
    map.dragging[isLarge ? 'enable' : 'disable']();
    if (isLarge) map.addControl(map.zoomControl ??= (window as any).L.control.zoom());
    else if (map.zoomControl) map.removeControl(map.zoomControl);
  }, [status, isLarge]);

  const missingNote = missing > 0 && `位置が分からない${missing}件は、地図に出ません。`;
  if (!hasPins) {
    return <p className="order-map-note">位置が分かる予定がまだないため、地図は出せません。順番と時刻は変えられます。</p>;
  }

  return (
    <section aria-label="実際の地図" className={`order-map${isLarge ? ' order-map--large' : ''}`}>
      <div className="order-map-frame">
        <div ref={frameRef} className="order-map-canvas" />
        {isProposal && <span className="order-map-label">変更案</span>}
        {status !== 'ready' && (
          <p className="order-map-status">
            {status === 'loading' ? '地図を読み込んでいます…' : '地図を読み込めませんでした。順番は変えられます。'}
          </p>
        )}
      </div>
      <div className="order-map-tools">
        <p>番号は訪問の順。朱色が{isProposal ? '変わる日' : '選んだ日'}。{missingNote}</p>
        <button type="button" className="order-chip" aria-pressed={!wholeTrip} disabled={isProposal}
          onClick={() => setWholeTrip(!wholeTrip)}>この日だけ</button>
        <button type="button" className="order-chip" aria-pressed={isLarge}
          onClick={() => setIsLarge(!isLarge)}>{isLarge ? '小さく' : '拡大'}</button>
      </div>
    </section>
  );
};
