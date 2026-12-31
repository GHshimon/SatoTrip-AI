import React, { useEffect, useMemo, useState } from 'react';
import { Spot } from '../types';
import { getSpot } from '../src/api/spots';
import { OPEN_DATA_LICENSE_URL, openDataCredit } from '../src/data/openDataCredit';
import { isCheckedSpot, spotHoursView } from '../src/data/spotHours';

/** 出典のあるスポットの時間、休み、臨時休館。ほかのスポットでは何も出さない */
export const OpenDataHours: React.FC<{ spot: Spot }> = ({ spot }) => {
  const view = spotHoursView(spot);
  if (!view) return null;
  return (
    <div className="rounded-md bg-gray-50 px-2 py-1 space-y-0.5">
      {view.closedToday && <p className="font-bold text-red-600">今日は休みの期間です</p>}
      <p><span className="font-medium text-text-light">時間：</span>{view.hours}</p>
      <p><span className="font-medium text-text-light">休み：</span>{view.closed}</p>
      {view.closures.map(closure => (
        <p key={closure} className="text-red-600"><span className="font-medium">臨時の休み：</span>{closure}</p>
      ))}
      <p>{view.checkedOn && `${view.checkedOn}に確認。`}変わることがあるので、訪問前に公式情報でご確認ください。</p>
    </div>
  );
};

/** 公開データの出典（CC BY 4.0）。同じ出典は1回だけ出す */
export const OpenDataCredit: React.FC<{ spots: Spot[] }> = ({ spots }) => {
  const credits: { title: string; url: string }[] = [];
  for (const spot of spots) {
    const credit = openDataCredit(spot);
    if (credit && !credits.some(({ title }) => title === credit.title)) credits.push(credit);
  }
  if (credits.length === 0) return null;
  return (
    <p className="text-[11px] text-text-muted">
      出典：
      {credits.map((credit, i) => (
        <React.Fragment key={credit.title}>
          {i > 0 && '、'}
          <a href={credit.url} target="_blank" rel="noopener noreferrer" className="hover:underline">{credit.title}</a>
        </React.Fragment>
      ))}
      （<a href={OPEN_DATA_LICENSE_URL} target="_blank" rel="noopener noreferrer" className="hover:underline">CC BY 4.0</a>）を加工して作成
    </p>
  );
};

/**
 * プランに保存されたスポットは作ったときの写しなので、出典のある分だけ今の時間と休みを読み直す。
 * 読めない間は写しをそのまま返す（出典は写しの source だけで出る）。
 */
export function useCurrentOpenDataSpot(spot: Spot): Spot {
  const [current, setCurrent] = useState<Spot | null>(null);
  const isChecked = isCheckedSpot(spot);
  useEffect(() => {
    if (!isChecked) return;
    let cancelled = false;
    getSpot(spot.id).then(found => { if (!cancelled) setCurrent(found); }).catch(() => {});
    return () => { cancelled = true; };
  }, [spot.id, isChecked]);
  return useMemo(
    () => (isChecked && current?.id === spot.id
      ? { ...spot, openingHours: current.openingHours, website: current.website }
      : spot),
    [spot, current, isChecked]
  );
}
