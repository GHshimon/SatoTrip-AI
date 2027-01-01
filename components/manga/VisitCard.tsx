import React, { useEffect, useRef } from 'react';
import type { PlanSpot } from '../../types';
import type { ItineraryVisit } from '../../src/api/itinerary';
import { categoryLabel } from '../../src/data/labels';
import { activitiesLabel, isOvernight, overnightLabel, startLabel, stayLabel } from '../../src/data/itineraryView';
import { hasPosition } from '../../src/data/position';
import { isPublished } from '../../src/data/published';
import { safeHttpUrl, telHref } from '../../src/data/spotLinks';
import { searchUrl } from '../../src/data/tripView';
import { useHidePhotosNearMap } from '../../src/map/googleStatus';
import { useCurrentOpenDataSpot } from '../OpenDataInfo';
import { SpotThumb } from '../SpotPhoto';
import { SpotGlyph } from '../design/SpotGlyph';
import { SpotFacts } from './SpotFacts';

interface VisitCardProps {
  visit: ItineraryVisit;
  /** しおりに保存しているスポットの中身。読めないときは名前と時刻だけ出す */
  planSpot?: PlanSpot;
  planId: string;
  isOpen: boolean;
  onToggle: () => void;
  onRemove: () => void;
}

export const VisitCard: React.FC<VisitCardProps> = ({ visit, planSpot, planId, isOpen, onToggle, onRemove }) => {
  const overnight = isOvernight(visit);
  const noPlace = !!planSpot && !hasPosition(planSpot.spot.location);
  const hidePhotosNearMap = useHidePhotosNearMap();
  const ref = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(isOpen);
  useEffect(() => {
    if (isOpen && !wasOpen.current) ref.current?.scrollIntoView({ block: 'nearest' });
    wasOpen.current = isOpen;
  }, [isOpen]);

  const meta = [
    categoryLabel(visit.category),
    overnightLabel(visit) ?? stayLabel(visit),
    activitiesLabel(visit.activities),
  ].filter(Boolean).join('・');

  return (
    <div ref={ref} id={`visit-${visit.visit_id}`} className="mg-visit">
      <h3>
        <button type="button" aria-expanded={isOpen} onClick={onToggle}>
          <span className="mg-visit-time">{startLabel(visit)}</span>
          <span className="mg-visit-thumb-space" />
          <span className="mg-row-body">
            <span className="mg-row-name">{visit.name}</span>
            <span className="mg-row-meta">{meta}</span>
            <span className="mg-inline">
              {visit.fixed_start && <span className="mg-tag">開始を固定</span>}
              {planSpot?.isMustVisit && <span className="mg-tag">選んだスポット</span>}
              {noPlace && <span className="mg-tag mg-tag--red">場所は未確認</span>}
            </span>
          </span>
        </button>
        {/* 写真は押すと大きく開くボタンになるので、予定を開くボタンの外に置いて、上の空きに重ねる */}
        <SpotThumb src={planSpot?.spot.image} name={visit.name} className="mg-thumb mg-visit-thumb"
          hideGooglePhoto={hidePhotosNearMap} fallback={<SpotGlyph category={visit.category as any} />} />
      </h3>
      {isOpen && (
        <div className="mg-visit-more">
          {noPlace && <p className="mg-warning">位置が分からないため、地図と移動の時間に入っていません。</p>}
          {planSpot && <VisitFacts planSpot={planSpot} visit={visit} noPlace={noPlace} />}
          <div className="mg-inline">
            {!overnight && (
              <a className="mg-button" href={`#/plan/${planId}/stay/${encodeURIComponent(visit.visit_id)}`}>過ごし方と滞在</a>
            )}
            <button type="button" className="mg-button mg-button--danger" onClick={onRemove}>
              {overnight ? 'この宿をしおりから外す' : 'しおりから外す'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

function VisitFacts({ planSpot, visit, noPlace }: { planSpot: PlanSpot; visit: ItineraryVisit; noPlace: boolean }) {
  const spot = useCurrentOpenDataSpot(planSpot.spot);
  const tel = telHref(spot.phone);
  const website = safeHttpUrl(spot.website);
  const note = visit.note && !['宿泊', '出発'].includes(visit.note) ? visit.note : null;
  const memo = (visit as { memo?: string | null }).memo;
  const tags = (spot.tags ?? []).map((tag: any) => (typeof tag === 'string' ? tag : tag?.value ?? '')).filter(Boolean);
  return (
    <>
      <SpotFacts spot={spot} />
      <dl className="mg-facts">
        {spot.address && <div><dt>住所</dt><dd>{spot.address}</dd></div>}
        {tel && <div><dt>電話</dt><dd><a className="mg-link" href={tel}>{spot.phone}</a></dd></div>}
        {website && (
          <div><dt>公式サイト</dt><dd><a className="mg-link" href={website} target="_blank" rel="noopener noreferrer">公式サイトを開く</a></dd></div>
        )}
        {memo && <div><dt>メモ</dt><dd>{memo}</dd></div>}
        {note && <div><dt>ひとこと</dt><dd>{note}<p className="mg-fine">AIが書いた文のことがあります。行く前に公式の情報も確かめてください。</p></dd></div>}
        {tags.length > 0 && <div><dt>タグ</dt><dd>{tags.join('、')}</dd></div>}
      </dl>
      <div className="mg-inline">
        {spot.id && isPublished(spot) && <a className="mg-link" href={`#/spot/${encodeURIComponent(spot.id)}`}>スポットの詳細を見る</a>}
        {noPlace && spot.address && (
          <a className="mg-link" href={searchUrl(spot.address)} target="_blank" rel="noopener noreferrer">Googleマップで住所を探す</a>
        )}
      </div>
    </>
  );
}
