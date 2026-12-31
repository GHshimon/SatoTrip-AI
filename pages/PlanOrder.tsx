import React, { useEffect, useRef, useState } from 'react';
import {
  commitChanges, getItinerary, MAX_CHANGES, newRequestId, previewChanges, restoreRevision, toItineraryError,
  type Itinerary, type ItineraryDay, type ItineraryError, type ItineraryVisit, type MoveChange,
} from '../src/api/itinerary';
import { readOrderDraft, writeOrderDraft } from '../src/api/itineraryDraft';
import * as planApi from '../src/api/plans';
import { hasPosition } from '../src/data/position';
import {
  dayLabel, describeIssue, findVisit, lockedReason, readableTime, slotsFor, startLabel, travelLabel,
} from '../src/data/itineraryView';
import { SPOT_CATEGORY_LABELS, type Plan, type Spot, type SpotCategory } from '../types';
import { SpotGlyph } from '../components/design/SpotGlyph';
import { OpenDataCredit } from '../components/OpenDataInfo';
import { MoveDialog } from '../components/order/MoveDialog';
import { OrderMap, type OrderPin } from '../components/order/OrderMap';
import { ProposalPanel } from '../components/order/ProposalPanel';
import '../src/design/manga.css';
import '../src/design/order.css';

/**
 * 順番を変える画面（設計 04-2）。
 *
 * 「移動」→ 日付と位置 → 変更案 →「旅程に反映」→「しおりを保存」。
 * 反映した変更は、保存するまでこのタブの中だけに残る。時刻はすべてサーバーの計算を使う。
 */

type Proposal = { change: MoveChange; days: ItineraryDay[]; dayBefore: number };
type Status = 'saved' | 'saving' | 'unconfirmed';

const moveButtonId = (visitId: string) => `move-${visitId}`;

export const PlanOrder: React.FC<{ planId: string; onNavigate: (path: string) => void }> = ({ planId, onNavigate }) => {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [itinerary, setItinerary] = useState<Itinerary | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  // 旅程に反映して、まだ保存していない変更と、それを当てた旅程
  const [changes, setChanges] = useState<MoveChange[]>([]);
  const [draft, setDraft] = useState<ItineraryDay[]>([]);
  const [selectedDay, setSelectedDay] = useState(1);
  const [movingId, setMovingId] = useState<string | null>(null);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [showBefore, setShowBefore] = useState(false);
  const [status, setStatus] = useState<Status>('saved');
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [undoable, setUndoable] = useState<{ revision: number; from: number } | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState<ItineraryError | null>(null);
  const [isLeaving, setIsLeaving] = useState(false);
  const proposalHeading = useRef<HTMLHeadingElement>(null);
  const focusAfterRender = useRef<string | null>(null);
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
    let days = latest.days;
    let message = '';
    if (pending.length > 0) {
      try {
        const result = await previewChanges(planId, latest.revision, pending, true);
        if (result.visits.length > 0) {
          days = result.days;
          message = '保存していなかった変更を、最新の旅程に当て直しました。確かめてから保存してください。';
        } else {
          pending = [];
        }
      } catch (e: any) {
        if (e?.status !== 400 && e?.status !== 422) throw e;
        pending = [];
        message = '保存していなかった変更は、今の旅程に合わなくなったため外しました。';
      }
    }
    if (!isCurrent()) return latest;
    writeOrderDraft(planId, pending);
    setPlan(latestPlan);
    setItinerary(latest);
    setChanges(pending);
    setDraft(days);
    setProposal(null);
    setMovingId(null);
    setShowBefore(false);
    setStatus('saved');
    setError(null);
    setNotice(message);
    setSelectedDay(day => Math.min(day, Math.max(1, days.length)));
    return latest;
  };

  const start = (isCurrent?: () => boolean) => {
    setLoadError(null);
    load(isCurrent).catch(e => { if (!isCurrent || isCurrent()) setLoadError(toItineraryError(e).message); });
  };

  useEffect(() => {
    let current = true;
    window.scrollTo(0, 0);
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

  useEffect(() => {
    if (proposal && !movingId) proposalHeading.current?.focus();
  }, [proposal?.change, movingId]);

  // シートや変更案を閉じたら、開いたときの「移動」へフォーカスを戻す
  useEffect(() => {
    if (!focusAfterRender.current) return;
    document.getElementById(focusAfterRender.current)?.focus();
    focusAfterRender.current = null;
  });

  if (loadError || !plan || !itinerary) {
    return (
      <main className="st-manga order-page order-page--message">
        <h1>順番を変える</h1>
        {loadError ? (
          <div role="alert" className="order-alert">
            <p>{loadError}</p>
            <button type="button" className="order-button" onClick={() => start()}>もう一度読み込む</button>
          </div>
        ) : <p role="status">旅程を読み込んでいます…</p>}
        <button type="button" className="order-button" onClick={() => onNavigate(`/plan/${planId}`)}>プランに戻る</button>
      </main>
    );
  }

  const labelOf = (day: number) => dayLabel(day, plan.checkInDate);
  const shown = proposal && !showBefore ? proposal.days : draft;
  const movedId = proposal?.change.visit_id;
  const movingFrom = movedId ? findVisit(draft, movedId)!.day : null;
  const focusDays = proposal ? [...new Set([movingFrom!, proposal.change.day])] : [selectedDay];
  const isLocked = isBusy || status === 'saving';
  const isFull = changes.length >= MAX_CHANGES;

  // 古いデータでは予定のIDが重なることがあり、旅程のAPIは2つ目から「#2」を付ける
  const spots = new Map<string, Spot>(plan.spots.map(item => [item.id, item.spot]));
  const spotOf = (visitId: string) => spots.get(visitId) ?? spots.get(visitId.replace(/#\d+$/, ''));
  const hasPlace = (visitId: string) => hasPosition(spotOf(visitId)?.location);

  const allVisits = shown.flatMap(({ day, visits }) => visits.map(visit => ({ day, visit })));
  const pins = allVisits.flatMap(({ day, visit }): OrderPin[] => {
    const location = spotOf(visit.visit_id)?.location;
    return hasPosition(location) ? [{ number: visit.number, day, name: visit.name, ...location }] : [];
  });

  /** 読み込みと保存の失敗を、同じ場所に出す */
  const run = async (action: () => Promise<void>) => {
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

  const propose = async (change: MoveChange) => {
    const result = await previewChanges(planId, itinerary.revision, [...changes, change], true);
    setProposal({ change, days: result.days, dayBefore: proposal?.dayBefore ?? selectedDay });
    setSelectedDay(change.day);
    setShowBefore(false);
    setNotice('');
    setMovingId(null);
  };

  const cancelProposal = () => {
    if (!proposal) return;
    setSelectedDay(proposal.dayBefore);
    focusAfterRender.current = moveButtonId(proposal.change.visit_id);
    setProposal(null);
    setShowBefore(false);
    setError(null);
  };

  const applyProposal = () => {
    if (!proposal) return;
    const next = [...changes, proposal.change];
    const { visit } = findVisit(proposal.days, proposal.change.visit_id)!;
    writeOrderDraft(planId, next);
    setChanges(next);
    setDraft(proposal.days);
    setProposal(null);
    setShowBefore(false);
    setUndoable(null);
    setStatus('saved');
    setError(null);
    setNotice(`「${visit.name}」を${labelOf(proposal.change.day)}の${visit.number}番に移しました。まだ保存していません。`);
    focusAfterRender.current = moveButtonId(visit.visit_id);
  };

  const undoLastChange = () => run(async () => {
    const next = changes.slice(0, -1);
    const days = next.length > 0
      ? (await previewChanges(planId, itinerary.revision, next, true)).days
      : itinerary.days;
    writeOrderDraft(planId, next);
    setChanges(next);
    setDraft(days);
    setStatus('saved');
    setNotice('直前の変更を取り消しました。');
  });

  const save = async (): Promise<boolean> => {
    setStatus('saving');
    setError(null);
    setNotice('');
    try {
      const result = await commitChanges(
        planId, itinerary.revision, changes, requestIdFor(JSON.stringify([itinerary.revision, changes])),
      );
      writeOrderDraft(planId, []);
      const from = itinerary.revision;
      setChanges([]);
      setItinerary({ ...itinerary, revision: result.revision, days: draft });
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
    setNotice('保存する前の順番に戻しました。');
  });

  const goBack = () => {
    if (hasUnsaved || proposal) setIsLeaving(true);
    else onNavigate(`/plan/${planId}`);
  };

  const statusLabel = status === 'saving' ? '保存中'
    : status === 'unconfirmed' ? '保存結果を確認中'
    : hasUnsaved ? '未保存の変更あり'
    : savedAt ? `保存済み ${savedAt}` : '保存済み';

  const moving = movingId ? findVisit(draft, movingId) : null;
  const canMove = (visit: ItineraryVisit) =>
    !lockedReason(visit) && draft.some(day => slotsFor(day, visit.visit_id).length > 0);

  const renderVisit = (visit: ItineraryVisit) => {
    const lock = lockedReason(visit);
    const category = SPOT_CATEGORY_LABELS[visit.category as SpotCategory] ?? 'スポット';
    const stay = visit.category === 'Hotel' && visit.note ? visit.note
      : visit.stay_confirmed ? `${visit.stay_minutes}分` : '滞在は未確認';
    const issues = visit.issues.map(issue => describeIssue(visit.name, issue)).filter(Boolean);
    return (
      <li key={visit.visit_id}>
        <div className={`order-visit${visit.visit_id === movedId ? ' order-visit--moved' : ''}`}>
          <span className={visit.start ? 'order-start' : 'order-start order-start--unknown'}>{startLabel(visit)}</span>
          <span key={visit.number} className="order-number">{visit.number}</span>
          <SpotGlyph category={visit.category} className="order-glyph" />
          <span className="order-name">
            <strong>{visit.name}</strong>
            <small>{category}・{stay}{visit.deadline && `・締切 ${readableTime(visit.deadline)}`}</small>
          </span>
          {lock ? <span className="order-tag">{lock === '固定' ? '固定' : '宿は固定'}</span> : canMove(visit) && (
            <button type="button" id={moveButtonId(visit.visit_id)} className="order-button order-move"
              aria-label={`「${visit.name}」を移動`} disabled={!!proposal || isLocked || isFull}
              onClick={() => { setNotice(''); setMovingId(visit.visit_id); }}>移動</button>
          )}
          {issues.map(text => <p key={text} className="order-warning">{text}</p>)}
        </div>
        {visit.travel_to_next && (
          <p className={`order-leg${visit.travel_to_next.minutes === null ? ' order-leg--unknown' : ''}`}>
            <span aria-hidden="true">↓ </span>{travelLabel(visit.travel_to_next)}
          </p>
        )}
      </li>
    );
  };

  return (
    <div className="st-manga order-page">
      <header className="order-header">
        <button type="button" className="order-back" aria-label="プランに戻る" onClick={goBack}>←</button>
        <div>
          <h1>順番を変える</h1>
          <p className={hasUnsaved ? 'order-unsaved' : undefined}>{statusLabel}</p>
        </div>
        <button type="button" className="order-button order-save" aria-label="しおりを保存" onClick={save}
          disabled={!hasUnsaved || !!proposal || isLocked}>
          <span className="order-wide">しおりを</span>保存
        </button>
      </header>

      <main>
        {isLeaving && (
          <div role="alertdialog" aria-labelledby="order-leave" className="order-alert">
            <p id="order-leave">
              {proposal && '反映していない変更案があります。'}{hasUnsaved && '保存していない変更があります。'}保存せずに戻ると消えます。
            </p>
            <div className="order-actions">
              <button type="button" className="order-button" autoFocus onClick={() => setIsLeaving(false)}>編集を続ける</button>
              <button type="button" className="order-button" disabled={isLocked}
                onClick={() => { writeOrderDraft(planId, []); onNavigate(`/plan/${planId}`); }}>保存せずに戻る</button>
              {!proposal && (
                <button type="button" className="order-button order-button--primary" disabled={isLocked}
                  onClick={async () => { setIsLeaving(false); if (await save()) onNavigate(`/plan/${planId}`); }}>
                  保存して戻る
                </button>
              )}
            </div>
          </div>
        )}

        {error && (
          <div role="alert" className="order-alert">
            <p>
              {status === 'unconfirmed' ? '保存できたかどうか、返事が届きませんでした。もう一度確かめても、二重には保存されません。' : error.message}
            </p>
            {error.stale && <p>読み込むと、保存していない変更を最新の旅程に当て直します。</p>}
            {error.stale && (
              <button type="button" className="order-button" disabled={isLocked}
                onClick={() => run(async () => { await load(); })}>最新の旅程を読み込む</button>
            )}
            {status === 'unconfirmed' && <button type="button" className="order-button" onClick={save}>もう一度確かめる</button>}
          </div>
        )}

        <div className="order-notice">
          <p role="status">{notice}</p>
          {!proposal && hasUnsaved && (
            <button type="button" className="order-button" onClick={undoLastChange} disabled={isLocked}>1つ戻す</button>
          )}
          {!proposal && !hasUnsaved && undoable && (
            <button type="button" className="order-button" onClick={undoSave} disabled={isLocked}>保存前に戻す</button>
          )}
        </div>
        {isFull && !proposal && <p className="order-warning">一度に保存できるのは{MAX_CHANGES}回分までです。先に保存してください。</p>}

        <OrderMap pins={pins} focusDays={focusDays} missing={allVisits.length - pins.length}
          isProposal={!!proposal && !showBefore} />

        <div className="order-schedule" data-days={shown.length}>
          <div className="order-tabs" role="group" aria-label="日付">
            {shown.map(({ day, visits }) => (
              <button key={day} type="button" aria-pressed={day === selectedDay} onClick={() => setSelectedDay(day)}>
                <span aria-hidden="true">{day === selectedDay ? '✓ ' : ''}</span>{labelOf(day)}{' '}
                <small>{visits.length}件{proposal && focusDays.includes(day) && '・変更'}</small>
              </button>
            ))}
          </div>
          <div className="order-days">
            {shown.map(({ day, visits, continued_from: continued }) => (
              <section key={day} aria-label={labelOf(day)} className="order-day" data-selected={day === selectedDay}>
                {continued && (
                  <p className="order-continued">
                    前の日の「{findVisit(shown, continued.visit_id)?.visit.name}」が、
                    {continued.at_least && '少なくとも'}{continued.until}まで続きます。
                  </p>
                )}
                {visits.length > 0 ? <ol>{visits.map(renderVisit)}</ol> : (
                  <p className="order-empty">この日の予定はまだありません。ほかの日の予定の「移動」から、ここへ移せます。</p>
                )}
              </section>
            ))}
          </div>
        </div>

        {proposal && (
          <>
            <ProposalPanel before={draft} after={proposal.days} movedId={proposal.change.visit_id} labelOf={labelOf}
              headingRef={proposalHeading} showBefore={showBefore} onShowBefore={setShowBefore}
              hasPlace={hasPlace} onRetry={() => run(() => propose(proposal.change))} isRetrying={isBusy} />
            <div className="order-actions order-actions--sticky">
              <button type="button" className="order-button" onClick={cancelProposal} disabled={isLocked}>取り消す</button>
              <button type="button" className="order-button order-button--primary" onClick={applyProposal} disabled={isLocked}>旅程に反映</button>
            </div>
          </>
        )}

        <OpenDataCredit spots={plan.spots.map(item => item.spot)} />
      </main>

      {moving && (
        <MoveDialog days={draft} visit={moving.visit} day={moving.day} labelOf={labelOf} onPropose={propose}
          onClose={() => { focusAfterRender.current = moveButtonId(moving.visit.visit_id); setMovingId(null); }}
          onReload={() => { setMovingId(null); run(async () => { await load(); }); }} />
      )}
    </div>
  );
};
