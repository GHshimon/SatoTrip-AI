import { AppConfig } from '../../config';

/**
 * サーバーが返す画像のアドレスを、<img> で開けるアドレスにする。
 *
 * スポットの写真は「/api/spots/photo?ref=…」の形で届く。そのまま使うと画面側のサイトを
 * 見に行ってしまうため、サーバーのアドレスを付ける。保存するデータには使わず、表示のときだけ使う。
 */
export function resolveImageUrl(url?: string | null): string {
  if (!url) return '';
  return url.startsWith('/api/') ? `${AppConfig.API_BASE_URL.replace(/\/+$/, '')}${url}` : url;
}
