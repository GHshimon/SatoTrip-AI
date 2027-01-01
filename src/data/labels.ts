/** 契約の名前。知らない値は出さない */
export function planName(plan: string): string | null {
  const names: Record<string, string> = { free: '無料', basic: 'ベーシック', premium: 'プレミアム' };
  return Object.hasOwn(names, plan) ? names[plan] : null;
}
