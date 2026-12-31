/**
 * まだ保存していない、順番と過ごし方の変更。
 * 2つの画面で同じ下書きを使う。ブラウザの「戻る」や読み込み直しで消えないよう、同じタブの中にだけ残す。
 */
import type { MoveChange, SetStayChange } from './itinerary';

/** basis: 反映したときに保存されていた、その予定の過ごし方（stayKey）。ほかの画面の変更を上書きしないために使う */
export type DraftChange = MoveChange | (SetStayChange & { basis?: string });

const key = (planId: string) => `satotrip_order_draft_${planId}`;

export function readOrderDraft(planId: string): DraftChange[] {
  try {
    const changes = JSON.parse(sessionStorage.getItem(key(planId)) ?? '[]');
    return Array.isArray(changes) ? changes : [];
  } catch {
    return [];
  }
}

export function writeOrderDraft(planId: string, changes: DraftChange[]): void {
  try {
    if (changes.length > 0) sessionStorage.setItem(key(planId), JSON.stringify(changes));
    else sessionStorage.removeItem(key(planId));
  } catch {
    // 保存領域が使えないときは、画面を開いている間だけ残る
  }
}

/** サーバーに送る形にする */
export const toRequest = (changes: DraftChange[]): Array<MoveChange | SetStayChange> =>
  changes.map(change => {
    if (change.type === 'move') return change;
    const { basis, ...sent } = change;
    return sent;
  });
