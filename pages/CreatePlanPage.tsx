import React, { useEffect, useRef, useState } from 'react';
import type { PlanRequest, Spot } from '../types';
import { AppConfig } from '../config';
import * as planApi from '../src/api/plans';
import * as spotApi from '../src/api/spots';
import { warmupBackend } from '../src/api/health';
import { useAuth } from '../src/contexts/AuthContext';
import { useToast } from '../components/Toast';
import { AreaPicker, PickedSpots } from '../components/AreaPicker';
import CategoryGlyph from '../components/design/CategoryGlyph';
import WeavingLoader from '../components/design/WeavingLoader';
import { ConfirmSheet } from '../components/manga/ConfirmSheet';
import { Failed } from '../components/manga/Failed';
import { LoginSheet } from '../components/manga/LoginSheet';
import { Notice } from '../components/manga/Notice';
import { PageTitle } from '../components/manga/PageTitle';
import { Stepper } from '../components/manga/Stepper';
import { areasOfSpots, DEFAULT_PLAN_REQUEST, openCreateState } from '../src/data/createDraft';
import { joinAreas } from '../src/data/prefectures';
import {
  BUDGETS, TRANSPORTS, buildPlanRequest, guestsOf, missingSpots, passExcluded, periodLabel,
  PlanFailure, planFailure, summaryLine, transportLabel, transportOf,
} from '../src/data/planRequest';
import { todayInJapan } from '../src/data/spotHours';
import { CATEGORY_TOKENS, HobbyCategory } from '../src/design/tokens';

// 入力途中のフォームを自動保存するキー（重複入力を防ぐ・UX確定事項）
const CREATE_DRAFT_KEY = 'satotrip_create_draft_v1';

/** 表紙の趣味カードから来たときは、その趣味を選択済みにする */
const withHobby = (request: PlanRequest): PlanRequest => {
  const hobby = new URLSearchParams(window.location.hash.split('?')[1]).get('hobby');
  const label = CATEGORY_TOKENS[hobby as HobbyCategory]?.label;
  return label && !request.themes.includes(label) ? { ...request, themes: [...request.themes, label] } : request;
};

interface ChoiceProps<T> {
  label: string;
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
}

/** 横に並べて1つ選ぶ */
function Choice<T extends string | boolean>({ label, options, value, onChange }: ChoiceProps<T>) {
  return (
    <div className="mg-field" role="group" aria-label={label}>
      <span className="mg-label" aria-hidden="true">{label}</span>
      {/* 4つより多いと、幅をそろえたときに名前が折り返す */}
      <div className={options.length > 3 ? 'mg-chips' : 'mg-chips mg-chips--even'}>
        {options.map(option => (
          <button key={String(option.value)} type="button" className="mg-chip" aria-pressed={option.value === value} onClick={() => onChange(option.value)}>
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** 作っているあいだの画面。進み具合は分からないので出さない */
const Generating: React.FC<{ summary: string[] }> = ({ summary }) => {
  const [isLong, setIsLong] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setIsLong(true), 60_000);
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    document.querySelector<HTMLElement>('[data-manga-route-title]')?.focus();
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('beforeunload', warn);
    };
  }, []);

  return (
    <div className="mg-main mg-main--form">
      <PageTitle title="プランを作っています" />
      <div className="mg-stack mg-center">
        <WeavingLoader size={220} />
        <div className="mg-heading">{summary.map(line => <p key={line}>{line}</p>)}</div>
        <div aria-live="polite">
          {isLong ? <p>まだ作っています。画面を閉じずにお待ちください。</p> : (
            <>
              <p>1分から3分ほどかかります。</p>
              <p>できあがると、この画面がしおりに変わります。</p>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export const CreatePlanPage: React.FC<{ onNavigate: (path: string) => void }> = ({ onNavigate }) => {
  const { isAuthenticated, isLoading, isUnreachable } = useAuth();
  const { showSuccess, showError } = useToast();
  // 下書き、選んだスポット、表紙の趣味(?hobby=)を引き継いで始める。「もう一度入力し直す」ことが起きないようにする
  const [initial] = useState(() => openCreateState(
    localStorage.getItem(CREATE_DRAFT_KEY), localStorage.getItem(AppConfig.STORAGE_KEYS.PENDING_SPOTS)
  ));
  const [request, setRequest] = useState<PlanRequest>(() => withHobby(initial.request));
  const [pendingSpots, setPendingSpots] = useState<Spot[]>(initial.spots);
  const [previousAreas, setPreviousAreas] = useState(initial.previousAreas);
  const [draftRestored, setDraftRestored] = useState(initial.restored);
  const [registered, setRegistered] = useState<Record<string, number> | null>(null);

  const [isGenerating, setIsGenerating] = useState(false);
  const [failure, setFailure] = useState<PlanFailure | null>(null);
  const [areaError, setAreaError] = useState<string | null>(null);
  const [dateError, setDateError] = useState<string | null>(null);
  const [isResetOpen, setIsResetOpen] = useState(false);
  const [isLoginOpen, setIsLoginOpen] = useState(false);

  const areaRef = useRef<HTMLHeadingElement>(null);
  const dateRef = useRef<HTMLInputElement>(null);
  const failureRef = useRef<HTMLDivElement>(null);
  const isMounted = useRef(true);

  // 作成画面を開いた時点でバックエンドを起こしておく（コールドスタート対策）。
  // ユーザーが入力している間に起動が完了し、送信時は生成だけを待てばよい。
  useEffect(() => {
    isMounted.current = true;
    warmupBackend();
    // 取れなくても作れる。県ごとの件数と「準備中」を出さないだけにする
    spotApi.getPrefectureCounts().then(setRegistered).catch(() => {});
    return () => { isMounted.current = false; };
  }, []);

  // 入力のたびに下書きを保存（生成成功時とリセット時に破棄）
  useEffect(() => {
    try {
      localStorage.setItem(CREATE_DRAFT_KEY, JSON.stringify({ request, spotIds: pendingSpots.map(s => s.id) }));
    } catch { /* ストレージ不可でも入力は継続できる */ }
  }, [request, pendingSpots]);

  useEffect(() => {
    if (failure && !isGenerating) failureRef.current?.focus();
  }, [failure, isGenerating]);

  const update = (changes: Partial<PlanRequest>) => setRequest(prev => ({ ...prev, ...changes }));

  const resetForm = () => {
    setRequest({ ...DEFAULT_PLAN_REQUEST, areas: areasOfSpots(pendingSpots) });
    setPreviousAreas([]);
    setDraftRestored(false);
    setFailure(null);
    setAreaError(null);
    setDateError(null);
    setIsResetOpen(false);
  };

  const removeSpots = (ids: string[]) => {
    const rest = pendingSpots.filter(spot => !ids.includes(spot.id));
    setPendingSpots(rest);
    try {
      localStorage.setItem(AppConfig.STORAGE_KEYS.PENDING_SPOTS, JSON.stringify(rest));
    } catch { /* 同上 */ }
    return rest;
  };

  const goToArea = () => {
    areaRef.current?.scrollIntoView({ block: 'start' });
    areaRef.current?.focus({ preventScroll: true });
  };

  // 登録スポットが1つも無い県だけでは作れない（サーバーが必ず断る）
  const hasCandidates = !registered || pendingSpots.length > 0 || request.areas.some(area => registered[area] > 0);
  const today = todayInJapan();

  const generate = async (spots: Spot[]) => {
    setFailure(null);
    setIsGenerating(true);
    try {
      const plan = await planApi.generatePlan(buildPlanRequest(request, spots));
      // 生成に成功したので下書きと選んだスポットを破棄する
      localStorage.removeItem(CREATE_DRAFT_KEY);
      localStorage.removeItem(AppConfig.STORAGE_KEYS.PENDING_SPOTS);
      const missing = missingSpots(plan, spots);
      if (missing.length) passExcluded(plan.id, missing.map(s => s.name));
      const open = () => onNavigate(`/plan/${plan.id}`);
      // 待たずにほかの画面へ移った人は、連れ戻さずに知らせる
      if (isMounted.current) open();
      else showSuccess('プランができました。', { duration: 0, action: { label: 'しおりを開く', onClick: open } });
    } catch (error) {
      console.error('AI Generation Error', error);
      const reason = planFailure(error, spots);
      if (!isMounted.current) {
        showError(reason.message, { action: { label: 'プランを作る画面へ', onClick: () => onNavigate('/create') } });
        return;
      }
      setFailure(reason);
      setIsGenerating(false);
    }
  };

  const submit = () => {
    const noArea = request.areas.length === 0;
    const areaMessage = noArea ? '行き先の都道府県を選んでください。'
      : !hasCandidates ? `${request.areas.join('と')}には、まだスポットがありません。スポットのある県も選んでください。`
        : null;
    const dateMessage = request.checkInDate && request.checkInDate < today ? '過ぎた日です。今日か、これからの日を選ぶか、空にしてください。' : null;
    setAreaError(areaMessage);
    setDateError(dateMessage);
    if (areaMessage) return goToArea();
    if (dateMessage) return dateRef.current?.focus();
    // つながらないだけの人と、まだ確かめている途中（ログインの情報はある）の人には、ログインを求めない。
    // サーバーが起きるまで1分ほどかかることがあるので、ボタンは止めずに送る
    if (!isAuthenticated && !isUnreachable && !isLoading) return setIsLoginOpen(true);
    generate(pendingSpots);
  };

  const guests = guestsOf(request);

  if (isGenerating) {
    const period = periodLabel(request.checkInDate, request.days);
    return <Generating summary={[joinAreas(request.areas), ...period.split('、'), `${guests}人・${transportLabel(request)}`]} />;
  }

  return (
    <div className="mg-main mg-main--form">
      <PageTitle title="プランを作る" />
      <div className="mg-stack">
        {failure && (
          <div ref={failureRef} tabIndex={-1}>
            <Failed message={failure.message}>
              {failure.kind === 'noReply' && (
                <>
                  <button type="button" className="mg-button" onClick={() => onNavigate('/plans')}>マイしおりを見る</button>
                  <button type="button" className="mg-button" onClick={submit}>同じ条件でもう一度作る</button>
                </>
              )}
              {failure.kind === 'spots' && (
                <button type="button" className="mg-button" onClick={() => generate(removeSpots(pendingSpots.map(s => s.id)))}>外して作る</button>
              )}
              {failure.kind === 'noSpots' && (
                <button type="button" className="mg-button" onClick={() => { setFailure(null); goToArea(); }}>行き先を変える</button>
              )}
              {failure.kind === 'other' && <button type="button" className="mg-button" onClick={submit}>同じ条件でもう一度作る</button>}
            </Failed>
          </div>
        )}

        {draftRestored && (
          <Notice kind="plain" action={<button type="button" className="mg-link" onClick={() => setIsResetOpen(true)}>はじめから入力する</button>}>
            前の入力の続きです。
          </Notice>
        )}

        <section className="mg-section" aria-labelledby="create-area">
          <h2 id="create-area" ref={areaRef} tabIndex={-1} className="mg-heading">行き先</h2>
          {areaError && (request.areas.length === 0 || !hasCandidates) && <Notice kind="error">{areaError}</Notice>}
          <PickedSpots spots={pendingSpots} onRemove={removeSpots} />
          <AreaPicker
            areas={request.areas}
            onChange={areas => update({ areas })}
            spots={pendingSpots}
            onRemoveSpots={removeSpots}
            registered={registered}
            previousAreas={previousAreas}
          />
          <div className="mg-field">
            <label htmlFor="create-town">とくに行きたい町（なくてもよい）</label>
            <input
              id="create-town"
              className="mg-input"
              type="text"
              maxLength={50}
              placeholder="例: 霧島市"
              aria-describedby="create-town-hint"
              value={request.town}
              onChange={e => update({ town: e.target.value })}
            />
            <p id="create-town-hint" className="mg-note">その町のスポットを先に選びます。</p>
          </div>
        </section>

        <section className="mg-section" aria-labelledby="create-date">
          <h2 id="create-date" className="mg-heading">日程</h2>
          <div className="mg-field">
            <label htmlFor="create-first-day">初日</label>
            <input
              id="create-first-day"
              ref={dateRef}
              className="mg-input"
              type="date"
              min={today}
              aria-invalid={!!dateError}
              aria-describedby="create-first-day-hint"
              value={request.checkInDate || ''}
              onChange={e => { setDateError(null); update({ checkInDate: e.target.value || undefined }); }}
            />
            {dateError && <p className="mg-error" role="alert">{dateError}</p>}
            <p id="create-first-day-hint" className="mg-note">決まっていなければ、空のままで作れます。</p>
          </div>
          <div className="mg-inline mg-inline--between">
            <strong>日数</strong>
            <Stepper label="日数" value={request.days} min={1} max={7} unit="日" onChange={days => update({ days })} />
          </div>
          <p aria-live="polite">{periodLabel(request.checkInDate, request.days)}</p>
        </section>

        <section className="mg-section" aria-labelledby="create-conditions">
          <h2 id="create-conditions" className="mg-heading">条件</h2>
          <div className="mg-inline mg-inline--between">
            <strong>人数</strong>
            <Stepper label="人数" value={guests} min={1} max={20} unit="人" onChange={numGuests => update({ numGuests })} />
          </div>
          <Choice label="主な移動手段" value={transportOf(request)} onChange={transportation => update({ transportation })}
            options={TRANSPORTS.map(mode => ({ value: mode, label: mode }))} />
          <Choice label="予算" value={request.budget} onChange={budget => update({ budget })}
            options={BUDGETS.map(b => ({ value: b.id, label: b.label }))} />
          <div className="mg-field" role="group" aria-label="楽しみたいこと">
            <span className="mg-label" aria-hidden="true">楽しみたいこと</span>
            <div className="mg-chips">
              {(Object.keys(CATEGORY_TOKENS) as HobbyCategory[]).map(key => {
                const { label } = CATEGORY_TOKENS[key];
                const selected = request.themes.includes(label);
                return (
                  <button key={key} type="button" className="mg-chip" aria-pressed={selected}
                    onClick={() => update({ themes: selected ? request.themes.filter(t => t !== label) : [...request.themes, label] })}>
                    <CategoryGlyph category={key} size={20} strokeWidth={4} />
                    {label}
                  </button>
                );
              })}
            </div>
            {request.themes.length === 0 && <p className="mg-note">選ばなければ、いろいろな種類から提案します。</p>}
          </div>
          {request.days > 1 && (
            <Choice label="宿" value={request.includeHotels ?? true} onChange={includeHotels => update({ includeHotels })}
              options={[{ value: true, label: '宿も提案してほしい' }, { value: false, label: '自分で決める' }]} />
          )}
        </section>

        <div className="mg-bar">
          <p>{summaryLine(request)}</p>
          <button type="button" className="mg-button mg-button--primary mg-button--large mg-bar-wide" onClick={submit}>
            プランを作る
          </button>
        </div>
      </div>

      <ConfirmSheet isOpen={isResetOpen} title="はじめから入力しますか" confirmLabel="はじめから入力する" busyLabel="戻しています"
        onConfirm={resetForm} onClose={() => setIsResetOpen(false)}>
        <p>日程と条件を、はじめの状態に戻します。選んだスポットは残り、行き先は選んだスポットの県になります。</p>
      </ConfirmSheet>
      <LoginSheet isOpen={isLoginOpen} title="プランを作るには" reason="ログインすると、プランを作れます。入力した内容は残ります。"
        onClose={() => setIsLoginOpen(false)} />
    </div>
  );
};
