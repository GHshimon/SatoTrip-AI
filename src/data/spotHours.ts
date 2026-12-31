import type { Spot } from '@/types';

/** 出典のあるスポットの休み（backend/scripts/spot_catalog.py の opening_hours() と同じ形） */
export interface SpotClosure {
  from: string;
  /** null は、終わりが未定 */
  to: string | null;
  scope: string;
  /** 全体が休みなら true */
  isFull: boolean;
  reason: string | null;
}

/** 出典と確認日のあるスポットか。'open_data' は公開データ、'official' は公式サイトや自治体のページだけ */
export const isCheckedSpot = (spot: Pick<Spot, 'source'>): boolean =>
  spot.source === 'open_data' || spot.source === 'official';

export interface SpotHoursView {
  hours: string;
  closed: string;
  /** まだ終わっていない臨時休館。「全館 2026/12/28〜2027/1/1（年末年始）」の形 */
  closures: string[];
  /** 毎年の休みか全体の臨時休館に、今日が入っている */
  closedToday: boolean;
  checkedOn: string | null;
}

/** 日本時間の今日（YYYY-MM-DD） */
export function todayInJapan(now: Date = new Date()): string {
  return new Date(now.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

const day = (iso: string) => iso.split('-').map(Number).join('/');

/** 毎年の休み（['12-29', '01-01'] の形）に入っているか。年をまたぐ期間もある */
function inAnnual([from, to]: [string, string], today: string): boolean {
  const monthDay = today.slice(5);
  return from <= to ? from <= monthDay && monthDay <= to : monthDay >= from || monthDay <= to;
}

/**
 * 出典のあるスポットの時間と休みを、画面に出す文にする。
 * 曜日の表だけでは年末年始や「第3月曜」の休みが抜けるので、休みの文と臨時休館を必ず一緒に出す。
 */
export function spotHoursView(spot: Pick<Spot, 'source' | 'openingHours'>, today = todayInJapan()): SpotHoursView | null {
  const info = spot.openingHours;
  if (!isCheckedSpot(spot) || !info) return null;
  const closures = (info.closures ?? []).filter(closure => !closure.to || closure.to >= today);
  return {
    hours: info.hoursText || '未確認',
    closed: info.closedText || '未確認',
    closures: closures.map(({ from, to, scope, reason }) => {
      const period = !to ? `${day(from)}〜（終わりは未定）` : from === to ? day(from) : `${day(from)}〜${day(to)}`;
      return `${scope} ${period}${reason ? `（${reason}）` : ''}`;
    }),
    closedToday: (info.annualClosed ?? []).some(range => inAnnual(range, today))
      || closures.some(closure => closure.isFull && closure.from <= today),
    checkedOn: info.checkedOn ? day(info.checkedOn) : null,
  };
}
