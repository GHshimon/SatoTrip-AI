/**
 * 旅程の表示（時刻の読み方、置ける場所、変更の前後）。
 * 時刻の計算はサーバー（backend/app/services/itinerary_engine.py）だけが行う。ここでは計算し直さない。
 */
import type { Activity, ItineraryDay, ItineraryIssue, ItineraryVisit, MoveChange, TravelToNext } from '../api/itinerary';

export const toMinutes = (time: string): number => {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
};

export const toTime = (total: number): string =>
  `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;

/** "25:30" は「翌01:30」と書く */
export const readableTime = (time: string): string =>
  toMinutes(time) >= 24 * 60 ? `翌${toTime(toMinutes(time) - 24 * 60)}` : time;

const isUndecided = (visit: ItineraryVisit) => visit.issues.some(issue => issue.type === 'start_undecided');

/** 予定の時刻。分からないものを、確かな時刻に見せない */
export const startLabel = (visit: ItineraryVisit): string =>
  visit.start ? readableTime(visit.start) : isUndecided(visit) ? '未定' : '未確認';

const MODES = { walk: '徒歩', train: '電車', car: '車', bus: 'バス' } as const;

export const travelLabel = (travel: TravelToNext): string => {
  const mode = travel.mode ? MODES[travel.mode] : '移動';
  if (travel.minutes === null) return `${mode} 時間は未確認`;
  return `${mode} ${travel.status === 'estimated' ? '約' : ''}${travel.minutes}分`;
};

// ---------------------------------------------------------------- 滞在と過ごし方

/** 過ごし方の時間。分からない分があれば、確かな合計に見せない */
export const totalLabel = (activities: Activity[]): string => {
  const known = activities.reduce((sum, activity) => sum + (activity.minutes ?? 0), 0);
  if (activities.every(activity => activity.minutes !== null)) return `${known}分`;
  return known > 0 ? `${known}分＋時間未確認` : '時間は未確認';
};

export const stayLabel = (visit: ItineraryVisit): string =>
  visit.stay_confirmed ? `${visit.stay_minutes}分`
    : visit.activities.length > 0 ? totalLabel(visit.activities)
    : '時間は未定';

/** 選んだ過ごし方を短く。3つ目からは件数にする */
export const activitiesLabel = (activities: Activity[]): string =>
  activities.slice(0, 2).map(activity => activity.name).join('・')
  + (activities.length > 2 ? ` ほか${activities.length - 2}件` : '');

/** 滞在と過ごし方の内容。ほかの画面で変わったかどうかを、これで見分ける */
export const stayKey = (visit: ItineraryVisit): string =>
  JSON.stringify([visit.stay_minutes, visit.stay_confirmed, visit.activities.map(a => [a.name, a.minutes])]);

export interface StayEffect {
  /** 同じ日の、このあとの予定。すぐ次は必ず入り、その先は着く時刻が変わるものだけ */
  following: VisitDifference[];
  /** このあとの予定と翌日の、遅れや重なり。前からあるものも入る */
  warnings: string[];
  /** 日付をまたいで続くとき、その日と終わり */
  continues: { day: number; until: string; atLeast: boolean } | null;
}

/** 滞在を変えると、このあとがどうなるか */
export const stayEffect = (before: ItineraryDay[], after: ItineraryDay[], visitId: string): StayEffect => {
  const { day } = findVisit(after, visitId)!;
  const visits = after.find(d => d.day === day)!.visits;
  const rest = visits.slice(visits.findIndex(v => v.visit_id === visitId) + 1);
  const nextDay = after.find(d => d.day === day + 1);
  const continued = nextDay?.continued_from;
  return {
    following: rest
      .map(visit => differenceOf(findVisit(before, visit.visit_id)?.visit ?? visit, visit))
      .filter((difference, index) => index === 0 || difference.before !== difference.after),
    warnings: [...rest, ...(nextDay?.visits ?? [])].flatMap(visit =>
      visit.issues.map(issue => describeIssue(visit.name, issue)).filter((text): text is string => text !== null)),
    continues: continued?.visit_id === visitId
      ? { day: day + 1, until: continued.until, atLeast: continued.at_least } : null,
  };
};

export const describeIssue = (name: string, issue: ItineraryIssue): string | null => {
  const about = `${issue.at_least ? '少なくとも' : ''}${issue.minutes}分`;
  switch (issue.type) {
    case 'late_for_fixed_start': return `「${name}」の決まった開始に、${about}遅れます。`;
    case 'late_for_deadline': return `「${name}」の締切に、${about}遅れます。`;
    case 'overlaps_previous_day': return `「${name}」が、前の日の予定と${about}重なります。`;
    default: return null;
  }
};

/** "2027-05-03" から始まる旅の2日目は「5/4」。日付が無い旅は「2日目」 */
export const dayLabel = (day: number, firstDate?: string): string => {
  const [year, month, date] = (firstDate ?? '').split('-').map(Number);
  if (!year || !month || !date) return `${day}日目`;
  const target = new Date(Date.UTC(year, month - 1, date + day - 1));
  return `${target.getUTCMonth() + 1}/${target.getUTCDate()}`;
};

export const findVisit = (days: ItineraryDay[], visitId: string): { visit: ItineraryVisit; day: number } | null => {
  for (const { day, visits } of days) {
    const visit = visits.find(v => v.visit_id === visitId);
    if (visit) return { visit, day };
  }
  return null;
};

// ---------------------------------------------------------------- 置ける場所

const isHotelDeparture = (visit: ItineraryVisit) => visit.category === 'Hotel' && visit.note === '出発';
const isHotelStay = (visit: ItineraryVisit) => visit.category === 'Hotel' && visit.note === '宿泊';

/** 泊まる宿と、翌朝の「出発」。滞在時間を持たない */
export const isOvernight = (visit: ItineraryVisit) => isHotelDeparture(visit) || isHotelStay(visit);

/** 宿の行に出す文。宿でなければ null */
export const overnightLabel = (visit: ItineraryVisit): string | null =>
  (isHotelDeparture(visit) ? '宿を出発' : isHotelStay(visit) ? 'この日の宿' : null);

/** この画面で動かせない理由。動かせるなら null */
export const lockedReason = (visit: ItineraryVisit): '固定' | '宿' | null => {
  if (visit.fixed_start) return '固定';
  // 泊まる宿と翌朝の出発は組になっている。片方だけ動かすと、泊まる場所と出発する場所がずれる
  return isOvernight(visit) ? '宿' : null;
};

export interface Slot {
  /** 直前と直後の予定。null なら、その日の端 */
  previous: ItineraryVisit | null;
  next: ItineraryVisit | null;
  place: Pick<MoveChange, 'before_visit_id' | 'after_visit_id' | 'position'>;
}

/** その日に置ける場所を、上から順に返す。動かす予定そのものと、今と同じ場所は入れない */
export const slotsFor = ({ visits }: ItineraryDay, movingId: string): Slot[] => {
  const others = visits.filter(v => v.visit_id !== movingId);
  const current = visits.findIndex(v => v.visit_id === movingId);
  const from = others.length > 0 && isHotelDeparture(others[0]) ? 1 : 0;
  const last = others[others.length - 1];
  const to = last && isHotelStay(last) ? others.length - 1 : others.length;

  const slots: Slot[] = [];
  for (let index = from; index <= to; index++) {
    if (index === current) continue;
    const previous = others[index - 1] ?? null;
    const next = others[index] ?? null;
    slots.push({
      previous,
      next,
      place: next ? { before_visit_id: next.visit_id }
        : previous ? { after_visit_id: previous.visit_id }
        : { position: 'first' },
    });
  }
  return slots;
};

export const slotLabel = ({ previous, next }: Slot): string => {
  if (previous && next) return `「${previous.name}」と「${next.name}」の間`;
  if (next) return `最初（「${next.name}」の前）`;
  if (previous) return `最後（「${previous.name}」の後）`;
  return 'この日の最初の予定にする';
};

// ---------------------------------------------------------------- 変更の前と後

export interface VisitDifference {
  visit: ItineraryVisit;
  before: string;
  after: string;
  /** 着く時刻のずれ。どちらかが分からなければ null */
  shift: number | null;
}

export interface DayDifference {
  day: number;
  countBefore: number;
  countAfter: number;
  /** 着く時刻が変わる予定（動かす予定は除く） */
  visits: VisitDifference[];
  /** 新しく隣り合う区間 */
  legs: { from: ItineraryVisit; to: ItineraryVisit; travel: TravelToNext }[];
  /** 新しく出る遅れや重なり */
  warnings: string[];
}

const arrivalLabel = (visit: ItineraryVisit): string =>
  visit.arrival ? readableTime(visit.arrival) : isUndecided(visit) ? '未定' : '未確認';

const differenceOf = (was: ItineraryVisit, visit: ItineraryVisit): VisitDifference => ({
  visit,
  before: arrivalLabel(was),
  after: arrivalLabel(visit),
  shift: was.arrival && visit.arrival ? toMinutes(visit.arrival) - toMinutes(was.arrival) : null,
});

const issueKey = (issue: ItineraryIssue) => `${issue.type}:${issue.minutes}:${issue.at_least}`;

/** 件数、着く時刻、区間、注意のどれかが変わる日だけを返す */
export const compareDays = (before: ItineraryDay[], after: ItineraryDay[], movedId: string): DayDifference[] => {
  const pairs = new Set(before.flatMap(({ visits }) =>
    visits.slice(1).map((visit, i) => `${visits[i].visit_id} ${visit.visit_id}`)));

  return after.map(({ day, visits }) => {
    const old = before.find(d => d.day === day)?.visits ?? [];
    return {
      day,
      countBefore: old.length,
      countAfter: visits.length,
      visits: visits.flatMap(visit => {
        const was = old.find(v => v.visit_id === visit.visit_id);
        if (!was || visit.visit_id === movedId || arrivalLabel(was) === arrivalLabel(visit)) return [];
        return [differenceOf(was, visit)];
      }),
      legs: visits.slice(1).flatMap((visit, i) => {
        const from = visits[i];
        if (!from.travel_to_next || pairs.has(`${from.visit_id} ${visit.visit_id}`)) return [];
        return [{ from, to: visit, travel: from.travel_to_next }];
      }),
      warnings: visits.flatMap(visit => {
        const known = new Set(findVisit(before, visit.visit_id)?.visit.issues.map(issueKey));
        return visit.issues
          .filter(issue => !known.has(issueKey(issue)))
          .map(issue => describeIssue(visit.name, issue))
          .filter((text): text is string => text !== null);
      }),
    };
  }).filter(d => d.countBefore !== d.countAfter || d.visits.length || d.legs.length || d.warnings.length);
};
