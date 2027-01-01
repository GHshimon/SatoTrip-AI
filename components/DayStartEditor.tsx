import React, { useEffect, useRef, useState } from 'react';
import {
  commitChanges, getItinerary, newRequestId, previewChanges, restoreRevision, toItineraryError,
  type ItineraryChange, type ItineraryDay, type ItineraryVisit,
} from '../src/api/itinerary';
import { describeIssue, readableTime, toMinutes, toTime } from '../src/data/itineraryView';
import { useToast } from './Toast';
import { Loading } from './manga/Loading';
import { Notice } from './manga/Notice';
import { Sheet } from './manga/Sheet';

interface DayStartEditorProps {
  planId: string;
  day: number;
  /** 画面が表示している旅程の版 */
  revision: number;
  /** 今の、その日の始まり（"09:00"） */
  startTime: string;
  /** 始まりの時刻がまだ決まっていない（startTime は仮の時刻） */
  isUndecided: boolean;
  /** 保存した、または読み込み直しが必要。最新の旅程を取り直して画面に反映する */
  onChanged: () => Promise<void>;
}

const LAST_MINUTE = 23 * 60 + 59;

/**
 * その日の始まりの時刻を変える。
 * 保存の前に、サーバーの計算で後ろの予定がどう変わるかを見せる。
 */
export const DayStartEditor: React.FC<DayStartEditorProps> = ({
  planId, day, revision, startTime, isUndecided, onChanged,
}) => {
  const { showError } = useToast();
  const [isOpen, setIsOpen] = useState(false);
  const [current, setCurrent] = useState<ItineraryDay | null>(null);
  const [time, setTime] = useState(startTime);
  const [preview, setPreview] = useState<{ time: string; day: ItineraryDay; warnings: string[] } | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<{ message: string; stale: boolean } | null>(null);
  const [retry, setRetry] = useState(0);
  const [saved, setSaved] = useState<{ time: string; revision: number; from: number } | null>(null);
  // 同じ変更のやり直しには、同じ番号を使う
  const requestIds = useRef<Record<string, string>>({});

  // 未定の日は、仮の時刻と同じ時刻に決めることもできる
  const isUnchanged = !isUndecided && time === startTime;
  const first = current?.visits[0];
  const change = (value: string): ItineraryChange[] =>
    [{ type: 'fix_start', visit_id: first!.visit_id, start_time: value, fixed: false }];
  const requestIdFor = (key: string) => (requestIds.current[key] ??= newRequestId());

  // 日を切り替えたら閉じる
  useEffect(() => {
    setIsOpen(false);
    setSaved(null);
    setError(null);
  }, [planId, day]);

  // 開いたとき: 今の並びを取り、画面と同じ版か確かめる
  useEffect(() => {
    if (!isOpen) return;
    let ignore = false;
    setCurrent(null);
    getItinerary(planId).then(itinerary => {
      if (ignore) return;
      if (itinerary.revision !== revision) {
        setError({ message: '旅程がほかの画面で変わっています。', stale: true });
        return;
      }
      setCurrent(itinerary.days.find(d => d.day === day) ?? null);
    }).catch(e => { if (!ignore) setError(toItineraryError(e)); });
    return () => { ignore = true; };
  }, [isOpen, planId, day, revision, retry]);

  // 時刻を変えるたびに、変更後の予定を計算してもらう（保存はしない）
  useEffect(() => {
    if (!isOpen || !first || first.fixed_start || !time || isUnchanged) return;
    let ignore = false;
    const timer = setTimeout(() => {
      previewChanges(planId, revision, change(time)).then(result => {
        const changed = result.days.find(d => d.day === day);
        if (ignore || !changed) return;
        // 次の日と重なる場合もあるので、その日以外で新しく出た問題も見せる
        const warnings = result.visits
          .flatMap(v => v.new_issues.map(issue => describeIssue(v.name, issue)))
          .filter((text): text is string => text !== null);
        setPreview({ time, day: changed, warnings });
      }).catch(e => { if (!ignore) setError(toItineraryError(e)); });
    }, 300);
    return () => { ignore = true; clearTimeout(timer); };
  }, [isOpen, first?.visit_id, first?.fixed_start, time, isUnchanged, planId, revision, day, retry]);

  const open = () => {
    setTime(startTime);
    setPreview(null);
    setError(null);
    setSaved(null);
    setIsOpen(true);
  };

  const chooseTime = (value: string) => {
    setError(null);
    setTime(value);
  };

  const shift = (minutes: number) => {
    const from = time ? toMinutes(time) : toMinutes(startTime);
    chooseTime(toTime(Math.min(LAST_MINUTE, Math.max(0, from + minutes))));
  };

  const run = async (action: () => Promise<void>) => {
    setIsSaving(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      const failure = toItineraryError(e);
      setError(failure);
      if (!window.location.hash.startsWith(`#/plan/${planId}`)) showError(`始まりの時刻を保存できませんでした。${failure.message}`);
    } finally {
      setIsSaving(false);
    }
  };

  const save = () => run(async () => {
    const result = await commitChanges(
      planId, revision, change(time), requestIdFor(`${revision}:${day}:${time}`),
    );
    await onChanged();
    setSaved({ time, revision: result.revision, from: revision });
    setIsOpen(false);
  });

  const undo = () => run(async () => {
    if (!saved) return;
    await restoreRevision(planId, saved.revision, saved.from, requestIdFor(`undo:${saved.revision}`));
    await onChanged();
    setSaved(null);
  });

  const reload = () => run(async () => {
    await onChanged();
    setIsOpen(false);
  });

  const isReady = preview?.time === time && !isUnchanged;
  const shown = isReady ? preview!.day : current;
  const before = new Map<string, ItineraryVisit>((current?.visits ?? []).map(v => [v.visit_id, v]));
  const warnings = isReady ? preview!.warnings : [];

  const failure = error && (
    <Notice kind="error" action={
      <button type="button" className="mg-button" disabled={isSaving}
        onClick={error.stale ? reload : () => { setError(null); setRetry(n => n + 1); }}>
        {error.stale ? '最新を読み込む' : 'もう一度'}
      </button>
    }>{error.message}</Notice>
  );

  return (
    <section aria-label={`${day}日目の始まり`} className="mg-stack mg-stack--tight">
      <div className="mg-inline mg-inline--between">
        <p className="mg-number mg-number--big">{isUndecided ? '始まりは未定' : `${readableTime(startTime)} に始める`}</p>
        <button type="button" className="mg-button" aria-haspopup="dialog" onClick={open}>変える</button>
      </div>

      <Sheet isOpen={isOpen} title={`${day}日目を始める時刻`} keepOnBackdrop={isSaving}
        onClose={() => { if (!isSaving) setIsOpen(false); }}
        footer={<>
          <button type="button" className="mg-button" onClick={() => setIsOpen(false)} disabled={isSaving}>やめる</button>
          <button type="button" className="mg-button mg-button--primary" onClick={save} disabled={!isReady || isSaving || !!error?.stale}>
            {isSaving ? '保存しています' : isReady ? `${time}に変えて保存` : '保存'}
          </button>
        </>}>
        <div className="mg-inline">
          <button type="button" className="mg-button" onClick={() => shift(-30)} disabled={isSaving} aria-label="30分早くする">−30分</button>
          <input className="mg-input mg-input--time" type="time" aria-label="始める時刻" value={time} disabled={isSaving}
            onChange={(e: { target: HTMLInputElement }) => chooseTime(e.target.value)} />
          <button type="button" className="mg-button" onClick={() => shift(30)} disabled={isSaving} aria-label="30分遅くする">＋30分</button>
        </div>

        {first?.fixed_start ? (
          <p>最初の予定「{first.name}」は開始を固定しているため、ここでは変えられません。</p>
        ) : shown ? (
          <div aria-busy={!isReady && !isUnchanged}>
            <h3 className="mg-row-name">{isUnchanged ? '今の予定' : isReady ? '変更後の予定' : '変更後を計算しています'}</h3>
            <ol className="mg-facts">
              {shown.visits.map(visit => {
                const old = before.get(visit.visit_id);
                const moved = isReady && old?.start !== visit.start;
                return (
                  <li key={visit.visit_id} className="mg-inline mg-inline--between">
                    <span>{visit.name}</span>
                    <span className="mg-number">
                      {moved && old?.start && <><del>{readableTime(old.start)}</del><span aria-hidden="true"> → </span></>}
                      <strong>{visit.start ? readableTime(visit.start) : '時刻は未確認'}</strong>
                    </span>
                  </li>
                );
              })}
            </ol>
          </div>
        ) : !error && <Loading label="予定を読み込んでいます。" />}

        {warnings.map(text => <p key={text} className="mg-warning">{text}</p>)}
        {failure}
      </Sheet>

      <div role="status">
        {saved && saved.revision === revision && !isOpen && (
          <p className="mg-inline mg-inline--between">
            <span>{day}日目の始まりを{saved.time}に変えました。</span>
            <button type="button" className="mg-link" onClick={undo} disabled={isSaving}>元に戻す</button>
          </p>
        )}
      </div>
      {!isOpen && failure}
    </section>
  );
};
