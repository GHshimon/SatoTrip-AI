/** 登録のときのパスワードの決まり。サーバー（backend/app/utils/security.py の validate_password）と同じ */
const RULES: [RegExp, string][] = [
  [/.{8}/, '8文字以上'],
  [/[A-Z]/, '大文字'],
  [/[a-z]/, '小文字'],
  [/\d/, '数字'],
  [/[!@#$%^&*(),.?":{}|<>]/, '記号（!?@# など）'],
];

export const NEW_PASSWORD_HINT = '8文字以上で、英字の大文字と小文字、数字、記号（!?@# など）を入れてください。';

/** 足りないものを、まとめて1回で知らせる。足りていれば null */
export function newPasswordError(password: string): string | null {
  const missing = RULES.filter(([rule]) => !rule.test(password)).map(([, name]) => name);
  return missing.length > 0 ? `足りないもの: ${missing.join('、')}` : null;
}
