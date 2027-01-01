import React, { useEffect, useRef, useState } from 'react';
import { SPOT_DISCOVERY_PATH } from '../../config';
import type { Spot } from '../../types';
import { getFavoriteSpots } from '../../src/api/favorites';
import { getSpotsByArea } from '../../src/api/spots';
import { MAX_CHANGES, toItineraryError } from '../../src/api/itinerary';
import { addChanges, splitExisting } from '../../src/data/addToTrip';
import { errorText } from '../../src/data/errorText';
import { categoryLabel } from '../../src/data/labels';
import { prefecturesIn } from '../../src/data/prefectures';
import { isPublished } from '../../src/data/published';
import { toggleSelected } from '../../src/data/selection';
import { cityOf, countBy, filterSpots, NO_FILTERS } from '../../src/data/spotSearch';
import { UNKNOWN_MESSAGE, type Trip } from '../../src/hooks/useTrip';
import { useHidePhotosNearMap } from '../../src/map/googleStatus';
import { Failed } from './Failed';
import { Loading } from './Loading';
import { Sheet } from './Sheet';
import { SpotRow } from './SpotRow';
import { OpenDataCredit } from '../OpenDataInfo';

const PAGE = 100;
/** 一度に並べる件数。多いときは、言葉と条件で絞ってもらう */
const SHOWN = 60;

async function loadArea(area: string): Promise<Spot[]> {
  const spots: Spot[] = [];
  for (let skip = 0; ; skip += PAGE) {
    const page = await getSpotsByArea(area, skip, PAGE);
    spots.push(...page);
    if (page.length < PAGE) return spots;
  }
}

interface AddSpotsSheetProps {
  trip: Trip;
  day: number;
  dayName: string;
  /** 最初からマイスポットだけを出す */
  clippedOnly?: boolean;
  category?: string;
  words?: string;
  onDone: (count: number, from: number, revision: number) => void;
  onClose: () => void;
}

/** 予定を足す。送り方は「しおりに足す」と同じ */
export function AddSpotsSheet({ trip, day, dayName, clippedOnly = false, category = '', words = '', onDone, onClose }: AddSpotsSheetProps) {
  const [spots, setSpots] = useState<Spot[] | null>(null);
  const [clipped, setClipped] = useState<Spot[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [onlyClipped, setOnlyClipped] = useState(clippedOnly);
  const [filters, setFilters] = useState({ ...NO_FILTERS, words, categories: category ? [category] : [] });
  const [picked, setPicked] = useState<Spot[]>([]);
  const [issues, setIssues] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const [isUnknown, setUnknown] = useState(false);
  const [isBusy, setBusy] = useState(false);
  const busy = useRef(false);
  const hidePhotosNearMap = useHidePhotosNearMap();

  const areas = prefecturesIn(trip.plan!.area);
  useEffect(() => {
    let cancelled = false;
    setLoadError('');
    Promise.all([
      Promise.all((areas.length ? areas : [trip.plan!.area]).map(loadArea)).then(lists => lists.flat()),
      getFavoriteSpots().catch(() => []),
    ])
      .then(([all, favorites]) => { if (!cancelled) { 
          setSpots(all);
          // 公開を止めたものは足せない
          setClipped(favorites.filter(isPublished));
          // 宿として載せているものが無ければ、全部から選べるようにする
          if (category && !all.some(spot => spot.category === category)) setFilters(now => ({ ...now, categories: [] }));
        } })
      .catch(error => { if (!cancelled) setLoadError(errorText(error, 'スポットを読み込めませんでした。')); });
    return () => { cancelled = true; };
  }, [attempt]);

  const source = (onlyClipped ? clipped : spots) ?? [];
  const shown = filterSpots(source, filters);
  const filterCount = filters.cities.length + filters.categories.length;
  const existing = splitExisting(picked, trip.itinerary!).existing;

  const toggle = (spot: Spot) => {
    setIssues([]);
    setMessage('');
    const { selected, full } = toggleSelected(picked, spot, MAX_CHANGES);
    setPicked(selected);
    if (full) setMessage(`一度に選べるのは${MAX_CHANGES}件までです。`);
  };
  const toggleFilter = (key: 'cities' | 'categories', value: string) => setFilters({
    ...filters, [key]: filters[key].includes(value) ? filters[key].filter(v => v !== value) : [...filters[key], value],
  });

  const add = async () => {
    if (busy.current || !picked.length) return;
    busy.current = true;
    setBusy(true);
    setMessage('');
    const changes = addChanges(picked, day);
    try {
      if (!isUnknown && !issues.length) {
        const found = await trip.check(changes);
        if (found.length) { setIssues(found); return; }
      }
      const result = await trip.send(changes);
      if (result.ok === false) {
        setUnknown(result.failure.noResponse);
        if (!result.failure.noResponse) { setIssues([]); setMessage(result.failure.message); }
        return;
      }
      onDone(changes.length, result.from, result.revision);
      onClose();
    } catch (error) {
      setMessage(toItineraryError(error).message);
    } finally {
      busy.current = false;
      setBusy(false);
    }
  };

  const chips = (legend: string, key: 'cities' | 'categories', options: [string, number][], label: (v: string) => string) =>
    options.length > 1 && (
      <fieldset className="mg-group">
        <legend>{legend}</legend>
        <div className="mg-chips">
          {options.map(([value]) => (
            <button key={value} type="button" className="mg-chip" aria-pressed={filters[key].includes(value)}
              onClick={() => toggleFilter(key, value)}>{label(value)}</button>
          ))}
        </div>
      </fieldset>
    );

  return (
    <Sheet isOpen title={`${dayName}に足す`} onClose={() => { if (!isBusy) onClose(); }} keepOnBackdrop={isBusy || isUnknown || picked.length > 0}
      footer={<>
        {isUnknown && <p role="alert" className="mg-bar-wide">{UNKNOWN_MESSAGE}</p>}
        {message && <p role="alert" className="mg-warning mg-bar-wide">{message}</p>}
        {issues.length > 0 && <div role="alert" className="mg-warning mg-bar-wide">{issues.map(text => <p key={text}>{text}</p>)}</div>}
        {existing.length > 0 && <p className="mg-note mg-bar-wide">もう入っているものがあります（{existing.map(s => s.name).join('、')}）。足すと2回になります。</p>}
        {!picked.length && <p className="mg-note mg-bar-wide">スポットを選ぶと足せます。</p>}
        <button type="button" className="mg-button mg-button--primary mg-button--block mg-bar-wide" disabled={isBusy || !picked.length} onClick={add}>
          {isBusy ? '確かめています' : isUnknown ? 'もう一度確かめる'
            : !picked.length ? '予定を足す' : `${issues.length ? 'それでも' : `${dayName}に`}${picked.length}件足す`}
        </button>
      </>}>
      {loadError ? <Failed message={loadError} onRetry={() => setAttempt(attempt + 1)} />
        : !spots ? <Loading label="スポットを読み込んでいます。" />
          : (
            <fieldset className="mg-stack" disabled={isBusy || isUnknown}>
              <input className="mg-input" type="search" aria-label="スポットを探す" placeholder="名前、市、種類で探す"
                value={filters.words} onChange={(e: { target: HTMLInputElement }) => setFilters({ ...filters, words: e.target.value })} />
              <label className="mg-check">
                <input type="checkbox" checked={onlyClipped} onChange={() => setOnlyClipped(!onlyClipped)} />
                マイスポットだけ
              </label>
              {/* 開いたままだと、スマホで一覧が面の下へ押し出される */}
              <details>
                <summary className="mg-link">市町村と種類で絞る{filterCount > 0 && `（${filterCount}）`}</summary>
                <div className="mg-stack">
                  {chips('市町村', 'cities', countBy(source, cityOf), v => v)}
                  {chips('種類', 'categories', countBy(source, s => s.category), categoryLabel)}
                </div>
              </details>
              <p role="status" className="mg-number">{shown.length}件{shown.length > SHOWN && `（${SHOWN}件まで表示）`}</p>
              {!shown.length && <p>条件に合うスポットがありません。</p>}
              <div className="mg-rows">
                {shown.slice(0, SHOWN).map(spot => (
                  <SpotRow key={spot.id} spot={spot} hideGooglePhoto={hidePhotosNearMap}
                    check={{ checked: picked.some(s => s.id === spot.id), onChange: () => toggle(spot) }} />
                ))}
              </div>
              {onlyClipped && !source.length && <a className="mg-link" href={`#${SPOT_DISCOVERY_PATH}`}>スポットを探す</a>}
              <OpenDataCredit spots={shown.slice(0, SHOWN)} />
            </fieldset>
          )}
    </Sheet>
  );
}
