/**
 * 当日の画面で、何を見せるかを決める。時刻はサーバーの値をそのまま使い、足し算はしない。
 * 分からない時刻を、今の時刻で埋めない。
 */
import type { ItineraryDay, ItineraryVisit } from '../api/itinerary';
import { toMinutes } from './itineraryView';
import { daysBetween } from './planList';

const DAY = 24 * 60;

/** 日本の日付と、0時からの分 */
export const japanNow = (now: Date = new Date()) => {
  const shifted = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  return { date: shifted.toISOString().slice(0, 10), minutes: shifted.getUTCHours() * 60 + shifted.getUTCMinutes() };
};

export interface DuringTrip {
  state: 'during';
  day: number;
  /** 滞在の最中と言える予定（終わりの時刻が分かるもの） */
  current: ItineraryVisit | null;
  /** 大きく見せる1件 */
  next: ItineraryVisit | null;
  /** next より前にある、時刻の分からない予定 */
  unknown: ItineraryVisit[];
  /** 時刻を過ぎたが、終わりが分からない直前の予定 */
  passed: ItineraryVisit | null;
  rest: ItineraryVisit[];
  /** 今日の分が全部終わったとき、明日の最初の予定 */
  tomorrow: ItineraryVisit | null;
}

export type TodayView =
  | { state: 'undated' }
  | { state: 'before'; daysLeft: number; first: ItineraryVisit | null }
  | DuringTrip
  | { state: 'after' };

const visitsOf = (days: ItineraryDay[], day: number) => days.find(d => d.day === day)?.visits ?? [];

export const todayView = (
  days: ItineraryDay[], dayCount: number, firstDate: string | undefined, now: Date = new Date(),
): TodayView => {
  if (!firstDate) return { state: 'undated' };
  const { date, minutes } = japanNow(now);
  let day = daysBetween(firstDate, date) + 1;
  if (day < 1) return { state: 'before', daysLeft: 1 - day, first: visitsOf(days, 1)[0] ?? null };

  // 前の日の予定で、0時を過ぎてもまだ終わっていないもの（開始が「25:30」のものも含む）
  const carried = visitsOf(days, day - 1).filter(v =>
    (v.start !== null && toMinutes(v.start) - DAY > minutes)
    || (v.end !== null && toMinutes(v.end) - DAY > minutes));
  let clock = minutes;
  if (carried.length && day - 1 <= dayCount) {
    day -= 1;
    clock = minutes + DAY;
  }
  if (day > dayCount) return { state: 'after' };

  const visits = visitsOf(days, day);
  const startOf = (v: ItineraryVisit) => (v.start === null ? null : toMinutes(v.start));
  const current = [...visits].reverse().find(v => {
    const start = startOf(v);
    return start !== null && v.end !== null && start <= clock && clock < toMinutes(v.end);
  }) ?? null;

  const nextIndex = visits.findIndex(v => (startOf(v) ?? -1) > clock);
  // 最後に「始まった」と言える予定より後の、時刻の分からない予定は、まだ終わったと言えない
  const lastStarted = visits.reduce((last, v, i) => {
    const start = startOf(v);
    return start !== null && start <= clock ? i : last;
  }, -1);
  const unknown = visits.slice(lastStarted + 1, nextIndex < 0 ? visits.length : nextIndex).filter(v => v.start === null);
  const next = nextIndex >= 0 ? visits[nextIndex] : unknown[0] ?? null;
  const last = lastStarted >= 0 ? visits[lastStarted] : null;
  const passed = !current && last && last.end === null ? last : null;
  // 次の予定の時刻が分からないときは、その後ろの予定は「このあと」に並べる
  const before = nextIndex >= 0 ? unknown : [];
  const restFrom = next ? visits.indexOf(next) + 1 : visits.length;
  const done = !current && !next && !passed;

  return {
    state: 'during',
    day,
    current,
    next,
    unknown: before,
    passed,
    rest: visits.slice(restFrom).filter(v => !before.includes(v)),
    tomorrow: done && day < dayCount ? visitsOf(days, day + 1)[0] ?? null : null,
  };
};
