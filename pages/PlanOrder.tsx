import React, { useEffect, useRef, useState } from 'react';
import { MAX_CHANGES, type ItineraryDay, type ItineraryVisit, type MoveChange } from '../src/api/itinerary';
import type { ItineraryDraft } from '../src/hooks/useItineraryDraft';
import { hasPosition } from '../src/data/position';
import {
  activitiesLabel, dayLabel, describeIssue, findVisit, isOvernight, lockedReason, readableTime, slotsFor, startLabel,
  stayLabel, travelLabel,
} from '../src/data/itineraryView';
import { SPOT_CATEGORY_LABELS, type Plan, type Spot, type SpotCategory } from '../types';
import { SpotGlyph } from '../components/design/SpotGlyph';
import { OpenDataCredit } from '../components/OpenDataInfo';
import { DraftFrame } from '../components/order/DraftFrame';
import { MoveDialog } from '../components/order/MoveDialog';
import { OrderMap, type OrderPin } from '../components/order/OrderMap';
import { ProposalPanel } from '../components/order/ProposalPanel';

/** version: この変更案を作ったときの下書き。読み込み直したら使わない */
type Proposal = { change: MoveChange; days: ItineraryDay[]; dayBefore: number; version: number };

interface PlanOrderProps {
  draft: ItineraryDraft;
  plan: Plan;
  selectedDay: number;
  onSelectDay: (day: number) => void;
  /** 次に描いたあとでフォーカスを移す部品の id */
  focusAfterRender: React.RefObject<string | null>;
  onNavigate: (path: string) => void;
}

const moveButtonId = (visitId: string) => `move-${visitId}`;

/** 過ごし方の画面から戻ったときに、同じ行へフォーカスを戻す */
export const stayButtonId = (visitId: string) => `stay-${visitId}`;

/**
 * 順番を変える画面（設計 04-2）。
 *
 * 「移動」→ 日付と位置 → 変更案 →「旅程に反映」→「しおりを保存」。
 * 反映した変更は、保存するまでこのタブの中だけに残る（useItineraryDraft）。
 */
export const PlanOrder: React.FC<PlanOrderProps> = ({
  draft, plan, selectedDay, onSelectDay, focusAfterRender, onNavigate,
}) => {
  const { planId, days, hasUnsaved, isLocked, isFull } = draft;
  const [movingId, setMovingId] = useState<string | null>(null);
  const [latestProposal, setProposal] = useState<Proposal | null>(null);
  const proposal = latestProposal?.version === draft.version ? latestProposal : null;
  const [showBefore, setShowBefore] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);
  const proposalHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (!focusAfterRender.current) window.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    if (proposal && !movingId) proposalHeading.current?.focus();
  }, [proposal?.change, movingId]);

  // シートや変更案を閉じたら、開いたときの「移動」へフォーカスを戻す
  useEffect(() => {
    const target = focusAfterRender.current && document.getElementById(focusAfterRender.current);
    if (!target) return;
    target.focus();
    focusAfterRender.current = null;
  });

  const labelOf = (day: number) => dayLabel(day, plan.checkInDate);
  const shown = proposal && !showBefore ? proposal.days : days;
  const movedId = proposal?.change.visit_id;
  const movingFrom = movedId ? findVisit(days, movedId)!.day : null;
  const focusDays = proposal ? [...new Set([movingFrom!, proposal.change.day])] : [selectedDay];

  // 古いデータでは予定のIDが重なることがあり、旅程のAPIは2つ目から「#2」を付ける
  const spots = new Map<string, Spot>(plan.spots.map(item => [item.id, item.spot]));
  const spotOf = (visitId: string) => spots.get(visitId) ?? spots.get(visitId.replace(/#\d+$/, ''));
  const hasPlace = (visitId: string) => hasPosition(spotOf(visitId)?.location);

  const allVisits = shown.flatMap(({ day, visits }) => visits.map(visit => ({ day, visit })));
  const pins = allVisits.flatMap(({ day, visit }): OrderPin[] => {
    const location = spotOf(visit.visit_id)?.location;
    return hasPosition(location) ? [{ number: visit.number, day, name: visit.name, ...location }] : [];
  });

  const propose = async (change: MoveChange) => {
    const next = await draft.preview(change);
    setProposal({ change, days: next, dayBefore: proposal?.dayBefore ?? selectedDay, version: draft.version });
    onSelectDay(change.day);
    setShowBefore(false);
    draft.setNotice('');
    setMovingId(null);
  };

  const cancelProposal = () => {
    if (!proposal) return;
    onSelectDay(proposal.dayBefore);
    focusAfterRender.current = moveButtonId(proposal.change.visit_id);
    setProposal(null);
    setShowBefore(false);
    draft.clearError();
  };

  const applyProposal = () => {
    if (!proposal) return;
    const { visit } = findVisit(proposal.days, proposal.change.visit_id)!;
    draft.apply(proposal.change, proposal.days,
      `「${visit.name}」を${labelOf(proposal.change.day)}の${visit.number}番に移しました。まだ保存していません。`);
    setProposal(null);
    setShowBefore(false);
    focusAfterRender.current = moveButtonId(visit.visit_id);
  };

  const goBack = () => {
    if (hasUnsaved || proposal) setIsLeaving(true);
    else onNavigate(`/plan/${planId}`);
  };

  const moving = movingId ? findVisit(days, movingId) : null;
  const canMove = (visit: ItineraryVisit) =>
    !lockedReason(visit) && days.some(day => slotsFor(day, visit.visit_id).length > 0);

  const renderVisit = (visit: ItineraryVisit) => {
    const lock = lockedReason(visit);
    const category = SPOT_CATEGORY_LABELS[visit.category as SpotCategory] ?? 'スポット';
    const stay = isOvernight(visit) ? visit.note : visit.stay_confirmed ? stayLabel(visit) : `滞在 ${stayLabel(visit)}`;
    const name = (
      <>
        <strong>{visit.name}</strong>
        <small>
          {visit.activities.length > 0 ? activitiesLabel(visit.activities) : category}・{stay}
          {visit.deadline && `・締切 ${readableTime(visit.deadline)}`}
        </small>
      </>
    );
    const issues = visit.issues.map(issue => describeIssue(visit.name, issue)).filter(Boolean);
    return (
      <li key={visit.visit_id}>
        <div className={`order-visit${visit.visit_id === movedId ? ' order-visit--moved' : ''}`}>
          <span className={visit.start ? 'order-start' : 'order-start order-start--unknown'}>{startLabel(visit)}</span>
          <span key={visit.number} className="order-number">{visit.number}</span>
          <SpotGlyph category={visit.category} className="order-glyph" />
          {isOvernight(visit) ? <span className="order-name">{name}</span> : (
            <button type="button" id={stayButtonId(visit.visit_id)} className="order-name order-name--open"
              disabled={!!proposal || isLocked}
              onClick={() => {
                draft.setNotice('');
                onNavigate(`/plan/${planId}/stay/${encodeURIComponent(visit.visit_id)}`);
              }}>
              {name}
              <span className="order-more">過ごし方<span aria-hidden="true"> ›</span></span>
            </button>
          )}
          {lock ? <span className="order-tag">{lock === '固定' ? '固定' : '宿は固定'}</span> : canMove(visit) && (
            <button type="button" id={moveButtonId(visit.visit_id)} className="order-button order-move"
              aria-label={`「${visit.name}」を移動`} disabled={!!proposal || isLocked || isFull}
              onClick={() => { draft.setNotice(''); setMovingId(visit.visit_id); }}>移動</button>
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
    <DraftFrame title="順番を変える" draft={draft} status={draft.statusLabel} backLabel="プランに戻る" onBack={goBack}
      canSave={!proposal} alert={
        isLeaving && (
          <div role="alertdialog" aria-labelledby="order-leave" className="order-alert">
            <p id="order-leave">
              {proposal && '反映していない変更案があります。'}{hasUnsaved && '保存していない変更があります。'}保存せずに戻ると消えます。
            </p>
            <div className="order-actions">
              <button type="button" className="order-button" autoFocus onClick={() => setIsLeaving(false)}>編集を続ける</button>
              <button type="button" className="order-button" disabled={isLocked}
                onClick={() => { draft.discard(); onNavigate(`/plan/${planId}`); }}>保存せずに戻る</button>
              {!proposal && (
                <button type="button" className="order-button order-button--primary" disabled={isLocked}
                  onClick={async () => { setIsLeaving(false); if (await draft.save()) onNavigate(`/plan/${planId}`); }}>
                  保存して戻る
                </button>
              )}
            </div>
          </div>
        )
      }>
        <div className="order-notice">
          <p role="status">{draft.notice}</p>
          {!proposal && hasUnsaved && (
            <button type="button" className="order-button" onClick={draft.undoLastChange} disabled={isLocked}>1つ戻す</button>
          )}
          {!proposal && !hasUnsaved && draft.canUndoSave && (
            <button type="button" className="order-button" onClick={draft.undoSave} disabled={isLocked}>保存前に戻す</button>
          )}
        </div>
        {isFull && !proposal && <p className="order-warning">一度に保存できるのは{MAX_CHANGES}回分までです。先に保存してください。</p>}

        <OrderMap pins={pins} focusDays={focusDays} missing={allVisits.length - pins.length}
          isProposal={!!proposal && !showBefore} />

        <div className="order-schedule" data-days={shown.length}>
          <div className="order-tabs" role="group" aria-label="日付">
            {shown.map(({ day, visits }) => (
              <button key={day} type="button" aria-pressed={day === selectedDay} onClick={() => onSelectDay(day)}>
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
            <ProposalPanel before={days} after={proposal.days} movedId={proposal.change.visit_id} labelOf={labelOf}
              headingRef={proposalHeading} showBefore={showBefore} onShowBefore={setShowBefore}
              hasPlace={hasPlace} onRetry={() => draft.run(() => propose(proposal.change))} isRetrying={isLocked} />
            <div className="order-actions order-actions--sticky">
              <button type="button" className="order-button" onClick={cancelProposal} disabled={isLocked}>取り消す</button>
              <button type="button" className="order-button order-button--primary" onClick={applyProposal} disabled={isLocked}>旅程に反映</button>
            </div>
          </>
        )}

        <OpenDataCredit spots={plan.spots.map(item => item.spot)} />

      {moving && (
        <MoveDialog days={days} visit={moving.visit} day={moving.day} labelOf={labelOf} onPropose={propose}
          onClose={() => { focusAfterRender.current = moveButtonId(moving.visit.visit_id); setMovingId(null); }}
          onReload={() => { setMovingId(null); draft.reload(); }} />
      )}
    </DraftFrame>
  );
};
