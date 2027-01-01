/**
 * サーバーの失敗から、画面に出す文を取り出す。
 * 入力の検査（422）は detail が配列で返るため、文字でないときは fallback を使う
 */
export function errorText(error: unknown, fallback: string): string {
  const detail = (error as { detail?: unknown } | null)?.detail;
  return typeof detail === 'string' && detail ? detail : fallback;
}
