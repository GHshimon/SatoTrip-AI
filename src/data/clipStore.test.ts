import { describe, expect, it } from 'vitest';
import { createClipStore } from './clipStore';

function fakeApi() {
  const calls: string[] = [];
  const waiting: { resolve: () => void; reject: (error?: unknown) => void }[] = [];
  const call = (name: string) => (id: string) => {
    calls.push(`${name} ${id}`);
    return new Promise<void>((resolve, reject) => waiting.push({ resolve, reject }));
  };
  return { calls, waiting, add: call('add'), remove: call('remove') };
}
const tick = () => new Promise(resolve => setTimeout(resolve, 0));

describe('createClipStore', () => {
  it('先に形を変え、失敗したら戻す', async () => {
    const api = fakeApi();
    const store = createClipStore(api);
    const result = store.set('a', true);
    expect(store.getIds().has('a')).toBe(true);
    api.waiting[0].reject();
    expect(await result).toBe('failed');
    expect(store.getIds().has('a')).toBe(false);
  });

  it('続けて押されたら、最後の状態に合わせる', async () => {
    const api = fakeApi();
    const store = createClipStore(api);
    const first = store.set('a', true);
    store.set('a', false);
    const last = store.set('a', true);
    expect(api.calls).toEqual(['add a']);
    api.waiting[0].resolve();
    expect(await first).toBe('superseded');
    expect(await last).toBe('saved');
    expect(api.calls).toEqual(['add a']);
  });

  it('送っている間に取り消されたら、終わってから取り消しを送る', async () => {
    const api = fakeApi();
    const store = createClipStore(api);
    store.set('a', true);
    const last = store.set('a', false);
    api.waiting[0].resolve();
    await tick();
    expect(api.calls).toEqual(['add a', 'remove a']);
    api.waiting[1].reject({ status: 404 });
    expect(await last).toBe('saved');
  });

  it('読んでいる間に押したものは、読んだ内容で上書きしない', async () => {
    const api = fakeApi();
    const store = createClipStore(api);
    const mark = store.beginLoad();
    const done = store.set('a', true);
    api.waiting[0].resolve();
    await done;
    store.load(['b'], mark);
    expect([...store.getIds()].sort()).toEqual(['a', 'b']);
  });
});
