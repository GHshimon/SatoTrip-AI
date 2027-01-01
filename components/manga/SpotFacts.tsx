import React from 'react';
import type { Spot } from '../../types';
import { isCheckedSpot, spotHoursView } from '../../src/data/spotHours';

const yen = (value: number) => value.toLocaleString('ja-JP');

/** 行く前に確かめること。無い項目は行ごと出さない（時間と休みだけは「未確認」） */
export function SpotFacts({ spot }: { spot: Spot }) {
  const view = spotHoursView(spot);
  const weekdays = !isCheckedSpot(spot) ? spot.openingHours?.weekdayDescriptions : undefined;
  const level = spot.priceLevel;
  const priceBand = level == null ? null : level <= 0 ? '無料' : '¥'.repeat(Math.min(level, 4));
  const hasRange = spot.priceRangeMin != null && spot.priceRangeMax != null;

  return (
    <div className="mg-stack">
      <dl className="mg-facts">
        <div>
          <dt>時間</dt>
          <dd>
            {weekdays?.length ? (
              <details>
                <summary className="mg-link">曜日ごとの時間を見る</summary>
                <ul>{weekdays.map((day, i) => <li key={i}>{day}</li>)}</ul>
              </details>
            ) : view?.hours ?? '未確認'}
          </dd>
        </div>
        <div><dt>休み</dt><dd>{view?.closed ?? '未確認'}</dd></div>
        {!!view?.closures.length && (
          <div><dt>臨時の休み</dt><dd className="mg-warning">{view.closures.map(closure => <p key={closure}>{closure}</p>)}</dd></div>
        )}
        {view?.checkedOn && <div><dt>確認日</dt><dd>{view.checkedOn}</dd></div>}
        {/* 公開データのスポットは、目安の根拠が無いので出さない */}
        {!isCheckedSpot(spot) && spot.durationMinutes > 0 && <div><dt>滞在の目安</dt><dd>{spot.durationMinutes}分</dd></div>}
        {priceBand && (
          <div>
            <dt>価格帯</dt>
            <dd>
              {priceBand}（Googleの価格水準による）
              {hasRange && <p>概算 {yen(spot.priceRangeMin!)}〜{yen(spot.priceRangeMax!)}円（Google）</p>}
            </dd>
          </div>
        )}
      </dl>
      <p className="mg-note">変わることがあるので、行く前に公式の情報で確かめてください。</p>
    </div>
  );
}
