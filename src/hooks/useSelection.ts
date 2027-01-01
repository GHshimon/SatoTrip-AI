/** まとめて選んだもの。一覧とマイスポットで同じ状態を使い、詳細を見て戻っても残す */
import { useSyncExternalStore } from 'react';
import type { Spot } from '../../types';
import { MAX_CHANGES } from '../api/itinerary';
import { toggleSelected } from '../data/selection';

interface Selection {
  isSelecting: boolean;
  spots: Spot[];
}

const KEY = 'sato_spot_selection';
const EMPTY: Selection = { isSelecting: false, spots: [] };

function restore(): Selection {
  try {
    const value = JSON.parse(sessionStorage.getItem(KEY) ?? 'null');
    return value && Array.isArray(value.spots) ? value : EMPTY;
  } catch {
    return EMPTY;
  }
}

let selection = restore();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

function update(next: Selection) {
  selection = next;
  try {
    sessionStorage.setItem(KEY, JSON.stringify(next));
  } catch { /* 保存できなくても、この画面では選べる */ }
  listeners.forEach(listener => listener());
}

export function useSelection() {
  const { isSelecting, spots } = useSyncExternalStore(subscribe, () => selection);
  return {
    isSelecting,
    spots,
    start: () => update({ ...selection, isSelecting: true }),
    stop: () => update(EMPTY),
    /** 上限で足せなかったら false */
    toggle(spot: Spot): boolean {
      const { selected, full } = toggleSelected(selection.spots, spot, MAX_CHANGES);
      update({ ...selection, spots: selected });
      return !full;
    },
  };
}
