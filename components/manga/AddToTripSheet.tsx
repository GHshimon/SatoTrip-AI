import React, { useEffect, useRef, useState } from 'react';
import type { Plan, Spot } from '../../types';
import { AppConfig } from '../../config';
import * as planApi from '../../src/api/plans';
import {
  commitChanges, getItinerary, newRequestId, previewChanges, restoreRevision, toItineraryError, type Itinerary,
} from '../../src/api/itinerary';
import { addChanges, splitExisting } from '../../src/data/addToTrip';
import { errorText } from '../../src/data/errorText';
import { dayLabel, describeIssue } from '../../src/data/itineraryView';
import { useAuth } from '../../src/contexts/AuthContext';
import { useToast } from '../Toast';
import { Failed } from './Failed';
import { Loading } from './Loading';
import { LoginSheet } from './LoginSheet';
import { Sheet } from './Sheet';

interface AddToTripSheetProps {
  /** 空なら閉じている */
  spots: Spot[];
  onClose: () => void;
  onAdded?: () => void;
}

const STALE = '別の画面で、このしおりが変わりました。最新の内容を読み込みます。';

const period = (plan: Plan) => (plan.checkInDate
  ? `${dayLabel(1, plan.checkInDate)}から${plan.days}日間`
  : `日程は未定・${plan.days}日間`);

export function AddToTripSheet(props: AddToTripSheetProps) {
  const { isAuthenticated, isUnreachable } = useAuth();
  if (!props.spots.length) return null;
  // つながらないだけの人にはログインを求めない。しおりの読み込みを試し、だめならやり直せる
  if (!isAuthenticated && !isUnreachable) {
    return <LoginSheet isOpen title="しおりに足すには" reason="ログインすると、しおりに予定を足せます。" onClose={props.onClose} />;
  }
  return <OpenSheet {...props} />;
}

function OpenSheet({ spots, onClose, onAdded }: AddToTripSheetProps) {
  const { showSuccess, showError } = useToast();
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [planId, setPlanId] = useState('');
  const [itinerary, setItinerary] = useState<Itinerary | null>(null);
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [day, setDay] = useState(1);
  const [again, setAgain] = useState(false);
  const [issues, setIssues] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  /** 返事が届かず、保存できたか分からない。同じ依頼だけを送り直せる */
  const [unknown, setUnknown] = useState(false);
  const [isBusy, setBusy] = useState(false);
  const busy = useRef(false);
  const request = useRef({ key: '', id: '' });

  useEffect(() => {
    let cancelled = false;
    setLoadError('');
    planApi.getPlans()
      .then(loaded => {
        if (cancelled) return;
        const sorted = [...loaded].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
        setPlans(sorted);
        if (sorted.length === 1) setPlanId(sorted[0].id);
      })
      .catch(error => { if (!cancelled) setLoadError(errorText(error, 'しおりを読み込めませんでした。')); });
    return () => { cancelled = true; };
  }, [attempt]);

  const [reload, setReload] = useState(0);
  useEffect(() => {
    setItinerary(null);
    if (!planId) return;
    let cancelled = false;
    getItinerary(planId)
      .then(loaded => { if (!cancelled) setItinerary(loaded); })
      .catch(error => { if (!cancelled) setMessage(toItineraryError(error).message); });
    return () => { cancelled = true; };
  }, [planId, reload]);

  // しおりが多いと、日を選ぶ欄が面の外に出る。読み込めたら見える所まで送る
  const dayRef = useRef<HTMLFieldSetElement>(null);
  const isDayReady = !!itinerary;
  useEffect(() => {
    if (isDayReady && plans && plans.length > 1) dayRef.current?.scrollIntoView({ block: 'start' });
  }, [planId, isDayReady]);

  const plan = plans?.find(other => other.id === planId);
  const label = dayLabel(day, plan?.checkInDate);
  const { fresh, existing } = itinerary ? splitExisting(spots, itinerary) : { fresh: [], existing: [] };
  const adding = again ? spots : fresh;

  const resetChecks = () => { setIssues([]); setMessage(''); };
  const choosePlan = (id: string) => { setPlanId(id); setDay(1); setAgain(false); resetChecks(); };

  const undo = async (target: string, revision: number, toRevision: number, requestId: string) => {
    try {
      await restoreRevision(target, revision, toRevision, requestId);
      showSuccess('元に戻しました。');
    } catch (error) {
      const failure = toItineraryError(error);
      showError(failure.stale ? '別の画面で、このしおりが変わったため、元に戻せませんでした。' : failure.message,
        failure.noResponse ? { action: { label: 'もう一度', onClick: () => undo(target, revision, toRevision, requestId) } } : undefined);
    }
  };

  const add = async () => {
    if (busy.current || !itinerary || !adding.length) return;
    busy.current = true;
    setBusy(true);
    setMessage('');
    const changes = addChanges(adding, day);
    const key = JSON.stringify([planId, itinerary.revision, changes]);
    if (request.current.key !== key) request.current = { key, id: newRequestId() };
    let sent = false;
    try {
      if (!unknown && !issues.length) {
        const preview = await previewChanges(planId, itinerary.revision, changes);
        const found = preview.visits.flatMap(visit =>
          visit.new_issues.map(issue => describeIssue(visit.name, issue)).filter((text): text is string => !!text));
        if (found.length) { setIssues(found); return; }
      }
      sent = true;
      const result = await commitChanges(planId, itinerary.revision, changes, request.current.id);
      const from = itinerary.revision;
      const target = planId;
      onClose();
      onAdded?.();
      showSuccess(`${label}に${changes.length}件足しました。`, {
        action: [
          { label: 'しおりを開く', onClick: () => { window.location.hash = `/plan/${target}`; } },
          { label: '元に戻す', onClick: () => undo(target, result.revision, from, newRequestId()) },
        ],
      });
    } catch (error) {
      const failure = toItineraryError(error);
      // 下見は何も保存しないので、下見の返事が無いときは「分からない」にしない
      if (failure.noResponse && sent) {
        setUnknown(true);
      } else if (failure.stale) {
        setUnknown(false);
        setIssues([]);
        setMessage(STALE);
        setReload(count => count + 1);
      } else {
        setUnknown(false);
        setMessage(failure.message);
      }
    } finally {
      busy.current = false;
      setBusy(false);
    }
  };

  const createWithThese = () => {
    localStorage.setItem(AppConfig.STORAGE_KEYS.PENDING_SPOTS, JSON.stringify(spots));
    onClose();
    window.location.hash = '/create';
  };

  const footer = plan && itinerary && (
    <>
      {unknown && <p role="alert">保存できたかどうか、返事が届きませんでした。もう一度確かめても、二重には保存されません。</p>}
      <button type="button" className="mg-button mg-button--primary mg-button--block mg-bar-wide" disabled={isBusy || !adding.length} onClick={add}>
        {isBusy ? '確かめています' : unknown ? 'もう一度確かめる' : `${issues.length ? 'それでも' : `${label}に`}${adding.length}件足す`}
      </button>
    </>
  );

  return (
    <Sheet isOpen title="しおりに足す" onClose={onClose} footer={footer} keepOnBackdrop={unknown || isBusy}>
      {loadError ? <Failed message={loadError} onRetry={() => setAttempt(attempt + 1)} />
        : !plans ? <Loading label="しおりを読み込んでいます。" />
          : !plans.length ? (
            <>
              <p className="mg-bubble">しおりがまだありません。</p>
              <button type="button" className="mg-button mg-button--primary mg-button--large" onClick={createWithThese}>このスポットでプランを作る</button>
            </>
          ) : (
            <>
              <fieldset className="mg-group" disabled={unknown || isBusy}>
                <legend>どのしおりに</legend>
                {plans.map(other => (
                  <label key={other.id} className="mg-check">
                    <input type="radio" name="trip" checked={other.id === planId} onChange={() => choosePlan(other.id)} />
                    <span>{other.title}<br /><span className="mg-note">{period(other)}</span></span>
                  </label>
                ))}
              </fieldset>
              {plan && !itinerary && (message
                ? <Failed message={message} onRetry={() => { setMessage(''); setReload(reload + 1); }} />
                : <Loading label="予定を読み込んでいます。" />)}
              {plan && itinerary && (
                <>
                  <fieldset ref={dayRef} className="mg-group" disabled={unknown || isBusy}>
                    <legend>どの日に</legend>
                    <div className="mg-days">
                      {Array.from({ length: plan.days }, (_, i) => i + 1).map(value => (
                        <button key={value} type="button" aria-pressed={value === day} onClick={() => { setDay(value); resetChecks(); }}>
                          {dayLabel(value, plan.checkInDate)}
                          <small>{itinerary.days.find(other => other.day === value)?.visits.length ?? 0}件</small>
                        </button>
                      ))}
                    </div>
                  </fieldset>
                  <div role="status">
                    <p>新しく足す {fresh.length}件</p>
                    {!adding.length && <p className="mg-note">どれも、もう入っています。もう一度足すときは、下のチェックを付けてください。</p>}
                    {existing.length > 0 && <p>もう入っている {existing.length}件（{existing.map(spot => spot.name).join('、')}）</p>}
                  </div>
                  {existing.length > 0 && (
                    <label className="mg-check">
                      <input type="checkbox" checked={again} disabled={unknown || isBusy} onChange={() => { setAgain(!again); resetChecks(); }} />
                      もう一度足す
                    </label>
                  )}
                  {issues.length > 0 && (
                    <div className="mg-notice mg-notice--error" role="alert">
                      {issues.map(issue => <p key={issue}>{issue}</p>)}
                    </div>
                  )}
                  {message && <p className="mg-notice mg-notice--error" role="alert">{message}</p>}
                </>
              )}
            </>
          )}
    </Sheet>
  );
}
