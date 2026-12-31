/**
 * まだ保存していない順番の変更。
 * ブラウザの「戻る」や読み込み直しで消えないよう、同じタブの中にだけ残す。
 */
import type { MoveChange } from './itinerary';

const key = (planId: string) => `satotrip_order_draft_${planId}`;

export function readOrderDraft(planId: string): MoveChange[] {
  try {
    const changes = JSON.parse(sessionStorage.getItem(key(planId)) ?? '[]');
    return Array.isArray(changes) ? changes : [];
  } catch {
    return [];
  }
}

export function writeOrderDraft(planId: string, changes: MoveChange[]): void {
  try {
    if (changes.length > 0) sessionStorage.setItem(key(planId), JSON.stringify(changes));
    else sessionStorage.removeItem(key(planId));
  } catch {
    // 保存領域が使えないときは、画面を開いている間だけ残る
  }
}
