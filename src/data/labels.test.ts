import { describe, expect, it } from 'vitest';
import { planName } from './labels';

describe('planName', () => {
  it('契約の名前を日本語にする', () => {
    expect(['free', 'basic', 'premium'].map(planName)).toEqual(['無料', 'ベーシック', 'プレミアム']);
  });

  it('知らない値は出さない', () => {
    expect(planName('gold')).toBeNull();
    expect(planName('toString')).toBeNull();
  });
});
