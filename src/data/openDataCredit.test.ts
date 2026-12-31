import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { openDataCredit } from './openDataCredit';

const catalog = JSON.parse(readFileSync('backend/spot_catalog/kagoshima_first50.json', 'utf-8'));

describe('openDataCredit', () => {
  it('公開データのスポットには、その市の出典がつく', () => {
    for (const city of new Set<string>(catalog.spots.map((s: { city: string }) => s.city))) {
      expect(openDataCredit({ source: 'open_data', area: `鹿児島県${city}` })?.title).toContain(city);
    }
  });

  it('ほかのスポットには何も出さない', () => {
    expect(openDataCredit({ source: 'youtube', area: '鹿児島県鹿児島市' })).toBeNull();
    expect(openDataCredit({ source: null, area: '' })).toBeNull();
    expect(openDataCredit({ source: 'official', area: '鹿児島県鹿児島市' })).toBeNull();
  });
});
