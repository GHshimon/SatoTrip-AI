/** 当日の画面（設計 07-1）。大きく、少なく。時刻はサーバーの値を出すだけ */
import React, { useCallback, useEffect, useState } from 'react';
import type { Plan, PlanSpot } from '../types';
import type { Itinerary, ItineraryVisit } from '../src/api/itinerary';
import { errorText } from '../src/data/errorText';
import { dayLabel, describeIssue, overnightLabel, readableTime, startLabel, travelLabel } from '../src/data/itineraryView';
import { telHref } from '../src/data/spotLinks';
import { planTitle } from '../src/data/planTitle';
import { hasPosition } from '../src/data/position';
import { japanNow, todayView } from '../src/data/today';
import { readTripCache, saveTripCache } from '../src/data/tripCache';
import { routeUrl, searchUrl } from '../src/data/tripView';
import * as planApi from '../src/api/plans';
import { readTrip } from '../src/hooks/useTrip';
import { OpenDataCredit, useCurrentOpenDataSpot } from '../components/OpenDataInfo';
import { Failed } from '../components/manga/Failed';
import { Icon } from '../components/manga/Icon';
import { Loading } from '../components/manga/Loading';
import { Notice } from '../components/manga/Notice';
import { PageTitle } from '../components/manga/PageTitle';
import { SpotFacts } from '../components/manga/SpotFacts';
import { TripMenu, type TripDialog } from '../components/manga/TripMenu';

interface Loaded { plan: Plan; itinerary: Itinerary; /** 写しを出しているときだけ、読んだ時刻 */ cachedAt?: string }

const fromCache = (planId: string): Loaded | null => {
  const saved = readTripCache(planId);
  return saved && { plan: saved.plan, itinerary: saved.itinerary, cachedAt: saved.readAt };
};

/** もう見られないしおり。ほかの失敗では、最後に読んだ内容を出しておく */
const isGone = (status: unknown) => [401, 403, 404].includes(status as number);

/** 読んだ時刻。今日でなければ日付も付ける */
const readAtLabel = (iso: string, now: Date) => {
  const at = new Date(iso);
  const { date } = japanNow(at);
  return date === japanNow(now).date ? clock(at) : `${dayLabel(1, date)} ${clock(at)}`;
};

const clock = (date: Date) => {
  const { minutes } = japanNow(date);
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;
};

/** 1分ごとと、画面に戻ったときに見直す */
function useNow(onReturn: () => void) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = () => setNow(new Date());
    const back = () => { if (document.visibilityState === 'visible') { tick(); onReturn(); } };
    const timer = setInterval(tick, 60_000);
    document.addEventListener('visibilitychange', back);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', back); };
  }, [onReturn]);
  return now;
}

export const TodayPage: React.FC<{ planId: string }> = ({ planId }) => {
  // サーバーが起きるまで1分ほどかかる。外で待たせないよう、写しを先に出してから確かめる
  const [data, setData] = useState<Loaded | null>(() => fromCache(planId));
  const [isChecking, setChecking] = useState(false);
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState<TripDialog | null>(null);

  const load = useCallback(() => {
    setError('');
    setChecking(true);
    return readTrip(planId)
      .then(read => {
        setData(read);
        saveTripCache({ planId, readAt: new Date().toISOString(), ...read });
      })
      .catch(e => {
        const saved = isGone(e?.status) ? null : fromCache(planId);
        setData(saved);
        if (!saved) setError(errorText(e, 'しおりを読み込めませんでした。'));
      })
      .finally(() => setChecking(false));
  }, [planId]);
  useEffect(() => { void load(); }, [load]);
  const now = useNow(load);

  if (!data) {
    return (
      <div className="mg-main mg-main--reading">
        <PageTitle title="今日の予定" />
        {error ? <Failed message={error} onRetry={load} /> : <Loading label="しおりを読み込んでいます。" />}
      </div>
    );
  }

  const { plan, itinerary, cachedAt }: Loaded = data;
  const view = todayView(itinerary.days, plan.days, plan.checkInDate, now);
  const planSpots = new Map<string, PlanSpot>(plan.spots.map(s => [s.id, s]));
  const toPlan = <a className="mg-button mg-button--primary" href={`#/plan/${planId}`}>しおりを見る</a>;

  return (
    <div className="mg-main mg-main--reading">
      <PageTitle title="今日の予定" />
      <div className="mg-stack">
        <p className="mg-note">{planTitle(plan)}</p>
        {cachedAt && (
          <Notice kind="plain" action={!isChecking && <button type="button" className="mg-button" onClick={() => void load()}>もう一度読み込む</button>}>
            {readAtLabel(cachedAt, now)}に読み込んだ内容です。{isChecking ? '最新の内容を確かめています。' : 'サーバーにつながりませんでした。'}
          </Notice>
        )}

        {view.state === 'undated' && (
          <>
            <p className="mg-bubble">初日を決めると、当日の予定がここに出ます。</p>
            <button type="button" className="mg-button mg-button--primary" disabled={!!cachedAt} onClick={() => setDialog('date')}>
              初日を決める
            </button>
          </>
        )}
        {view.state === 'before' && (
          <>
            <p className="mg-number mg-number--big">あと{view.daysLeft}日</p>
            {view.first && <p>1日目の最初の予定は {startLabel(view.first)}「{view.first.name}」です。</p>}
            {toPlan}
          </>
        )}
        {view.state === 'after' && (
          <>
            <p className="mg-bubble">おつかれさまでした。</p>
            {toPlan}
          </>
        )}
        {view.state === 'during' && (
          <>
            <div className="mg-inline mg-inline--between">
              <h2 className="mg-heading">{dayLabel(view.day, plan.checkInDate)}（{weekday(plan.checkInDate!, view.day)}）{view.day}日目</h2>
              <p className="mg-number mg-number--big">{clock(now)}</p>
            </div>
            {view.current && <p>今は「{view.current.name}」（{readableTime(view.current.end!)}まで）</p>}
            {view.passed && <p>{readableTime(view.passed.start!)}の予定でした「{view.passed.name}」</p>}
            {view.unknown.map(visit => <p key={visit.visit_id}>時刻は{startLabel(visit)}「{visit.name}」</p>)}
            {view.next ? (
              <NextKoma visit={view.next} planSpot={planSpots.get(view.next.visit_id)}
                previous={itinerary.days.find(d => d.day === view.day)?.visits.find((_, i, list) => list[i + 1] === view.next)} />
            ) : !view.current && !view.passed && (
              <>
                <p className="mg-bubble">
                  {itinerary.days.find(d => d.day === view.day)?.visits.length ? '今日の予定は、これで全部です。' : '今日は、予定を決めていません。'}
                </p>
                {view.tomorrow && <p>明日の最初は {startLabel(view.tomorrow)}「{view.tomorrow.name}」です。</p>}
              </>
            )}
            {view.rest.length > 0 && (
              <section className="mg-section">
                <h2 className="mg-heading">このあと</h2>
                <ul className="mg-facts">
                  {view.rest.map(visit => (
                    <li key={visit.visit_id}><span className="mg-number">{startLabel(visit)}</span> {visit.name}{overnightLabel(visit) && `（${overnightLabel(visit)}）`}</li>
                  ))}
                </ul>
              </section>
            )}
            <a className="mg-link" href={`#/plan/${planId}?day=${view.day}`}>今日の予定を全部見る</a>
          </>
        )}
        <OpenDataCredit spots={plan.spots.map(s => s.spot)} />
      </div>
      <TripMenu plan={plan} days={itinerary.days} dialog={dialog} onOpen={setDialog}
        update={async change => { await planApi.updatePlan(planId, change); await load(); }} onDeleted={() => {}} />
    </div>
  );
};

const weekday = (firstDate: string, day: number) =>
  '日月火水木金土'[new Date(Date.parse(`${firstDate}T00:00:00Z`) + (day - 1) * 86_400_000).getUTCDay()];

function NextKoma({ visit, planSpot, previous }: { visit: ItineraryVisit; planSpot?: PlanSpot; previous?: ItineraryVisit }) {
  const location = planSpot?.spot.location ?? null;
  const route = hasPosition(location) ? routeUrl([location]) : null;
  const warnings = visit.issues.map(issue => describeIssue(visit.name, issue)).filter((text): text is string => !!text);
  return (
    <section className="mg-koma">
      <p className="mg-number mg-number--big">{visit.start ? `次は ${readableTime(visit.start)}` : `次の予定（時刻は${startLabel(visit)}）`}</p>
      <p className="mg-koma-name">{visit.name}</p>
      {overnightLabel(visit) && <p>{overnightLabel(visit)}</p>}
      {previous?.travel_to_next && <p>{travelLabel(previous.travel_to_next)}</p>}
      {warnings.map(text => <p key={text} className="mg-warning">{text}</p>)}
      {route && (
        <a className="mg-button mg-button--primary mg-button--large" href={route.url} target="_blank" rel="noopener noreferrer">
          Googleマップで道順を見る<Icon name="external" />
        </a>
      )}
      {planSpot && <KomaFacts planSpot={planSpot} hasPlace={!!route} />}
    </section>
  );
}

function KomaFacts({ planSpot, hasPlace }: { planSpot: PlanSpot; hasPlace: boolean }) {
  const spot = useCurrentOpenDataSpot(planSpot.spot);
  return (
    <>
      <dl className="mg-facts">
        {spot.address && <div><dt>住所</dt><dd>{spot.address}</dd></div>}
        {telHref(spot.phone) && <div><dt>電話</dt><dd><a className="mg-link" href={telHref(spot.phone)!}>{spot.phone}</a></dd></div>}
      </dl>
      {!hasPlace && spot.address && (
        <a className="mg-link" href={searchUrl(spot.address)} target="_blank" rel="noopener noreferrer">Googleマップで住所を探す</a>
      )}
      <SpotFacts spot={spot} />
    </>
  );
}
