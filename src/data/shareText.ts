/**
 * しおりを人に渡すための文章。
 * 渡す相手に見せてよいか分からないので、住所、メモ、宿の名前は入れない。
 */
import type { ItineraryDay } from '../api/itinerary';
import { dayLabel, startLabel } from './itineraryView';

const heading = (day: number, firstDate?: string) => {
  if (!firstDate) return `${day}日目`;
  const [y, m, d] = firstDate.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + day - 1));
  return `${dayLabel(day, firstDate)}（${'日月火水木金土'[date.getUTCDay()]}）`;
};

export const shareText = (title: string, dayCount: number, days: ItineraryDay[], firstDate?: string): string => {
  const lines = [`旅のしおり「${title}」`];
  for (let day = 1; day <= dayCount; day++) {
    const visits = (days.find(d => d.day === day)?.visits ?? []).filter(v => v.category !== 'Hotel');
    lines.push(heading(day, firstDate));
    if (!visits.length) lines.push('予定はまだありません');
    for (const visit of visits) {
      const time = visit.start ? startLabel(visit) : `時刻は${startLabel(visit)}`;
      const stay = visit.stay_confirmed ? `（${visit.stay_minutes}分）` : '';
      lines.push(`${time}${visit.start ? ' ' : '　'}${visit.name}${stay}`);
    }
  }
  return lines.join('\n');
};
