import { describe, expect, it } from 'vitest';
import { newPasswordError } from './newPassword';

describe('newPasswordError', () => {
  it('足りていれば何も言わない', () => {
    expect(newPasswordError('Kagoshima1!')).toBeNull();
  });

  it('足りないものを、まとめて知らせる', () => {
    expect(newPasswordError('kagoshima')).toBe('足りないもの: 大文字、数字、記号（!?@# など）');
    expect(newPasswordError('Ab1!')).toBe('足りないもの: 8文字以上');
  });

  it('サーバーが記号と認めない「-」は、記号に数えない', () => {
    expect(newPasswordError('Kagoshima-1')).toBe('足りないもの: 記号（!?@# など）');
  });
});
