import React, { useEffect, useRef, useState } from 'react';
import type { Spot } from '../../types';
import { AppConfig } from '../../config';
import { categoryLabel } from '../../src/data/labels';
import { NO_FILTERS, filterSpots, groupByCity, readFilters, writeFilters, type SpotFilters } from '../../src/data/spotSearch';
import { takeListPosition } from '../../src/hooks/listPosition';
import { useClips } from '../../src/hooks/useClips';
import { useSelection } from '../../src/hooks/useSelection';
import { useAuth } from '../../src/contexts/AuthContext';
import { useToast } from '../Toast';
import { OpenDataCredit } from '../OpenDataInfo';
import { AddToTripSheet } from './AddToTripSheet';
import { ClipButton } from './ClipButton';
import { ClipInvite } from './ClipInvite';
import { Empty } from './Empty';
import { FilterSheet } from './FilterSheet';
import { Icon } from './Icon';
import { LoginSheet } from './LoginSheet';
import { SelectionBar } from './SelectionBar';
import { SpotRow } from './SpotRow';
import { SpotsMap } from './SpotsMap';

type View = 'list' | 'map';
const query = () => window.location.hash.split('?')[1] ?? '';
const readView = (): View => (new URLSearchParams(query()).get('view') === 'map' ? 'map' : 'list');

interface SpotBrowserProps {
  spots: Spot[];
  allowMap?: boolean;
  /** 件数が少ないときは、検索と絞り込みを出さない */
  showSearch?: boolean;
}

/** 検索、絞り込み、市ごとの短冊、まとめて選ぶ。一覧とマイスポットで使う */
export function SpotBrowser({ spots, allowMap, showSearch = true }: SpotBrowserProps) {
  const [filters, setFilters] = useState<SpotFilters>(() => (showSearch ? readFilters(query()) : NO_FILTERS));
  const [view, setView] = useState<View>(() => (allowMap ? readView() : 'list'));
  const [isFilterOpen, setFilterOpen] = useState(false);
  const [pinned, setPinned] = useState<string | null>(null);
  const [toAdd, setToAdd] = useState<Spot[]>([]);
  const [isInvited, setInvited] = useState(false);
  const clips = useClips();
  const selection = useSelection();
  const { isAuthenticated } = useAuth();
  const { showWarning } = useToast();

  const shown = filterSpots(spots, filters);
  const groups = groupByCity(shown);
  const isMap = view === 'map';
  // 地図を出している間は、Google の写真を読まない（地図が Google でないため）
  const hideGooglePhoto = isMap && !AppConfig.MAP.IS_GOOGLE;
  const pinnedSpot = shown.find(spot => spot.id === pinned);

  const [count, setCount] = useState(shown.length);
  useEffect(() => {
    const timer = setTimeout(() => setCount(shown.length), 300);
    return () => clearTimeout(timer);
  }, [shown.length, filters.words]);

  // 条件は道の後ろに書く。戻る履歴は増やさない
  useEffect(() => {
    const [path] = window.location.hash.split('?');
    const next = writeFilters(filters, view);
    window.history.replaceState(window.history.state, '', next ? `${path}?${next}` : path);
  }, [filters, view]);

  // 同じ画面への道を開き直したとき（ヘッダのリンクなど）は、道に合わせる
  const path = useRef(window.location.hash.split('?')[0]);
  useEffect(() => {
    const follow = () => {
      if (window.location.hash.split('?')[0] !== path.current) return;
      setFilters(readFilters(query()));
      setView(allowMap ? readView() : 'list');
    };
    window.addEventListener('hashchange', follow);
    return () => window.removeEventListener('hashchange', follow);
  }, [allowMap]);

  useEffect(() => {
    const y = takeListPosition();
    // App が画面の先頭へ送ったあとに戻す
    if (y !== null) requestAnimationFrame(() => window.scrollTo(0, y));
  }, []);

  const chips: { label: string; remove: Partial<SpotFilters> }[] = [
    ...filters.cities.map(city => ({ label: city, remove: { cities: filters.cities.filter(other => other !== city) } })),
    ...filters.categories.map(value => ({ label: categoryLabel(value), remove: { categories: filters.categories.filter(other => other !== value) } })),
    ...(filters.openOnly ? [{ label: '今日が休みを除く', remove: { openOnly: false } }] : []),
  ];

  const check = (spot: Spot) => (selection.isSelecting ? {
    checked: selection.spots.some(other => other.id === spot.id),
    onChange: () => { if (!selection.toggle(spot)) showWarning('一度に選べるのは20件までです。'); },
  } : undefined);

  const row = (spot: Spot) => (
    <SpotRow key={spot.id} spot={spot} check={check(spot)} hideGooglePhoto={hideGooglePhoto}
      action={<ClipButton name={spot.name} clipped={clips.ids.has(spot.id)} onClick={() => clips.toggle(spot.id)} />} />
  );

  const createPlan = () => {
    localStorage.setItem(AppConfig.STORAGE_KEYS.PENDING_SPOTS, JSON.stringify(selection.spots));
    selection.stop();
    window.location.hash = '/create';
  };

  return (
    <div className="mg-stack mg-stack--tight">
      {showSearch && (
        <div className="mg-search">
          <Icon name="search" />
          <input className="mg-input" type="search" aria-label="スポットを探す" placeholder="名前、市、種類で探す"
            value={filters.words} onChange={(event: { target: HTMLInputElement }) => setFilters({ ...filters, words: event.target.value })} />
        </div>
      )}
      {(showSearch || allowMap) && (
        <div className="mg-inline mg-inline--between">
          {showSearch && (
            <button type="button" className="mg-button" aria-haspopup="dialog" onClick={() => setFilterOpen(true)}>
              <Icon name="filter" />絞り込む{chips.length > 0 && ` ${chips.length}`}
            </button>
          )}
          {allowMap && (
            <div className="mg-switch" role="group" aria-label="見せ方">
              <button type="button" aria-pressed={!isMap} onClick={() => setView('list')}>一覧</button>
              <button type="button" aria-pressed={isMap} onClick={() => setView('map')}>地図</button>
            </div>
          )}
        </div>
      )}
      {chips.length > 0 && (
        <div className="mg-inline">
          {chips.map(chip => (
            <button key={chip.label} type="button" className="mg-chip" aria-label={`${chip.label}の条件を外す`}
              onClick={() => setFilters({ ...filters, ...chip.remove })}>{chip.label} ×</button>
          ))}
          <button type="button" className="mg-link" onClick={() => setFilters({ ...filters, cities: [], categories: [], openOnly: false })}>すべて外す</button>
        </div>
      )}
      <p role="status" className="mg-number">{count}件</p>

      {isMap && (
        <>
          <SpotsMap spots={shown} selectedId={pinned} onSelect={setPinned} />
          {pinnedSpot && <div aria-live="polite" className="mg-rows">{row(pinnedSpot)}</div>}
        </>
      )}

      {!shown.length ? (
        <Empty message={filters.words ? `「${filters.words}」に合うスポットは見つかりませんでした。` : '条件に合うスポットは見つかりませんでした。'}>
          <button type="button" className="mg-button" onClick={() => setFilters(NO_FILTERS)}>条件をすべて外す</button>
        </Empty>
      ) : groups.map(group => (
        <section key={group.city ?? ''} className="mg-stack mg-stack--tight">
          {groups.length > 1 && <h2 className="mg-heading">{group.city ?? 'そのほか'}　{group.spots.length}件</h2>}
          <div className="mg-rows mg-rows--wide">{group.spots.map(row)}</div>
        </section>
      ))}

      <OpenDataCredit spots={shown} />
      {shown.some(spot => spot.descriptionSource === 'ai') && (
        <p className="mg-fine">紹介文はAIが作成しました。行く前に公式の情報も見てください。</p>
      )}

      {selection.isSelecting && (
        <SelectionBar spots={selection.spots} onRemove={spot => selection.toggle(spot)} onCreate={createPlan}
          onAddToTrip={() => (isAuthenticated ? setToAdd(selection.spots) : setInvited(true))} />
      )}

      <FilterSheet isOpen={isFilterOpen} spots={spots} filters={filters} onApply={setFilters} onClose={() => setFilterOpen(false)} />
      <ClipInvite spotId={clips.invited} onClose={clips.closeInvite} />
      <LoginSheet isOpen={isInvited} title="しおりに足すには" reason="ログインすると、しおりに予定を足せます。" onClose={() => setInvited(false)} />
      <AddToTripSheet spots={toAdd} onClose={() => setToAdd([])} onAdded={selection.stop} />
    </div>
  );
}
