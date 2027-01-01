import React, { useEffect, useRef, useState } from 'react';
import type { MapView } from '../../src/map/geometry';
import type { TripMap } from '../../src/map/tripMap';
import { useTripMap } from '../../src/map/useTripMap';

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
  const viewBeforeProposal = useRef<MapView | null>(null);
  const [isLarge, setIsLarge] = useState(false);
  const [wholeTrip, setWholeTrip] = useState(true);
  const hasPins = pins.length > 0;
  const { map, status } = useTripMap(frameRef, {}, hasPins);

  const focusKey = focusDays.join();
  const pinKey = JSON.stringify(pins);

  useEffect(() => {
    map?.setPins(groupByPlace(pins).map(group => {
      const isFocused = group.some(pin => focusDays.includes(pin.day));
      return {
        lat: group[0].lat,
        lng: group[0].lng,
        title: group.map(pin => `${pin.number} ${pin.name}`).join('、'),
        className: `order-pin${isFocused ? ' order-pin--focus' : ''}`,
        text: group.map(pin => pin.number).join('・'),
        isFront: isFocused,
      };
    }));
  }, [map, pinKey, focusKey]);

  // 変更案の間だけ対象の日へ寄り、終わったら元の位置と倍率に戻す
  const inView = pins.filter(pin => (wholeTrip && !isProposal) || focusDays.includes(pin.day));
  const viewKey = JSON.stringify((inView.length ? inView : pins).map(({ lat, lng }) => ({ lat, lng })));
  const fittedMap = useRef<TripMap | null>(null);
  useEffect(() => {
    if (!map) return;
    const isNewMap = fittedMap.current !== map;
    fittedMap.current = map;
    if (isProposal) {
      // 出したばかりの地図には、戻る先の位置がまだ無い
      if (!isNewMap) viewBeforeProposal.current ??= map.getView();
    } else if (viewBeforeProposal.current) {
      map.setView(viewBeforeProposal.current);
      viewBeforeProposal.current = null;
      return;
    }
    map.fit(JSON.parse(viewKey), 14);
  }, [map, viewKey, isProposal]);

  // 小さい地図の上でも、指1本で画面を送れるようにする。地図の移動は［拡大］してから
  useEffect(() => {
    map?.refreshSize();
    map?.setMovable(isLarge);
    map?.setZoomButtons(isLarge);
  }, [map, isLarge]);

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
