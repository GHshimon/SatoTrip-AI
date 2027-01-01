import { describe, expect, it } from 'vitest';
import type { ItineraryDay, ItineraryVisit } from '../api/itinerary';
import { japanNow, todayView, type DuringTrip } from './today';

const visit = (id: string, start: string | null, end: string | null = null): ItineraryVisit =>
  ({ visit_id: id, name: id, start, end, category: 'Culture', issues: [] } as unknown as ItineraryVisit);
const days = (...list: ItineraryVisit[][]): ItineraryDay[] =>
  list.map((visits, i) => ({ day: i + 1, visits, continued_from: null }));
/** 日本時間で書いた時刻 */
const at = (text: string) => new Date(`${text}:00+09:00`);
const TRIP = days(
  [visit('a', '09:00', '10:00'), visit('b', '13:30', '14:30')],
  [visit('c', '10:00', '11:00')],
);
const view = (now: string, list = TRIP, first: string | undefined = '2027-05-03') =>
  todayView(list, list.length, first, at(now));
const during = (now: string, list = TRIP) => view(now, list) as DuringTrip;
const ids = (list: ItineraryVisit[]) => list.map(v => v.visit_id);

describe('当日の画面', () => {
  it('初日が無い、旅の前、後', () => {
    expect(view('2027-05-03T10:00', TRIP, '').state).toBe('undated');
    expect(view('2027-04-30T23:59')).toMatchObject({ state: 'before', daysLeft: 3 });
    expect(view('2027-05-05T00:00').state).toBe('after');
  });
  it('日本時間の0時で日が変わる', () => {
    expect(view('2027-05-02T23:59').state).toBe('before');
    expect(view('2027-05-03T00:00').state).toBe('during');
    expect(japanNow(new Date('2027-05-02T15:30:00Z'))).toEqual({ date: '2027-05-03', minutes: 30 });
  });
  it('旅の間は、今の予定と次の予定', () => {
    const now = during('2027-05-03T09:30');
    expect([now.day, now.current?.visit_id, now.next?.visit_id]).toEqual([1, 'a', 'b']);
    expect(during('2027-05-03T11:00').current).toBeNull();
  });
  it('終わりが分からなければ「今は」と言わず、過ぎた予定として見せる', () => {
    const now = during('2027-05-03T09:30', days([visit('a', '09:00'), visit('b', '13:30')]));
    expect([now.current, now.passed?.visit_id, now.next?.visit_id]).toEqual([null, 'a', 'b']);
  });
  it('時刻の分からない予定を飛ばさない', () => {
    const list = days([visit('a', '09:00', '10:00'), visit('u', null), visit('b', '13:30', '14:00'), visit('v', null)]);
    const morning = during('2027-05-03T10:30', list);
    expect([morning.next?.visit_id, ids(morning.unknown), ids(morning.rest)]).toEqual(['b', ['u'], ['v']]);
    const afternoon = during('2027-05-03T15:00', list);
    expect([afternoon.next?.visit_id, ids(afternoon.unknown)]).toEqual(['v', []]);
    const none = during('2027-05-03T15:00', days([visit('u', null), visit('v', null)]));
    expect([none.next?.visit_id, ids(none.unknown), ids(none.rest)]).toEqual(['u', [], ['v']]);
  });
  it('全部終わったら、明日の最初の予定', () => {
    const now = during('2027-05-03T20:00');
    expect([now.current, now.next, now.tomorrow?.visit_id]).toEqual([null, null, 'c']);
    expect(during('2027-05-04T20:00').tomorrow).toBeNull();
  });
  it('24時を超える予定は、0時を過ぎても前の日のものを先に見せる', () => {
    const list = days([visit('late', '23:00', '25:00'), visit('later', '25:30', '26:00')], [visit('c', '10:00', '11:00')]);
    const now = during('2027-05-04T00:30', list);
    expect([now.day, now.current?.visit_id, now.next?.visit_id]).toEqual([1, 'late', 'later']);
    expect(during('2027-05-04T03:00', list).day).toBe(2);
    expect(during('2027-05-04T00:30', days([visit('late', '23:00', '25:00')])).day).toBe(1);
  });
});
