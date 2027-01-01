import { SPOT_CATEGORY_LABELS, type SpotCategory } from '../../types';

/** 契約の名前。知らない値は出さない */
export function planName(plan: string): string | null {
  const names: Record<string, string> = { free: '無料', basic: 'ベーシック', premium: 'プレミアム' };
  return Object.hasOwn(names, plan) ? names[plan] : null;
}

/** 種類の日本語名。英語の値は画面に出さない */
export function categoryLabel(category: string | null | undefined): string {
  if (category === 'Hotel') return '宿';
  return category && Object.hasOwn(SPOT_CATEGORY_LABELS, category)
    ? SPOT_CATEGORY_LABELS[category as SpotCategory]
    : 'スポット';
}
