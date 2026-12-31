import { useEffect, useRef, useState } from 'react';
import {
  commitChanges, getItinerary, MAX_CHANGES, newRequestId, previewChanges, restoreRevision, toItineraryError,
  type Itinerary, type ItineraryDay, type ItineraryError,
} from '../api/itinerary';
import { readOrderDraft, toRequest, writeOrderDraft, type DraftChange } from '../api/itineraryDraft';
import * as planApi from '../api/plans';
import { findVisit, stayKey } from '../data/itineraryView';
import type { Plan } from '../../types';

type Status = 'saved' | 'saving' | 'unconfirmed';

/**
 * 旅程の下書き。順番の画面と過ごし方の画面が、同じものを使う。
 *
 * 「旅程に反映」した変更はここに溜まり、「しおりを保存」でまとめて1回送る。時刻はすべてサーバーの計算を使う。
 */
export function useItineraryDraft(planId: string) {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [itinerary, setItinerary] = useState<Itinerary | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  // 旅程に反映して、まだ保存していない変更と、それを当てた旅程
  const [changes, setChanges] = useState<DraftChange[]>([]);
  const [days, setDays] = useState<ItineraryDay[]>([]);
  // 読み込むたびに増える。前の旅程で作った変更案を捨てる目印
  const [version, setVersion] = useState(0);
  const [status, setStatus] = useState<Status>('saved');
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [undoable, setUndoable] = useState<{ revision: number; from: number } | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState<ItineraryError | null>(null);
  // 同じ内容のやり直しには同じ番号を使い、二重に反映されないようにする
  const requestIds = useRef<Record<string, string>>({});
  const requestIdFor = (key: string) => (requestIds.current[key] ??= newRequestId());

  /** 最新の旅程を読む。保存していない変更が残っていれば、最新の旅程に当て直す */
  const load = async (isCurrent = () => true) => {
    // 場所はプラン、時刻は旅程から読む。間に保存が挟まったら、もう一度読む
    let [latestPlan, latest] = await Promise.all([planApi.getPlan(planId), getItinerary(planId)]);
    if (latestPlan.revision !== latest.revision) {
      [latestPlan, latest] = await Promise.all([planApi.getPlan(planId), getItinerary(planId)]);
    }
    let pending = readOrderDraft(planId);
    let latestDays = latest.days;
    const messages: string[] = [];
    const apply = async () => {
      const result = await previewChanges(planId, latest.revision, toRequest(pending), true);
      if (result.visits.length > 0) latestDays = result.days;
      else pending = [];
    };
    if (pending.length > 0) {
      try {
        await apply();
        // 過ごし方が、反映したあとにほかの画面で変わっていたら、先に保存されたほうを残す
        const overtaken = pending.flatMap(change => {
          if (change.type !== 'set_stay' || !change.basis) return [];
          const visit = findVisit(latest.days, change.visit_id)?.visit;
          return visit && stayKey(visit) !== change.basis ? [visit] : [];
        });
        if (overtaken.length > 0) {
          pending = pending.filter(c => c.type !== 'set_stay' || !overtaken.some(v => v.visit_id === c.visit_id));
          latestDays = latest.days;
          if (pending.length > 0) await apply();
          const names = [...new Set(overtaken.map(visit => `「${visit.name}」`))].join('');
          messages.push(`${names}の過ごし方は、ほかの画面で変わっていたため、そちらを残しました。`);
        }
        if (pending.length > 0) {
          messages.push('保存していなかった変更を、最新の旅程に当て直しました。確かめてから保存してください。');
        }
      } catch (e: any) {
        if (e?.status !== 400 && e?.status !== 422) throw e;
        pending = [];
        latestDays = latest.days;
        messages.push('保存していなかった変更は、今の旅程に合わなくなったため外しました。');
      }
    }
    if (!isCurrent()) return latest;
    writeOrderDraft(planId, pending);
    setPlan(latestPlan);
    setItinerary(latest);
    setChanges(pending);
    setDays(latestDays);
    setVersion(value => value + 1);
    setStatus('saved');
    setError(null);
    setNotice(messages.join(''));
    return latest;
  };

  const start = (isCurrent?: () => boolean) => {
    setLoadError(null);
    load(isCurrent).catch(e => { if (!isCurrent || isCurrent()) setLoadError(toItineraryError(e).message); });
  };

  useEffect(() => {
    let current = true;
    start(() => current);
    return () => { current = false; };
  }, [planId]);

  // タブを閉じると、保存していない変更は消える
  const hasUnsaved = changes.length > 0;
  useEffect(() => {
    if (!hasUnsaved) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [hasUnsaved]);

  /** 読み込みと保存の失敗を、同じ場所に出す */
  const run = async (action: () => Promise<unknown>) => {
    setIsBusy(true);
    setError(null);
    setNotice('');
    try {
      await action();
    } catch (e) {
      setError(toItineraryError(e));
    } finally {
      setIsBusy(false);
    }
  };

  const reload = () => run(() => load());

  /** 今の下書きに、もう1つ変更を足したときの旅程。何も保存しない */
  const preview = async (change: DraftChange): Promise<ItineraryDay[]> =>
    (await previewChanges(planId, itinerary!.revision, toRequest([...changes, change]), true)).days;

  /** 旅程に反映する。days は preview の結果 */
  const apply = (change: DraftChange, next: ItineraryDay[], message: string) => {
    const saved = change.type === 'set_stay' && findVisit(itinerary!.days, change.visit_id);
    const added = [...changes, saved ? { ...change, basis: stayKey(saved.visit) } : change];
    writeOrderDraft(planId, added);
    setChanges(added);
    setDays(next);
    setUndoable(null);
    setStatus('saved');
    setError(null);
    setNotice(message);
  };

  const undoLastChange = () => run(async () => {
    const next = changes.slice(0, -1);
    const nextDays = next.length > 0
      ? (await previewChanges(planId, itinerary!.revision, toRequest(next), true)).days
      : itinerary!.days;
    writeOrderDraft(planId, next);
    setChanges(next);
    setDays(nextDays);
    setStatus('saved');
    setNotice('直前の変更を取り消しました。');
  });

  const save = async (): Promise<boolean> => {
    if (!itinerary) return false;
    setStatus('saving');
    setError(null);
    setNotice('');
    try {
      const sent = toRequest(changes);
      const result = await commitChanges(
        planId, itinerary.revision, sent, requestIdFor(JSON.stringify([itinerary.revision, sent])),
      );
      writeOrderDraft(planId, []);
      const from = itinerary.revision;
      setChanges([]);
      setItinerary({ ...itinerary, revision: result.revision, days });
      setSavedAt(new Date().toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' }));
      setStatus('saved');
      // 保存は済んでいる。読み直しに失敗しても、今の表示のまま続けられる
      const latest = await load().catch(() => null);
      setNotice('しおりを保存しました。');
      setUndoable(result.revision !== from && (!latest || latest.revision === result.revision)
        ? { revision: result.revision, from } : null);
      return true;
    } catch (e) {
      const failure = toItineraryError(e);
      setStatus(failure.noResponse ? 'unconfirmed' : 'saved');
      setError(failure);
      return false;
    }
  };

  const undoSave = () => run(async () => {
    if (!undoable) return;
    await restoreRevision(planId, undoable.revision, undoable.from, requestIdFor(`undo:${undoable.revision}`));
    setUndoable(null);
    await load();
    setNotice('保存する前の旅程に戻しました。');
  });

  return {
    planId, plan, days, version, notice, error, loadError, hasUnsaved,
    isUnconfirmed: status === 'unconfirmed',
    /** 通信中。ボタンを押せなくする */
    isLocked: isBusy || status === 'saving',
    isFull: changes.length >= MAX_CHANGES,
    canUndoSave: undoable !== null,
    statusLabel: status === 'saving' ? '保存中'
      : status === 'unconfirmed' ? '保存結果を確認中'
      : hasUnsaved ? '未保存の変更あり'
      : savedAt ? `保存済み ${savedAt}` : '保存済み',
    start: () => start(), run, reload, preview, apply, undoLastChange, save, undoSave, setNotice, clearError: () => setError(null),
    /** 保存していない変更を捨てて、画面を離れる */
    discard: () => writeOrderDraft(planId, []),
  };
}

export type ItineraryDraft = ReturnType<typeof useItineraryDraft>;
