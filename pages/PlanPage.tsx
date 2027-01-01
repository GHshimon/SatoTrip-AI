/** しおり（設計 04-4、07-2、07-4、06-3）。時刻はサーバーの値を出すだけで、画面では計算しない */
import React, { useEffect, useRef, useState } from 'react';
import '../src/design/order.css';
import type { Plan, PlanSpot } from '../types';
import { DayStartEditor } from '../components/DayStartEditor';
import { OpenDataCredit } from '../components/OpenDataInfo';
import { useToast } from '../components/Toast';
import { AddSpotsSheet } from '../components/manga/AddSpotsSheet';
import { ConfirmSheet } from '../components/manga/ConfirmSheet';
import { Failed } from '../components/manga/Failed';
import { HotelSearch } from '../components/manga/HotelSearch';
import { Icon } from '../components/manga/Icon';
import { Loading } from '../components/manga/Loading';
import { MoveSheet } from '../components/manga/MoveSheet';
import { Notice } from '../components/manga/Notice';
import { PageTitle } from '../components/manga/PageTitle';
import { TripMenu, type TripDialog } from '../components/manga/TripMenu';
import { VisitCard } from '../components/manga/VisitCard';
import { OrderMap, type OrderPin } from '../components/order/OrderMap';
import { readOrderDraft, writeOrderDraft } from '../src/api/itineraryDraft';
import { toItineraryError, type Itinerary, type ItineraryChange, type ItineraryDay, type ItineraryVisit } from '../src/api/itinerary';
import { dayLabel, describeIssue, isOvernight, readableTime, travelLabel } from '../src/data/itineraryView';
import { tripDayOf, tripPeriod } from '../src/data/planList';
import { clearExcluded, readExcluded } from '../src/data/planRequest';
import { planTitle } from '../src/data/planTitle';
import { hasPosition } from '../src/data/position';
import { todayInJapan } from '../src/data/spotHours';
import { routeUrl } from '../src/data/tripView';
import { STALE_MESSAGE, UNKNOWN_MESSAGE, useTrip, type Trip } from '../src/hooks/useTrip';

interface PlanPageProps {
  planId: string;
  onNavigate: (path: string) => void;
}

const dayInQuery = () => Number(new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('day')) || 1;

export const PlanPage: React.FC<PlanPageProps> = ({ planId, onNavigate }) => {
  const trip = useTrip(planId);
  if (!trip.plan || !trip.itinerary) {
    return (
      <div className="mg-main mg-main--reading">
        <PageTitle title="しおり" />
        {trip.loadError ? (
          <div className="mg-stack">
            <Failed message={trip.loadError} onRetry={trip.reload} />
            <a className="mg-link" href="#/plans">マイしおりへ</a>
          </div>
        ) : <Loading label="しおりを読み込んでいます。" />}
      </div>
    );
  }
  return <TripBook key={planId} trip={trip} planId={planId} onNavigate={onNavigate} />;
};

/** 宿と、翌朝の「出発」は組で外す。片方だけ残すと、泊まる場所と出発する場所がずれる */
function overnightPair(days: ItineraryDay[], visit: ItineraryVisit, day: number): ItineraryVisit[] {
  const other = visit.note === '出発' ? day - 1 : day + 1;
  const note = visit.note === '出発' ? '宿泊' : '出発';
  const partner = days.find(d => d.day === other)?.visits
    .find(v => v.category === 'Hotel' && v.note === note && (v.spot_id === visit.spot_id || v.name === visit.name));
  return partner ? [visit, partner] : [visit];
}

const TripBook: React.FC<PlanPageProps & { trip: Trip }> = ({ trip, planId, onNavigate }) => {
  const plan: Plan = trip.plan!;
  const itinerary: Itinerary = trip.itinerary!;
  const { showSuccess } = useToast();
  const [day, setDay] = useState(() => Math.min(Math.max(1, dayInQuery()), plan.days));
  const [openId, setOpenId] = useState('');
  const [dialog, setDialog] = useState<TripDialog | null>(null);
  const [adding, setAdding] = useState<{ clipped?: boolean; category?: string; words?: string } | null>(null);
  const [moving, setMoving] = useState<ItineraryVisit | null>(null);
  const [hotelToRemove, setHotelToRemove] = useState<ItineraryVisit | null>(null);
  const [isDiscarding, setDiscarding] = useState(false);
  const [draftCount, setDraftCount] = useState(() => readOrderDraft(planId).length);
  const [excluded] = useState(() => readExcluded(planId));
  const [problem, setProblem] = useState<{ message: string; retry?: () => void } | null>(null);
  const [isBusy, setBusy] = useState(false);

  useEffect(() => clearExcluded(planId), [planId]);

  // 日が多いと、選んだ日のボタンが横に隠れる
  const daysRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    daysRef.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [day]);

  const chooseDay = (value: number) => {
    setDay(value);
    setOpenId('');
    const [path] = window.location.hash.split('?');
    window.history.replaceState(window.history.state, '', `${path}?day=${value}`);
  };

  const visitsOf = (value: number) => itinerary.days.find(d => d.day === value)?.visits ?? [];
  const visits = visitsOf(day);
  const planSpots = new Map<string, PlanSpot>(plan.spots.map(s => [s.id, s]));
  const placeOf = (visit: ItineraryVisit) => {
    const location = planSpots.get(visit.visit_id)?.spot.location ?? null;
    return hasPosition(location) ? location : null;
  };
  const all = Array.from({ length: plan.days }, (_, i) => i + 1)
    .flatMap(value => visitsOf(value).map(visit => ({ day: value, visit })));
  const pins = all.flatMap(({ day: value, visit }): OrderPin[] => {
    const place = placeOf(visit);
    return place ? [{ number: visit.number, day: value, name: visit.name, lat: place.lat, lng: place.lng }] : [];
  });
  const noPlace = all.filter(({ visit }) => planSpots.has(visit.visit_id) && !placeOf(visit));
  const route = routeUrl(visits.map(placeOf).filter((p): p is NonNullable<typeof p> => !!p));
  const warnings = visits.flatMap(visit =>
    visit.issues.map(issue => describeIssue(visit.name, issue)).filter((text): text is string => !!text));
  const continued = itinerary.days.find(d => d.day === day)?.continued_from;
  const continuedName = all.find(v => v.visit.visit_id === continued?.visit_id)?.visit.name;

  const first = visits[0];
  const isUndecided = !!first?.issues.some(issue => issue.type === 'start_undecided');
  // 始まりが未定の日は、サーバーが仮に置いた時刻から選び始める
  const dayStart = first ? first.start ?? (first as { estimated_start?: string }).estimated_start ?? '09:00' : '09:00';

  const today = tripDayOf(plan, todayInJapan());
  const dayName = dayLabel(day, plan.checkInDate);

  const showFirstUnplaced = () => {
    const target = noPlace[0];
    chooseDay(target.day);
    setOpenId(target.visit.visit_id);
    requestAnimationFrame(() => document.getElementById(`visit-${target.visit.visit_id}`)?.scrollIntoView({ block: 'center' }));
  };

  const undo = async (revision: number, toRevision: number) => {
    const result = await trip.undo(revision, toRevision);
    if (result.ok === false) {
      setProblem({
        message: result.failure.noResponse ? UNKNOWN_MESSAGE : result.failure.message,
        retry: result.failure.noResponse ? () => { setProblem(null); void undo(revision, toRevision); } : undefined,
      });
    } else showSuccess('元に戻しました。');
  };

  const withUndo = (message: string, revision: number, from: number) =>
    showSuccess(message, { action: { label: '元に戻す', onClick: () => { void undo(revision, from); } } });

  const remove = async (targets: ItineraryVisit[]) => {
    if (isBusy) return;
    setBusy(true);
    setProblem(null);
    const changes: ItineraryChange[] = targets.map(v => ({ type: 'remove', visit_id: v.visit_id }));
    const result = await trip.send(changes);
    setBusy(false);
    setHotelToRemove(null);
    if (result.ok === false) {
      setProblem({
        message: result.failure.noResponse ? UNKNOWN_MESSAGE : result.failure.message,
        retry: result.failure.noResponse ? () => { void remove(targets); } : undefined,
      });
      return;
    }
    setOpenId('');
    withUndo(`「${targets[0].name}」を外しました。`, result.revision, result.from);
  };

  const saveTravel = async (visit: ItineraryVisit, mode: string, minutes: number) => {
    setProblem(null);
    try {
      await trip.update({
        spots: [{ id: visit.visit_id, transportMode: mode, transportDuration: minutes }],
        base_revision: itinerary.revision,
      });
      showSuccess('移動を変えました。');
    } catch (error) {
      // この保存の版の食い違いは、詳細が文だけで返るので、状態の番号で見分ける
      const isStale = (error as { status?: number }).status === 409;
      if (!isStale && !toItineraryError(error).noResponse) throw error;
      await trip.reload();
      setProblem({ message: isStale ? STALE_MESSAGE
        : '返事が届きませんでした。最新の内容を読み込みました。移動の時間を確かめてください。' });
    }
  };

  const movingNext = moving ? visits[visits.findIndex(v => v.visit_id === moving.visit_id) + 1] : undefined;
  // 赤いボタンは1つ。続きの知らせがある間は、下の帯を赤にしない
  const primary = draftCount ? 'mg-button' : 'mg-button mg-button--primary';

  return (
    <div className="mg-main">
      <PageTitle title={planTitle(plan)}>
        <button type="button" className="mg-button" aria-haspopup="dialog" aria-label="しおりのメニュー" onClick={() => setDialog('menu')}>…</button>
      </PageTitle>
      <div className="mg-split">
        <div className="mg-stack">
          <p className="mg-note">{plan.area}・{tripPeriod(plan)}・{plan.people}人</p>

          {draftCount > 0 && (
            <Notice kind="plain" action={<>
              <a className="mg-button mg-button--primary" href={`#/plan/${planId}/order`}>続きを開く</a>
              <button type="button" className="mg-button" onClick={() => setDiscarding(true)}>変更を捨てる</button>
            </>}>保存していない変更が{draftCount}件あります。</Notice>
          )}
          {excluded.length > 0 && (
            <Notice kind="yellow">「{excluded.join('」「')}」は入れられませんでした。</Notice>
          )}
          {noPlace.length > 0 && (
            <Notice kind="plain" action={<button type="button" className="mg-button" onClick={showFirstUnplaced}>最初の1件を見る</button>}>
              場所が分からない予定が{noPlace.length}件あります。
            </Notice>
          )}
          {problem && (
            <Notice kind="error" action={problem.retry && (
              <button type="button" className="mg-button" onClick={problem.retry} disabled={isBusy}>もう一度確かめる</button>
            )}>{problem.message}</Notice>
          )}

          {plan.days > 1 && (
            <div ref={daysRef} className="mg-days mg-days-sticky" role="group" aria-label="日の切り替え">
              {Array.from({ length: plan.days }, (_, i) => i + 1).map(value => (
                <button key={value} type="button" aria-pressed={value === day} onClick={() => chooseDay(value)}>
                  {dayLabel(value, plan.checkInDate)}<small>{visitsOf(value).length}件</small>
                </button>
              ))}
            </div>
          )}

          {warnings.length > 0 && (
            <Notice kind="error" action={<a className="mg-link" href={`#/plan/${planId}/order`}>順番を変える</a>}>
              {warnings.map(text => <p key={text}>{text}</p>)}
            </Notice>
          )}

          <h2 className="mg-heading">{dayName}の予定</h2>
          {continued && continuedName && (
            <p className="mg-note">前の日の「{continuedName}」が、{continued.at_least ? '少なくとも' : ''}{readableTime(continued.until)}まで続きます。</p>
          )}

          {first ? (
            <>
              <DayStartEditor planId={planId} day={day} revision={itinerary.revision} startTime={dayStart}
                isUndecided={isUndecided} onChanged={trip.reload} />
              <div className="mg-stack mg-stack--tight">
                {visits.map((visit, i) => (
                  <React.Fragment key={visit.visit_id}>
                    <VisitCard visit={visit} planSpot={planSpots.get(visit.visit_id)} planId={planId}
                      isOpen={openId === visit.visit_id}
                      onToggle={() => setOpenId(openId === visit.visit_id ? '' : visit.visit_id)}
                      onRemove={() => (isOvernight(visit) ? setHotelToRemove(visit) : void remove([visit]))} />
                    {i < visits.length - 1 && visit.travel_to_next && (
                      <button type="button" className="mg-leg" aria-haspopup="dialog" onClick={() => setMoving(visit)}>
                        {travelLabel(visit.travel_to_next)}
                      </button>
                    )}
                  </React.Fragment>
                ))}
              </div>
              {today && <button type="button" className="mg-button" onClick={() => setAdding({})}><Icon name="plus" />予定を足す</button>}
            </>
          ) : (
            <div className="mg-stack">
              <p className="mg-bubble">この日は、まだ何も決まっていません。</p>
              <p>のんびりする日として、空けておいてもかまいません。</p>
              <div className="mg-inline">
                {today && <button type="button" className="mg-button" onClick={() => setAdding({})}><Icon name="plus" />予定を足す</button>}
                <button type="button" className="mg-button" onClick={() => setAdding({ clipped: true })}>マイスポットから選ぶ</button>
              </div>
            </div>
          )}
        </div>

        <div className="mg-stack mg-aside">
          <div className="st-manga"><OrderMap pins={pins} focusDays={[day]} missing={all.length - pins.length} isProposal={false} /></div>
          {route && (
            <>
              <a className="mg-button" href={route.url} target="_blank" rel="noopener noreferrer">
                Googleマップで道順を見る<Icon name="external" />
              </a>
              {route.cut && <p className="mg-note">道順は、この日の最初の10か所です。</p>}
            </>
          )}
          <HotelSearch plan={plan} day={day} onAddHotel={words => setAdding({ category: 'Hotel', words })} />
          <OpenDataCredit spots={plan.spots.map(s => s.spot)} />
        </div>
      </div>

      <div className="mg-bar">
        <a className="mg-button" href={`#/plan/${planId}/order`}>順番を変える</a>
        {today
          ? <a className={primary} href={`#/plan/${planId}/today`}>今日の予定を見る</a>
          : <button type="button" className={primary} onClick={() => setAdding({})}>予定を足す</button>}
      </div>

      <TripMenu plan={plan} days={itinerary.days} dialog={dialog} onOpen={setDialog} update={trip.update}
        onDeleted={() => {
          // 待っている間にほかの画面へ移った人は、連れ戻さず、知らせるだけにする
          showSuccess('しおりを消しました。');
          if (window.location.hash.startsWith(`#/plan/${planId}`)) onNavigate('/plans');
        }} />
      {adding && (
        <AddSpotsSheet trip={trip} day={day} dayName={dayName} clippedOnly={adding.clipped} category={adding.category} words={adding.words}
          onClose={() => setAdding(null)}
          onDone={(count, from, revision) => withUndo(`${dayName}に${count}件足しました。`, revision, from)} />
      )}
      {moving && movingNext && (
        <MoveSheet visit={moving} nextName={movingNext.name} onClose={() => setMoving(null)}
          onSave={(mode, minutes) => saveTravel(moving, mode, minutes)} />
      )}
      <ConfirmSheet isOpen={!!hotelToRemove} title={`「${hotelToRemove?.name}」を外しますか？`} confirmLabel="外す" busyLabel="外しています"
        danger isBusy={isBusy} onClose={() => setHotelToRemove(null)}
        onConfirm={() => void remove(overnightPair(itinerary.days, hotelToRemove!, day))}>
        <p>この宿の泊まりと、翌朝の出発を外します。</p>
      </ConfirmSheet>
      <ConfirmSheet isOpen={isDiscarding} title="保存していない変更を捨てますか？" confirmLabel="捨てる" busyLabel="捨てています"
        danger onClose={() => setDiscarding(false)}
        onConfirm={() => { writeOrderDraft(planId, []); setDraftCount(0); setDiscarding(false); }}>
        <p>順番と過ごし方の、保存していない{draftCount}件がなくなります。</p>
      </ConfirmSheet>
    </div>
  );
};
