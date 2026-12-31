import { describe, expect, it } from 'vitest';
import type { ItineraryDay, ItineraryVisit } from '../api/itinerary';
import {
  activitiesLabel, compareDays, dayLabel, lockedReason, readableTime, slotLabel, slotsFor, startLabel, stayEffect, stayLabel,
  totalLabel, travelLabel,
} from './itineraryView';

const visit = (id: string, over: Partial<ItineraryVisit> = {}): ItineraryVisit => ({
  visit_id: id, number: 1, name: id, category: 'Culture', note: null, arrival: '10:00', start: '10:00',
  estimated_start: '10:00', fixed_start: false, deadline: null, stay_minutes: 60, stay_confirmed: true, end: null, activities: [],
  travel_to_next: null, issues: [], ...over,
});
const day = (number: number, ...visits: ItineraryVisit[]): ItineraryDay => ({ day: number, continued_from: null, visits });
const labels = (d: ItineraryDay, id: string) => slotsFor(d, id).map(slotLabel);

describe('置ける場所', () => {
  it('別の日は、先頭、間、末尾のすべて', () => {
    const slots = slotsFor(day(2, visit('港'), visit('工房')), '喫茶');
    expect(slots.map(slotLabel)).toEqual(['最初（「港」の前）', '「港」と「工房」の間', '最後（「工房」の後）']);
    expect(slots.map(s => s.place)).toEqual([
      { before_visit_id: '港' }, { before_visit_id: '工房' }, { after_visit_id: '工房' },
    ]);
  });
  it('同じ日は、自分と今の場所を除く。1件だけなら置ける場所はない', () => {
    expect(labels(day(1, visit('湖畔'), visit('喫茶'), visit('受付')), '喫茶')).toEqual(['最初（「湖畔」の前）', '最後（「受付」の後）']);
    expect(labels(day(1, visit('喫茶')), '喫茶')).toEqual([]);
  });
  it('空の日は最初の予定になる', () => {
    expect(slotsFor(day(3), '喫茶')).toEqual([{ previous: null, next: null, place: { position: 'first' } }]);
  });
  it('宿の出発より前と、泊まる宿より後には置けない', () => {
    const depart = visit('朝の宿', { category: 'Hotel', note: '出発' });
    const stay = visit('夜の宿', { category: 'Hotel', note: '宿泊' });
    expect(labels(day(2, depart, stay), '喫茶')).toEqual(['「朝の宿」と「夜の宿」の間']);
    expect(labels(day(2, depart), '喫茶')).toEqual(['最後（「朝の宿」の後）']);
    expect([depart, stay, visit('受付', { fixed_start: true }), visit('港')].map(lockedReason)).toEqual(['宿', '宿', '固定', null]);
  });
});

describe('時刻と移動の書き方', () => {
  it('分からない時刻は、仮の時刻を出さない', () => {
    expect(startLabel(visit('港', { start: null }))).toBe('未確認');
    expect(startLabel(visit('港', { start: null, issues: [{ type: 'start_undecided' }] }))).toBe('未定');
    expect(travelLabel({ mode: 'bus', minutes: null, status: 'unknown' })).toBe('バス 時間は未確認');
    expect(travelLabel({ mode: 'walk', minutes: 15, status: 'estimated' })).toBe('徒歩 約15分');
  });
  it('日をまたぐ時刻と、月をまたぐ日付', () => {
    expect(readableTime('25:30')).toBe('翌01:30');
    expect([dayLabel(1, '2027-04-30'), dayLabel(2, '2027-04-30'), dayLabel(2)]).toEqual(['4/30', '5/1', '2日目']);
  });
});

describe('変更の前と後', () => {
  const walk = { mode: 'walk', minutes: 15, status: 'set' } as const;
  const before = [
    day(1, visit('湖畔', { travel_to_next: walk }), visit('喫茶', { travel_to_next: walk }), visit('受付', { arrival: '11:55', start: '12:10', fixed_start: true })),
    day(2, visit('港', { travel_to_next: walk }), visit('工房', { arrival: '10:00' })),
    day(3, visit('宿')),
  ];
  const after = [
    day(1, visit('湖畔', { travel_to_next: { ...walk, minutes: null, status: 'unknown' } }), visit('受付', { arrival: null, start: '12:10', fixed_start: true })),
    day(2, visit('港', { travel_to_next: walk }), visit('喫茶', { travel_to_next: walk }),
      visit('工房', { arrival: '11:20', issues: [{ type: 'late_for_deadline', minutes: 20, at_least: false }] })),
    day(3, visit('宿')),
  ];
  it('変わる日だけに、件数、着く時刻、新しい区間、注意を出す', () => {
    const [first, second, ...rest] = compareDays(before, after, '喫茶');
    expect(rest).toEqual([]);
    expect([first.countBefore, first.countAfter, second.countBefore, second.countAfter]).toEqual([3, 2, 2, 3]);
    expect(first.visits.map(v => [v.visit.name, v.before, v.after, v.shift])).toEqual([['受付', '11:55', '未確認', null]]);
    expect(second.visits.map(v => [v.visit.name, v.before, v.after, v.shift])).toEqual([['工房', '10:00', '11:20', 80]]);
    expect(first.legs.map(l => [l.from.name, l.to.name, l.travel.minutes])).toEqual([['湖畔', '受付', null]]);
    expect(second.legs.map(l => [l.from.name, l.to.name])).toEqual([['港', '喫茶'], ['喫茶', '工房']]);
    expect(second.warnings).toEqual(['「工房」の締切に、20分遅れます。']);
  });
});

describe('滞在と過ごし方', () => {
  const shopping = { name: '買い物', minutes: 30 };
  const meal = { name: '食事', minutes: 60 };
  const craft = { name: '体験', minutes: null };
  it('合計は、分からない分があれば確かな時間に見せない', () => {
    expect([[shopping, meal], [shopping, meal, craft], [craft]].map(totalLabel)).toEqual(['90分', '90分＋時間未確認', '時間は未確認']);
    expect(activitiesLabel([shopping, meal, craft])).toBe('買い物・食事 ほか1件');
  });
  it('分からない滞在に、並べるための分数を出さない', () => {
    expect(stayLabel(visit('a'))).toBe('60分');
    expect(stayLabel(visit('a', { stay_confirmed: false }))).toBe('時間は未定');
    expect(stayLabel(visit('a', { stay_minutes: 60, stay_confirmed: false, activities: [meal, craft] }))).toBe('60分＋時間未確認');
  });
  it('すぐ次の予定は変わらなくても出し、その先は変わるものだけ。前からの遅れも残す', () => {
    const late = { type: 'late_for_deadline' as const, minutes: 10, at_least: false };
    const before = [day(1, visit('朝'), visit('館'), visit('受付', { fixed_start: true }), visit('店'), visit('宿', { arrival: '18:00' })), day(2, visit('市'))];
    const after = [day(1, visit('朝'), visit('館'), visit('受付', { fixed_start: true, issues: [late] }), visit('店'), visit('宿', { arrival: '18:30' })),
      { ...day(2, visit('市', { issues: [{ type: 'overlaps_previous_day' as const, minutes: 15, at_least: true }] })), continued_from: { visit_id: '館', until: '01:00', at_least: false } }];
    const effect = stayEffect(before, after, '館');
    expect(effect.following.map(f => [f.visit.name, f.before, f.after])).toEqual([['受付', '10:00', '10:00'], ['宿', '18:00', '18:30']]);
    expect(effect.warnings).toEqual(['「受付」の締切に、10分遅れます。', '「市」が、前の日の予定と少なくとも15分重なります。']);
    expect(effect.continues).toEqual({ day: 2, until: '01:00', atLeast: false });
  });
});
