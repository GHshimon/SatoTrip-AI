/** ログインのあとに戻る先。外の住所へ飛ばさないため、next は必ず safeNext を通す */
export function safeNext(value: string | null | undefined): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return '/';
  // ブラウザはタブや改行を読み飛ばすため、混ざっていると「//」になることがある
  if (/[\u0000-\u001f]/.test(value)) return '/';
  const path = value.split(/[?#]/)[0];
  if (path === '/login' || path.startsWith('/login/')) return '/';
  return value;
}

export function loginPath(next?: string): string {
  const safe = safeNext(next);
  return safe === '/' ? '/login' : `/login?next=${encodeURIComponent(safe)}`;
}
