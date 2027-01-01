import { describe, expect, it } from 'vitest';
import { mapsUrl, safeHttpUrl, telHref } from './spotLinks';

describe('spotLinks', () => {
  it('地図は緯度と経度。placeId があれば付ける', () => {
    expect(mapsUrl({ location: { lat: 31.5, lng: 130.5 }, placeId: 'abc' }))
      .toBe('https://www.google.com/maps/search/?api=1&query=31.5%2C130.5&query_place_id=abc');
    expect(mapsUrl({ location: undefined })).toBeNull();
  });
  it('http と https 以外はリンクにしない', () => {
    expect(safeHttpUrl('https://example.jp/a')).toBe('https://example.jp/a');
    expect(safeHttpUrl('javascript:alert(1)')).toBeNull();
    expect(safeHttpUrl('example.jp')).toBeNull();
  });
  it('電話番号は数字だけにする', () => {
    expect(telHref('０９９-123-4567')).toBe('tel:0991234567');
    expect(telHref('')).toBeNull();
  });
});
