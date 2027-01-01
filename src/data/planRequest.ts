import type { PlanGenerateRequest } from '../api/plans';
import type { Plan, PlanRequest, Spot } from '../../types';
import { joinAreas } from './prefectures';

/** 「おまかせ」は、近ければ徒歩、遠ければ車のように、区間ごとに決める */
export const TRANSPORTS = ['おまかせ', '車', '電車', 'バス', '徒歩'] as const;
export const BUDGETS = [
  { id: 'budget', label: '節約' },
  { id: 'standard', label: '標準' },
  { id: 'luxury', label: '贅沢' },
];

const utcDate = (iso: string) => {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
};

/** 初日と日数から、最後の日を出す */
export const lastDayOf = (firstDate: string, days: number): string => {
  const date = utcDate(firstDate);
  date.setUTCDate(date.getUTCDate() + days - 1);
  return date.toISOString().slice(0, 10);
};

const shortDate = (iso: string) => {
  const date = utcDate(iso);
  return `${date.getUTCMonth() + 1}/${date.getUTCDate()}（${'日月火水木金土'[date.getUTCDay()]}）`;
};

export const nightsLabel = (days: number) => (days === 1 ? '日帰り' : `${days - 1}泊${days}日`);

/** 「5/3（月）から5/5（水）まで、2泊3日」。初日が無ければ泊数だけ */
export const periodLabel = (firstDate: string | undefined, days: number) => {
  if (!firstDate) return nightsLabel(days);
  if (days === 1) return `${shortDate(firstDate)}の日帰り`;
  return `${shortDate(firstDate)}から${shortDate(lastDayOf(firstDate, days))}まで、${nightsLabel(days)}`;
};

export const guestsOf = (request: PlanRequest) => request.numGuests || 2;
export const transportOf = (request: PlanRequest) =>
  TRANSPORTS.find(mode => mode === request.transportation) ?? TRANSPORTS[0];

/** 要約に出す移動手段 */
export const transportLabel = (request: PlanRequest) =>
  (transportOf(request) === 'おまかせ' ? '移動はおまかせ' : transportOf(request));

/** 下の帯に出す1行。「鹿児島県・宮崎県・2泊3日・2人・車」 */
export const summaryLine = (request: PlanRequest) =>
  [joinAreas(request.areas) || '行き先は未選択', nightsLabel(request.days), `${guestsOf(request)}人`, transportLabel(request)].join('・');

const spotPayload = (spot: Spot) => ({
  id: spot.id,
  name: spot.name,
  description: spot.description,
  area: spot.area,
  category: spot.category,
  durationMinutes: spot.durationMinutes,
  rating: spot.rating,
  image: spot.image,
  price: spot.price,
  tags: spot.tags,
  location: spot.location,
});

/** 画面の入力から、プランを作る依頼を組み立てる */
export const buildPlanRequest = (request: PlanRequest, spots: Spot[]): PlanGenerateRequest => {
  const { days, checkInDate } = request;
  return {
    destination: joinAreas(request.areas),
    town: request.town.trim() || undefined,
    days,
    budget: request.budget,
    themes: request.themes,
    pending_spots: spots.map(spotPayload),
    check_in_date: checkInDate || undefined,
    // サーバーは同じ日の帰りを断るので、日帰りでは送らない
    check_out_date: checkInDate && days > 1 ? lastDayOf(checkInDate, days) : undefined,
    num_guests: guestsOf(request),
    // 送らないと、サーバーが電車に決める。null なら区間の距離で決まる
    transportation: transportOf(request) === 'おまかせ' ? null : transportOf(request),
    include_hotels: days > 1 && (request.includeHotels ?? true),
  };
};

export type PlanFailureKind = 'noReply' | 'limit' | 'spots' | 'noSpots' | 'other';

export interface PlanFailure {
  kind: PlanFailureKind;
  message: string;
}

/** 作れなかった理由を、次にできることごとに分ける */
export const planFailure = (error: unknown, spots: Spot[]): PlanFailure => {
  const { status, detail } = (error ?? {}) as { status?: number; detail?: unknown };
  const text = typeof detail === 'string' ? detail : '';
  // 502 と 504 は、途中の中継が待ちきれなかったとき。サーバーでは作り終えていることがある
  if (status === 0 || status === 502 || status === 504) {
    return { kind: 'noReply', message: 'できたかどうか、返事が届きませんでした。先にマイしおりを確かめてください。' };
  }
  if ((status === 403 || status === 429) && text) {
    return { kind: 'limit', message: `${text.replace(/。$/, '')}。条件は残っています。` };
  }
  // 「データベースに存在しません」は、直す前のサーバーの文
  if (status === 400 && spots.length > 0 && /今は使えないもの|データベースに存在しません/.test(text)) {
    return { kind: 'spots', message: `選んだスポットのうち、今は使えないものがあります。（${spots.map(s => s.name).join('、')}）` };
  }
  if (status === 400 && /まだスポットがありません|スポットは必須です/.test(text)) {
    return { kind: 'noSpots', message: 'この行き先には、まだスポットがありません。' };
  }
  return { kind: 'other', message: 'プランを作れませんでした。条件は残っています。' };
};

/** 選んだのに、できたしおりに入らなかったスポット。サーバーの excluded_spots は、AIが挙げた知らない名前なので使わない */
export const missingSpots = (plan: Pick<Plan, 'spots'>, picked: Spot[]): Spot[] =>
  picked.filter(spot => !plan.spots.some(visit => visit.spotId === spot.id || visit.spot?.name === spot.name));

const EXCLUDED_KEY = 'satotrip_excluded_notice';

/** 入れられなかったスポットを、次に開くしおりへ1回だけ渡す */
export const passExcluded = (planId: string, names: string[]) => {
  try {
    sessionStorage.setItem(EXCLUDED_KEY, JSON.stringify({ planId, names }));
  } catch { /* 保存できないときは知らせを省く */ }
};

export const readExcluded = (planId: string): string[] => {
  try {
    const saved = JSON.parse(sessionStorage.getItem(EXCLUDED_KEY) ?? 'null');
    return saved?.planId === planId && Array.isArray(saved.names) ? saved.names : [];
  } catch {
    return [];
  }
};

export const clearExcluded = (planId: string) => {
  if (readExcluded(planId).length) sessionStorage.removeItem(EXCLUDED_KEY);
};
