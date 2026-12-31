import React, { useEffect, useRef, useState } from 'react';
import {
  MAX_CHANGES, toItineraryError, type Activity, type ItineraryDay, type ItineraryError, type ItineraryVisit, type SetStayChange,
} from '../src/api/itinerary';
import type { ItineraryDraft } from '../src/hooks/useItineraryDraft';
import {
  dayLabel, findVisit, isOvernight, readableTime, stayEffect, stayKey, stayLabel, startLabel, totalLabel, travelLabel,
} from '../src/data/itineraryView';
import type { Plan } from '../types';
import { SpotGlyph } from '../components/design/SpotGlyph';
import { ActivityForm } from '../components/order/ActivityForm';
import { ActivityGlyph } from '../components/order/ActivityGlyph';
import { DraftFrame } from '../components/order/DraftFrame';
import { stayButtonId } from './PlanOrder';

interface PlanStayProps {
  draft: ItineraryDraft;
  plan: Plan;
  visitId: string;
  onSelectDay: (day: number) => void;
  focusAfterRender: React.RefObject<string | null>;
  onNavigate: (path: string) => void;
}

/** 過ごし方・滞在の画面（設計 04-3） */
export const PlanStay: React.FC<PlanStayProps> = props => {
  const { draft, visitId, onNavigate } = props;
  const found = findVisit(draft.days, visitId);
  const key = found ? `${visitId} ${stayKey(found.visit)}` : visitId;
  // 開いている間に、この予定の過ごし方がほかの画面で変わったら、最新の内容から選び直してもらう
  const opened = useRef({ visitId, key });
  if (opened.current.visitId !== visitId) opened.current = { visitId, key };

  useEffect(() => window.scrollTo(0, 0), [visitId]);

  if (!found || isOvernight(found.visit)) {
    return (
      <main className="st-manga order-page order-page--message">
        <h1>過ごし方</h1>
        <p role="status">{found ? '泊まる宿の滞在時間は、ここでは変えられません。' : 'この予定は、今の旅程に見つかりません。'}</p>
        <button type="button" className="order-button" onClick={() => onNavigate(`/plan/${draft.planId}/order`)}>順番の画面へ</button>
      </main>
    );
  }
  return <StayEditor key={key} {...props} visit={found.visit} day={found.day} 
    wasOvertaken={!!opened.current.key && opened.current.key !== key} onApply={() => { opened.current.key = ''; }} />;
};

/** 過ごし方を1つも選んでいないときの、滞在時間の決め方 */
type TimeChoice = 'keep' | 'minutes' | 'undecided';
type Choice = Activity & { selected: boolean };

/** 最初から見せる数。7つ目からは「ほかの過ごし方」に入れる */
const FIRST_CHOICES = 6;
const MAX_ACTIVITIES = 20;
const ADD_BUTTON = 'stay-add';

const StayEditor: React.FC<PlanStayProps & { visit: ItineraryVisit; day: number; wasOvertaken: boolean; onApply: () => void }> = ({
  draft, plan, visit, day, wasOvertaken, onApply, onSelectDay, focusAfterRender, onNavigate,
}) => {
  const [choices, setChoices] = useState<Choice[]>(() => visit.activities.map(a => ({ ...a, selected: true })));
  const [time, setTime] = useState<TimeChoice>(visit.stay_confirmed ? 'keep' : 'undecided');
  const [minutes, setMinutes] = useState('');
  const [isTouched, setIsTouched] = useState(false);
  // 書いている途中の過ごし方。index が null なら新しく足す
  const [form, setForm] = useState<{ index: number | null } | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [result, setResult] = useState<{ key: string; days: ItineraryDay[] } | null>(null);
  const [failure, setFailure] = useState<{ key: string; error: ItineraryError } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [isLeaving, setIsLeaving] = useState(false);
  const effectHeading = useRef<HTMLHeadingElement>(null);

  const selected = choices.filter(c => c.selected).map(({ name, minutes: length }): Activity => ({ name, minutes: length }));
  const typed = /^\d+$/.test(minutes) ? Number(minutes) : NaN;
  const isTypedValid = typed >= 5 && typed <= 720;

  /** 選んだ内容を、旅程の変更にしたもの。まだ送れなければ null */
  const change: SetStayChange | null = selected.length > 0 ? { type: 'set_stay', visit_id: visit.visit_id, activities: selected }
    : time === 'keep' ? { type: 'set_stay', visit_id: visit.visit_id, activities: [] }
    : time === 'undecided' ? { type: 'set_stay', visit_id: visit.visit_id, activities: [], undecided: true }
    : isTypedValid ? { type: 'set_stay', visit_id: visit.visit_id, activities: [], minutes: typed }
    : null;
  // プランの編集モードで滞在だけを変えると、過ごし方の合計と合わないことがある。選び直したら合計にする
  const isMismatched = visit.stay_confirmed && visit.activities.length > 0 && totalLabel(visit.activities) !== stayLabel(visit);
  const isChanged = selected.length > 0
    ? JSON.stringify(selected) !== JSON.stringify(visit.activities.map(a => ({ name: a.name, minutes: a.minutes })))
      || (isTouched && isMismatched)
    : visit.activities.length > 0 || time !== (visit.stay_confirmed ? 'keep' : 'undecided');

  const key = JSON.stringify([draft.version, change]);
  const after = !isChanged ? draft.days : result?.key === key ? result.days : null;
  const error = isChanged && failure?.key === key ? failure.error : null;

  // 選ぶたびに、このあとの予定がどう変わるかを計算してもらう（保存はしない）
  useEffect(() => {
    if (!isChanged || !change) return;
    let ignore = false;
    setFailure(null);
    const timer = setTimeout(() => {
      draft.preview(change)
        .then(days => { if (!ignore) setResult({ key, days }); })
        .catch(e => { if (!ignore) setFailure({ key, error: toItineraryError(e) }); });
    }, 250);
    return () => { ignore = true; clearTimeout(timer); };
  }, [key, isChanged, attempt]);

  // 閉じると、選んだ内容は消える
  useEffect(() => {
    if (!isChanged) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [isChanged]);

  useEffect(() => {
    const target = focusAfterRender.current && document.getElementById(focusAfterRender.current);
    if (!target) return;
    target.focus();
    focusAfterRender.current = null;
  });

  const labelOf = (value: number) => dayLabel(value, plan.checkInDate);

  const leave = () => {
    onSelectDay(day);
    focusAfterRender.current = stayButtonId(visit.visit_id);
    onNavigate(`/plan/${draft.planId}/order`);
  };

  const apply = () => {
    if (!change || !after) return;
    onApply();
    draft.apply(change, after, `「${visit.name}」の滞在を変えました（${stayLabel(findVisit(after, visit.visit_id)!.visit)}）。まだ保存していません。`);
    leave();
  };

  const choose = (next: Choice[]) => {
    setChoices(next);
    setIsTouched(true);
  };

  const submitForm = (activity: Activity) => {
    const index = form!.index;
    choose(index === null
      ? [...choices, { ...activity, selected: true }]
      : choices.map((choice, i) => (i === index ? { ...activity, selected: choice.selected } : choice)));
    if (index === null && choices.length >= FIRST_CHOICES) setShowAll(true);
    closeForm();
  };

  const closeForm = () => {
    setForm(null);
    focusAfterRender.current = ADD_BUTTON;
  };

  const visible = showAll ? choices : choices.slice(0, FIRST_CHOICES);
  const hidden = choices.slice(visible.length);
  const hiddenSelected = hidden.filter(c => c.selected);

  const now = after && findVisit(after, visit.visit_id)!.visit;
  const effect = after && stayEffect(draft.days, after, visit.visit_id);
  const stay = selected.length > 0 && isChanged ? totalLabel(selected)
    : now ? stayLabel(now)
    : time === 'minutes' && isTypedValid ? `${typed}分` : stayLabel(visit);
  const isStayChanged = stay !== stayLabel(visit);

  return (
    <DraftFrame title="過ごし方" draft={draft} backLabel="順番の画面に戻る" canSave={!isChanged}
      status={`${labelOf(day)}・${isChanged ? '反映していない変更あり' : draft.statusLabel}`}
      onBack={() => (isChanged ? setIsLeaving(true) : leave())}
      alert={isLeaving && (
        <div role="alertdialog" aria-labelledby="stay-leave" className="order-alert">
          <p id="stay-leave">旅程に反映していない変更があります。戻ると消えます。</p>
          <div className="order-actions">
            <button type="button" className="order-button" autoFocus onClick={() => setIsLeaving(false)}>編集を続ける</button>
            <button type="button" className="order-button" onClick={leave}>反映せずに戻る</button>
          </div>
        </div>
      )}>
      {(wasOvertaken || draft.notice) && (
        <p role="status" className="stay-notice">
          {draft.notice}{wasOvertaken && 'この予定の過ごし方が変わっていたため、最新の内容を出しています。'}
        </p>
      )}

      <div className="stay-place">
        <SpotGlyph category={visit.category} className="order-glyph" />
        <span className="order-number">{visit.number}</span>
        <h2>{visit.name}</h2>
        <p>{visit.start ? <><strong>{startLabel(visit)}</strong>から</> : `始まりは${startLabel(visit)}`}</p>
      </div>

      <div className="stay-columns">
        <section aria-labelledby="stay-question">
          <h3 id="stay-question">ここでどう過ごす？ <span className="order-tag">自分の予定</span></h3>
          <p className="stay-hint">
            {choices.length > 0 ? '選んだものの合計が、滞在時間になります。'
              : 'この場所でできることの情報は、まだありません。することを書くか、滞在時間だけを決めてください。'}
          </p>

          {choices.length > 0 && (
            <ul className="stay-choices">
              {visible.map((choice, index) => (
                <li key={choice.name}>
                  <button type="button" aria-pressed={choice.selected} className="stay-choice" disabled={draft.isLocked}
                    onClick={() => choose(choices.map((c, i) => (i === index ? { ...c, selected: !c.selected } : c)))}>
                    <span className="stay-check" aria-hidden="true">{choice.selected ? '✓' : ''}</span>
                    <ActivityGlyph name={choice.name} className="stay-glyph" />
                    <span className="stay-choice-text">
                      <strong>{choice.name}</strong>{' '}
                      <span>{choice.minutes === null ? '時間は未確認' : `${choice.minutes}分`}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {choices.length > FIRST_CHOICES && (
            <button type="button" className="order-chip stay-more" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>
              {showAll ? 'ほかの過ごし方を閉じる'
                : `ほかの過ごし方 ${hidden.length}件${hiddenSelected.length > 0 ? `（選択中：${hiddenSelected.map(c => c.name).join('、')}）` : ''}`}
            </button>
          )}

          {form ? (
            <ActivityForm key={form.index ?? 'new'} editing={form.index === null ? null : choices[form.index]}
              takenNames={choices.filter((_, i) => i !== form.index).map(c => c.name)}
              onSubmit={submitForm} onCancel={closeForm} />
          ) : (
            <button type="button" id={ADD_BUTTON} className="order-button stay-add"
              disabled={draft.isLocked || choices.length >= MAX_ACTIVITIES} onClick={() => setForm({ index: null })}>
              ＋ 過ごし方を書く
            </button>
          )}

          {selected.length === 0 && (
            <fieldset className="stay-time" disabled={draft.isLocked}>
              <legend>{choices.length > 0 ? '何も選んでいないときの滞在時間' : '滞在時間だけを決める'}</legend>
              {visit.stay_confirmed && (
                <label className="order-choice">
                  <input type="radio" name="stay-time" checked={time === 'keep'} onChange={() => setTime('keep')} />
                  <span>今のまま（{visit.stay_minutes}分）</span>
                </label>
              )}
              <label className="order-choice">
                <input type="radio" name="stay-time" checked={time === 'minutes'} onChange={() => setTime('minutes')} />
                <span>時間を入れる</span>
              </label>
              {time === 'minutes' && (
                <label className="stay-minutes">
                  <input className="stay-input" type="number" inputMode="numeric" min={5} max={720} aria-label="滞在時間（分）"
                    value={minutes} onChange={event => setMinutes(event.target.value)} />
                  分<small>5分から720分まで</small>
                </label>
              )}
              <label className="order-choice">
                <input type="radio" name="stay-time" checked={time === 'undecided'} onChange={() => setTime('undecided')} />
                <span>まだ決めない</span>
              </label>
            </fieldset>
          )}

          <button type="button" className="order-chip stay-jump" onClick={() => effectHeading.current?.focus()}>
            滞在 {stay}・影響を見る
          </button>
        </section>

        <section aria-labelledby="stay-effect" className="stay-effect">
          <h3 id="stay-effect" ref={effectHeading} tabIndex={-1}>滞在と、このあとの予定</h3>
          <p role="status" className="stay-total">
            {selected.length > 0 && <span>選択 {selected.length}件</span>}
            <span>滞在 {isStayChanged && <><del>{stayLabel(visit)}</del> → </>}<strong>{stay}</strong></span>
            {now && <span>{now.end ? <><strong>{readableTime(now.end)}</strong>まで</> : '終わる時刻は未確認'}</span>}
          </p>
          {isMismatched && !isChanged && (
            <p>選んだ過ごし方の合計（{totalLabel(visit.activities)}）と、今の滞在が違います。選び直すと、合計に合わせます。</p>
          )}
          {effect?.continues && (
            <p>
              日付をまたいで、{labelOf(effect.continues.day)}の{effect.continues.atLeast && '少なくとも'}{effect.continues.until}まで続きます。
            </p>
          )}

          <details>
            <summary>内訳{selected.length > 0 && 'を見る・時間を直す'}</summary>
            <ul>
              {choices.map((choice, index) => choice.selected && (
                <li key={choice.name}>
                  <span>{choice.name}　{choice.minutes === null ? '時間は未確認' : `${choice.minutes}分`}</span>
                  <button type="button" className="order-chip" aria-label={`「${choice.name}」を直す`} disabled={draft.isLocked}
                    onClick={() => setForm({ index })}>直す</button>
                </li>
              ))}
              {visit.travel_to_next && <li>次の予定への移動　{travelLabel(visit.travel_to_next)}</li>}
            </ul>
            <p>施設の中で歩く時間と、待ち時間は入っていません。必要なら、過ごし方に足してください。</p>
          </details>

          {effect ? (
            <>
              {effect.following.length > 0 ? (
                <ul className="stay-following">
                  {effect.following.map(({ visit: next, before, after: arrival }, index) => (
                    <li key={next.visit_id}>
                      <span>{index === 0 && '次の'}「{next.name}」</span>
                      <span>
                        {before !== arrival && <><del>{before}</del> → </>}<strong>{arrival}</strong>
                        {arrival.includes(':') && '着の見込み'}
                        {next.fixed_start && next.start && <small>{readableTime(next.start)}の開始は固定のまま</small>}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : <p>この日の、このあとの予定はありません。</p>}
              {effect.warnings.length > 0 && (
                <div className="stay-warnings">
                  {effect.warnings.map(text => <p key={text} className="order-warning">⚠ {text}</p>)}
                  <p>滞在を短くするか、反映してから順番を変えられます。</p>
                </div>
              )}
            </>
          ) : error ? (
            <div role="alert" className="order-alert">
              <p>このあとの予定への影響を確かめられませんでした。{error.message}</p>
              {error.stale
                ? <button type="button" className="order-button" disabled={draft.isLocked} onClick={draft.reload}>最新の旅程を読み込む</button>
                : <button type="button" className="order-button" onClick={() => setAttempt(attempt + 1)}>もう一度計算する</button>}
            </div>
          ) : <p>{change ? 'このあとの予定への影響を確認中…' : '滞在時間を入れると、影響が出ます。'}</p>}

          {isChanged && choices.length > selected.length && <p>選んでいない過ごし方は、反映すると消えます。</p>}
          {draft.isFull && <p className="order-warning">一度に保存できるのは{MAX_CHANGES}回分までです。先に保存してください。</p>}
          <div className="order-actions order-actions--sticky">
            <button type="button" className="order-button" onClick={leave} disabled={draft.isLocked}>取り消す</button>
            <button type="button" className="order-button order-button--primary" onClick={apply}
              disabled={!isChanged || !after || !change || draft.isLocked || draft.isFull}>旅程に反映</button>
          </div>
        </section>
      </div>
    </DraftFrame>
  );
};
