import { describe, expect, it } from 'vitest';
import type { ItineraryDay, ItineraryVisit } from '../api/itinerary';
import { shareText } from './shareText';

const visit = (extra: Partial<ItineraryVisit>) =>
  ({ start: '10:30', stay_confirmed: true, stay_minutes: 90, category: 'Culture', issues: [], note: null, ...extra } as ItineraryVisit);

describe('共有する文章', () => {
  const days: ItineraryDay[] = [{ day: 1, continued_from: null, visits: [
    visit({ name: '仙巌園', note: '秘密のメモ' }),
    visit({ name: '天文館むじゃき', start: null, stay_confirmed: false }),
    visit({ name: '泊まる宿', category: 'Hotel', note: '宿泊' }),
  ] }];
  const text = shareText('鹿児島の旅', 2, days, '2027-05-03');

  it('日付、時刻、名前を並べ、空の日もそのまま書く', () => {
    expect(text).toBe('旅のしおり「鹿児島の旅」\n5/3（月）\n10:30 仙巌園（90分）\n時刻は未確認　天文館むじゃき\n5/4（火）\n予定はまだありません');
  });
  it('宿の名前とメモは入れない', () => {
    expect(text).not.toMatch(/宿|メモ/);
  });
});
