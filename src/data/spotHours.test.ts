import { describe, expect, it } from 'vitest';
import { spotHoursView, todayInJapan } from './spotHours';

const zoo = {
  source: 'open_data',
  openingHours: {
    weekdayDescriptions: ['木曜日: 09:00～17:00'], hoursText: '09:00〜17:00', closedText: '12月29日〜1月1日',
    annualClosed: [['12-29', '01-01']] as [string, string][], closures: [], checkedOn: '2026-12-31',
  },
};
const closure = (from: string, to: string | null, isFull: boolean) => ({
  source: 'open_data',
  openingHours: { closures: [{ from, to, scope: isFull ? '全館' : 'ロッジ', isFull, reason: '工事' }] },
});

describe('spotHoursView', () => {
  it('年末年始の休みを文で出し、期間中は今日が休みと分かる', () => {
    expect(spotHoursView(zoo, '2026-12-31')?.closed).toBe('12月29日〜1月1日');
    expect(spotHoursView(zoo, '2026-12-31')?.closedToday).toBe(true);
    expect(spotHoursView(zoo, '2027-01-01')?.closedToday).toBe(true);
    expect(spotHoursView(zoo, '2027-01-02')?.closedToday).toBe(false);
    expect(spotHoursView(zoo, '2026-12-28')?.closedToday).toBe(false);
  });

  it('臨時休館は終わるまで出し、一部だけの休みでは今日が休みにしない', () => {
    const lodge = closure('2027-01-04', '2027-03-19', false);
    expect(spotHoursView(lodge, '2027-03-19')?.closures[0]).toBe('ロッジ 2027/1/4〜2027/3/19（工事）');
    expect(spotHoursView(lodge, '2027-03-19')?.closedToday).toBe(false);
    expect(spotHoursView(lodge, '2027-03-20')?.closures.length).toBe(0);
    expect(spotHoursView(closure('2027-01-01', null, true), '2028-01-01')?.closedToday).toBe(true);
    expect(spotHoursView(closure('2027-01-04', '2027-01-04', true), '2027-01-03')?.closedToday).toBe(false);
  });

  it('確かめていない休みは未確認と出す', () => {
    expect(spotHoursView(closure('2027-01-01', null, true), '2027-01-01')?.closed).toBe('未確認');
  });

  it('公式サイトで確かめたスポットも同じように出す', () => {
    expect(spotHoursView({ ...zoo, source: 'official' }, '2026-12-31')?.closedToday).toBe(true);
  });

  it('ほかのスポットの営業時間は今までどおり', () => {
    expect(spotHoursView({ ...zoo, source: 'youtube' }, '2026-12-31')).toBe(null);
  });

  it('今日は日本時間で決める', () => {
    expect(todayInJapan(new Date('2026-12-30T15:00:00Z'))).toBe('2026-12-31');
  });
});
