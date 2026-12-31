import { describe, expect, it } from 'vitest';
import { hasPosition } from './position';

describe('hasPosition', () => {
  it('緯度0、経度0と空は位置なし', () => {
    expect(hasPosition({ lat: 31.58, lng: 130.54 })).toBe(true);
    expect(hasPosition({ lat: 0, lng: 0 })).toBe(false);
    expect(hasPosition(undefined)).toBe(false);
    expect(hasPosition(null)).toBe(false);
  });
});
