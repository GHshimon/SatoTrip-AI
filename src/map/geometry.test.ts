import { describe, expect, it } from 'vitest';
import { clusterPoints, viewFor } from './geometry';

const station = { lat: 31.5838, lng: 130.5415 };
const market = { lat: 31.5903, lng: 130.556 };
const ibusuki = { lat: 31.229, lng: 130.651 };
const frame = { width: 360, height: 400 };

/** 倍率 zoom の画面の上で、中心から何ピクセル離れているか */
const offset = (point: { lat: number; lng: number }, view: ReturnType<typeof viewFor>) => {
  const y = (lat: number) => (0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI)) * 256 * 2 ** view.zoom;
  return { x: ((point.lng - view.center.lng) / 360) * 256 * 2 ** view.zoom, y: y(point.lat) - y(view.center.lat) };
};

describe('viewFor', () => {
  it('全部の点が余白の内側に入り、もう1段は大きくできない', () => {
    const points = [station, market, ibusuki];
    const view = viewFor(points, frame, 28, 14);
    const fits = (zoom: number) => points.every(point => {
      const { x, y } = offset(point, { ...view, zoom });
      return Math.abs(x) <= frame.width / 2 - 28 + 0.01 && Math.abs(y) <= frame.height / 2 - 28 + 0.01;
    });
    expect(fits(view.zoom)).toBe(true);
    expect(fits(view.zoom + 1)).toBe(false);
  });

  it('1か所だけのときは、その場所を上限の倍率で出す', () => {
    const view = viewFor([station], frame, 28, 14);
    expect(view.zoom).toBe(14);
    expect(Math.abs(view.center.lat - station.lat) < 1e-9).toBe(true);
    expect(Math.abs(view.center.lng - station.lng) < 1e-9).toBe(true);
  });

  it('枠の大きさがまだ0でも、使える倍率を返す', () => {
    expect(viewFor([station, ibusuki], { width: 0, height: 0 }, 28, 14).zoom).toBe(1);
  });
});

describe('clusterPoints', () => {
  it('引いた地図では近い点をまとめ、寄ると分かれる', () => {
    expect(clusterPoints([station, market, ibusuki], 9, 50).map(g => g.items.length)).toEqual([2, 1]);
    expect(clusterPoints([station, market, ibusuki], 15, 50).map(g => g.items.length)).toEqual([1, 1, 1]);
  });

  it('1件も落とさない', () => {
    const points = Array.from({ length: 57 }, (_, i) => ({ lat: 31 + i / 50, lng: 130 + (i % 7) / 20 }));
    expect(clusterPoints(points, 8, 50).flatMap(g => g.items)).toHaveLength(57);
  });
});
