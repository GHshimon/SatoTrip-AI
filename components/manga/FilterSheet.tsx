import React, { useState } from 'react';
import type { Spot } from '../../types';
import { categoryLabel } from '../../src/data/labels';
import { cityOf, countBy, filterSpots, type SpotFilters } from '../../src/data/spotSearch';
import { Sheet } from './Sheet';

interface FilterSheetProps {
  isOpen: boolean;
  spots: Spot[];
  filters: SpotFilters;
  onApply: (filters: SpotFilters) => void;
  onClose: () => void;
}

/** 絞り込み。選んでいる間は下書きで、「○件を見る」を押すまで一覧は変えない */
export function FilterSheet(props: FilterSheetProps) {
  return props.isOpen ? <OpenFilterSheet {...props} /> : null;
}

function OpenFilterSheet({ spots, filters, onApply, onClose }: FilterSheetProps) {
  const [draft, setDraft] = useState(filters);
  const count = filterSpots(spots, draft).length;
  const toggle = (key: 'cities' | 'categories', value: string) => setDraft({
    ...draft,
    [key]: draft[key].includes(value) ? draft[key].filter(other => other !== value) : [...draft[key], value],
  });
  const group = (legend: string, key: 'cities' | 'categories', options: [string, number][], label: (value: string) => string) =>
    options.length > 0 && (
      <fieldset className="mg-group">
        <legend>{legend}</legend>
        <div className="mg-chips">
          {options.map(([value, n]) => (
            <button key={value} type="button" className="mg-chip" aria-pressed={draft[key].includes(value)}
              onClick={() => toggle(key, value)}>{label(value)} {n}</button>
          ))}
        </div>
      </fieldset>
    );

  return (
    <Sheet isOpen title="絞り込む" onClose={onClose} footer={<>
      {count === 0 && <p role="status">条件に合うスポットがありません。条件を減らしてください。</p>}
      <button type="button" className="mg-button" onClick={() => setDraft({ ...draft, cities: [], categories: [], openOnly: false })}>条件を外す</button>
      <button type="button" className="mg-button mg-button--primary" disabled={count === 0}
        onClick={() => { onApply(draft); onClose(); }}>{count}件を見る</button>
    </>}>
      {group('市町村', 'cities', countBy(spots, cityOf), value => value)}
      {group('種類', 'categories', countBy(spots, spot => spot.category), categoryLabel)}
      <label className="mg-check">
        <input type="checkbox" checked={draft.openOnly} onChange={() => setDraft({ ...draft, openOnly: !draft.openOnly })} />
        今日が休みと分かっているものを外す
      </label>
    </Sheet>
  );
}
