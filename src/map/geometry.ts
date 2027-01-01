/** 地図の計算。画面にも地図の会社にも頼らないので、そのまま試せる */

export interface Point { lat: number; lng: number }
export interface MapView { center: Point; zoom: number }

const TILE = 256;

/** 倍率0の世界地図（256×256）の上の位置 */
const toWorld = ({ lat, lng }: Point) => {
  const sin = Math.sin((lat * Math.PI) / 180);
  return {
    x: ((lng + 180) / 360) * TILE,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * TILE,
  };
};

const fromWorld = (x: number, y: number): Point => ({
  lat: (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / TILE))) * 180) / Math.PI,
  lng: (x / TILE) * 360 - 180,
});

/** 全部の点が余白つきで収まる、いちばん大きい倍率と中心 */
export function viewFor(points: Point[], size: { width: number; height: number }, padding: number, maxZoom: number): MapView {
  const world = points.map(toWorld);
  const xs = world.map(p => p.x);
  const ys = world.map(p => p.y);
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const fit = (room: number, span: number) => Math.log2(Math.max(room - padding * 2, 1) / span);
  const zoom = Math.floor(Math.min(fit(size.width, right - left), fit(size.height, bottom - top), maxZoom));
  return { center: fromWorld((left + right) / 2, (top + bottom) / 2), zoom: Math.max(zoom, 1) };
}

/** 画面の上で近い点をまとめる。まとまりの位置は、最初の点から radius の内側に入った点の平均 */
export function clusterPoints<T extends Point>(points: T[], zoom: number, radius: number): { items: T[]; center: Point }[] {
  const scale = 2 ** zoom;
  const groups: { items: T[]; x: number; y: number }[] = [];
  for (const point of points) {
    const world = toWorld(point);
    const x = world.x * scale;
    const y = world.y * scale;
    const near = groups.find(group => Math.hypot(group.x - x, group.y - y) < radius);
    if (near) near.items.push(point);
    else groups.push({ items: [point], x, y });
  }
  return groups.map(({ items }) => ({
    items,
    center: {
      lat: items.reduce((sum, p) => sum + p.lat, 0) / items.length,
      lng: items.reduce((sum, p) => sum + p.lng, 0) / items.length,
    },
  }));
}
