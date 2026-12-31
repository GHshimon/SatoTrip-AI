import React from 'react';
import type { ItineraryDay } from '../../src/api/itinerary';
import { compareDays, findVisit, readableTime, startLabel, travelLabel } from '../../src/data/itineraryView';

interface ProposalPanelProps {
  before: ItineraryDay[];
  after: ItineraryDay[];
  movedId: string;
  labelOf: (day: number) => string;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  showBefore: boolean;
  onShowBefore: (value: boolean) => void;
  /** 位置が分かる予定か。両端が分かる徒歩と車の区間だけ、調べ直す意味がある */
  hasPlace: (visitId: string) => boolean;
  onRetry: () => void;
  isRetrying: boolean;
}

const shiftLabel = (minutes: number) => (minutes > 0 ? `${minutes}分遅く` : `${-minutes}分早く`);

/** 変更すると何が変わるか。両方の日の結果を、上下に並べたまま判断できるようにする */
export const ProposalPanel: React.FC<ProposalPanelProps> = ({
  before, after, movedId, labelOf, headingRef, showBefore, onShowBefore, hasPlace, onRetry, isRetrying,
}) => {
  const from = findVisit(before, movedId)!;
  const to = findVisit(after, movedId)!;
  const differences = compareDays(before, after, movedId);
  const legs = differences.flatMap(d => d.legs);
  const unknown = legs.filter(leg => leg.travel.minutes === null);
  const canRetry = unknown.some(({ from: a, to: b, travel }) =>
    (travel.mode === 'walk' || travel.mode === 'car') && hasPlace(a.visit_id) && hasPlace(b.visit_id));

  return (
    <section className="order-proposal" aria-labelledby="order-proposal-title">
      <h2 id="order-proposal-title" ref={headingRef} tabIndex={-1}>
        <span className="order-tag order-tag--red">変更案</span>
        「{to.visit.name}」を{from.day === to.day ? `${labelOf(to.day)}の中で動かす` : `${labelOf(to.day)}へ`}
      </h2>
      <p>
        {labelOf(from.day)}の{from.visit.number}番 → {labelOf(to.day)}の{to.visit.number}番。
        始まりは{to.visit.start ? `${startLabel(to.visit)}の見込み` : `${startLabel(to.visit)}`}です。
      </p>
      <div className="order-switch" role="group" aria-label="上の地図と予定に出すもの">
        <button type="button" className="order-chip" aria-pressed={!showBefore} onClick={() => onShowBefore(false)}>変更案</button>
        <button type="button" className="order-chip" aria-pressed={showBefore} onClick={() => onShowBefore(true)}>変更前</button>
      </div>

      {differences.map(day => (
        <div key={day.day} className="order-difference">
          <h3>{labelOf(day.day)}　{day.countBefore}件{day.countAfter !== day.countBefore && ` → ${day.countAfter}件`}</h3>
          {day.warnings.map(text => <p key={text} className="order-warning">{text}</p>)}
          {day.visits.length > 0 ? (
            <ul>
              {day.visits.map(({ visit, before: was, after: now, shift }) => (
                <li key={visit.visit_id}>
                  <span>{visit.name}</span>
                  <span>
                    着く時刻 <del>{was}</del> → <strong>{now}</strong>
                    {shift !== null && `（${shiftLabel(shift)}）`}
                    {visit.fixed_start && visit.start && `　${readableTime(visit.start)}の開始は固定のまま`}
                  </span>
                </li>
              ))}
            </ul>
          ) : <p>ほかの予定の時刻は変わりません。</p>}
        </div>
      ))}

      {legs.length > 0 && (
        <details open={unknown.length > 0}>
          <summary>移動の内訳（新しい{legs.length}区間{unknown.length > 0 && `、うち未確認${unknown.length}`}）</summary>
          <ul>
            {legs.map(({ from: a, to: b, travel }) => (
              <li key={`${a.visit_id} ${b.visit_id}`}><span>{a.name} → {b.name}</span><span>{travelLabel(travel)}</span></li>
            ))}
          </ul>
          {unknown.length > 0 && <p>移動時間が分からない区間の先は、時刻を「未確認」にしています。</p>}
          {canRetry && (
            <button type="button" className="order-button" onClick={onRetry} disabled={isRetrying}>
              {isRetrying ? '調べています…' : '経路をもう一度調べる'}
            </button>
          )}
        </details>
      )}
    </section>
  );
};
