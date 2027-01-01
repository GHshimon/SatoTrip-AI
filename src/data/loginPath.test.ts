import { describe, expect, it } from 'vitest';
import { loginPath, safeNext } from './loginPath';

describe('safeNext', () => {
  it('アプリの中の道はそのまま返す', () => {
    expect(safeNext('/plans')).toBe('/plans');
    expect(safeNext('/plan/abc/order')).toBe('/plan/abc/order');
    expect(safeNext('/create?hobby=cafe')).toBe('/create?hobby=cafe');
  });

  it('外の住所や空の値は表紙にする', () => {
    for (const value of ['https://example.com', '//example.com', '/\\example.com', '/\t/example.com', 'javascript:alert(1)', 'plans', '', null, undefined]) {
      expect(safeNext(value)).toBe('/');
    }
  });

  it('ログイン画面へは戻さない', () => {
    expect(safeNext('/login')).toBe('/');
    expect(safeNext('/login?next=%2Fplans')).toBe('/');
  });
});

describe('loginPath', () => {
  it('戻る先を next に付ける', () => {
    expect(loginPath('/plans')).toBe('/login?next=%2Fplans');
    expect(new URLSearchParams(loginPath('/create?hobby=cafe&x=1').split('?')[1]).get('next')).toBe('/create?hobby=cafe&x=1');
  });

  it('戻る先が無いときは付けない', () => {
    expect(loginPath()).toBe('/login');
    expect(loginPath('/')).toBe('/login');
    expect(loginPath('//example.com')).toBe('/login');
  });
});
