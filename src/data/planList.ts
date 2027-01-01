/** マイしおりの並びと、日程の文 */
import type { Plan } from '../../types';
import { dayLabel } from './itineraryView';

/** "2027-05-03" どうしの日の差（b − a） */
export const daysBetween = (a: string, b: string): number =>
  Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/** 今日が旅の何日目か。旅の間でなければ null */
export const tripDayOf = (plan: Pick<Plan, 'checkInDate' | 'days'>, today: string): number | null => {
  if (!plan.checkInDate) return null;
  const day = daysBetween(plan.checkInDate, today) + 1;
  return day >= 1 && day <= plan.days ? day : null;
};

/** 「5/3〜5/5」。日付が無ければ「3日間・日付は未定」 */
export const tripPeriod = (plan: Pick<Plan, 'checkInDate' | 'days'>): string => {
  if (!plan.checkInDate) return `${plan.days}日間・日付は未定`;
  const first = dayLabel(1, plan.checkInDate);
  return plan.days === 1 ? first : `${first}〜${dayLabel(plan.days, plan.checkInDate)}`;
};

/** 当日とこれからの旅（初日の近い順）、日付の無いもの（新しい順）、終わった旅（新しい順） */
export const sortPlans = <T extends Pick<Plan, 'checkInDate' | 'days' | 'createdAt'>>(plans: T[], today: string) => {
  const isPast = (plan: T) => !!plan.checkInDate && daysBetween(plan.checkInDate, today) >= plan.days;
  const newest = (a: T, b: T) => String(b.createdAt).localeCompare(String(a.createdAt));
  const coming = plans.filter(p => p.checkInDate && !isPast(p))
    .sort((a, b) => a.checkInDate!.localeCompare(b.checkInDate!));
  const undated = plans.filter(p => !p.checkInDate).sort(newest);
  const past = plans.filter(isPast).sort((a, b) => b.checkInDate!.localeCompare(a.checkInDate!));
  return { upcoming: [...coming, ...undated], past };
};

/** 整理先を、「親 / 子」の名前で平らに並べる */
export const flatFolders = (folders: { id: string; name: string; parentId?: string | null }[]) => {
  const byId = new Map(folders.map(f => [f.id, f]));
  const path = (id: string, seen: Set<string> = new Set()): string => {
    const folder = byId.get(id)!;
    const parent = folder.parentId;
    seen.add(id);
    return parent && byId.has(parent) && !seen.has(parent) ? `${path(parent, seen)} / ${folder.name}` : folder.name;
  };
  return folders.map(f => ({ id: f.id, name: f.name, label: path(f.id) })).sort((a, b) => a.label.localeCompare(b.label, 'ja'));
};
