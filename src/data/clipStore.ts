/**
 * クリップの状態。押すとすぐ形を変え、保存に失敗したら戻す。
 * 続けて押されたときは、1件ずつ順に送り、最後の状態に合わせる。
 */
export type ClipResult = 'saved' | 'failed' | 'superseded';

export interface ClipApi {
  add: (id: string) => Promise<unknown>;
  remove: (id: string) => Promise<unknown>;
}

export function createClipStore(api: ClipApi) {
  let shown: ReadonlySet<string> = new Set();
  const saved = new Set<string>();
  const running = new Map<string, Promise<boolean>>();
  const pressed = new Map<string, number>();
  const listeners = new Set<() => void>();
  let presses = 0;

  const show = (id: string, on: boolean) => {
    const next = new Set(shown);
    if (on) next.add(id);
    else next.delete(id);
    shown = next;
    listeners.forEach(listener => listener());
  };

  const send = async (id: string) => {
    while (shown.has(id) !== saved.has(id)) {
      if (shown.has(id)) {
        await api.add(id);
        saved.add(id);
      } else {
        // 404 は、もう外れている
        await api.remove(id).catch(error => { if (error?.status !== 404) throw error; });
        saved.delete(id);
      }
    }
  };

  return {
    getIds: () => shown,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    /** 一覧を読み始める前に呼ぶ。読んでいる間に押されたものを、読んだ内容で上書きしないため */
    beginLoad: () => presses,
    load(ids: string[], mark: number) {
      const loaded = new Set(ids);
      const next = new Set<string>(ids);
      const keep = (id: string) => running.has(id) || (pressed.get(id) ?? 0) > mark;
      for (const id of [...saved, ...loaded]) {
        if (keep(id)) continue;
        if (loaded.has(id)) saved.add(id);
        else saved.delete(id);
      }
      for (const id of [...shown, ...ids, ...pressed.keys()]) {
        if (!keep(id)) continue;
        if (shown.has(id)) next.add(id);
        else next.delete(id);
      }
      shown = next;
      listeners.forEach(listener => listener());
    },
    set(id: string, on: boolean): Promise<ClipResult> {
      const press = ++presses;
      pressed.set(id, press);
      show(id, on);
      let run = running.get(id);
      if (!run) {
        run = send(id)
          .then(() => true, () => { show(id, saved.has(id)); return false; })
          .finally(() => running.delete(id));
        running.set(id, run);
      }
      return run.then(ok => (pressed.get(id) !== press ? 'superseded' : ok ? 'saved' : 'failed'));
    },
  };
}
