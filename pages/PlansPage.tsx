/** マイしおり（設計 06-4） */
import React, { useCallback, useEffect, useState } from 'react';
import type { Plan, PlanFolder } from '../types';
import { SPOT_DISCOVERY_PATH } from '../config';
import * as planApi from '../src/api/plans';
import { getFolders } from '../src/api/folders';
import { readOrderDraft } from '../src/api/itineraryDraft';
import { errorText } from '../src/data/errorText';
import { flatFolders, sortPlans, tripDayOf, tripPeriod } from '../src/data/planList';
import { planTitle } from '../src/data/planTitle';
import { todayInJapan } from '../src/data/spotHours';
import { useToast } from '../components/Toast';
import { SpotGlyph } from '../components/design/SpotGlyph';
import { ConfirmSheet } from '../components/manga/ConfirmSheet';
import { Empty } from '../components/manga/Empty';
import { Failed } from '../components/manga/Failed';
import { FolderSheet } from '../components/manga/FolderSheet';
import { Icon } from '../components/manga/Icon';
import { Loading } from '../components/manga/Loading';
import { Notice } from '../components/manga/Notice';
import { PageTitle } from '../components/manga/PageTitle';
import { Sheet } from '../components/manga/Sheet';

const ALL = 'all';
const FAVORITE = 'favorite';

/** 1件ずつ送り、失敗したものを返す */
async function eachPlan(ids: string[], action: (id: string) => Promise<unknown>): Promise<string[]> {
  const results = await Promise.allSettled(ids.map(action));
  return ids.filter((_, i) => results[i].status === 'rejected');
}

interface Job {
  kind: 'move' | 'delete';
  ids: string[];
}

export const PlansPage: React.FC = () => {
  const { showSuccess, showError } = useToast();
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [folders, setFolders] = useState<PlanFolder[]>([]);
  const [error, setError] = useState('');
  const [folderError, setFolderError] = useState(false);
  const [filter, setFilter] = useState(ALL);
  const [selected, setSelected] = useState<string[] | null>(null);
  const [menu, setMenu] = useState<Plan | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  const [jobError, setJobError] = useState('');
  const [isBusy, setBusy] = useState(false);
  const [isEditingFolders, setEditingFolders] = useState(false);

  const loadFolders = useCallback(() => getFolders()
    .then(loaded => { setFolders(loaded); setFolderError(false); })
    .catch(() => setFolderError(true)), []);
  const load = useCallback(() => {
    setError('');
    void loadFolders();
    return planApi.getPlans().then(setPlans).catch(e => setError(errorText(e, 'しおりを読み込めませんでした。')));
  }, [loadFolders]);
  useEffect(() => { void load(); }, [load]);

  const today = todayInJapan();
  const flat = flatFolders(folders);
  const shown = (plans ?? []).filter(p =>
    filter === ALL ? true : filter === FAVORITE ? p.isFavorite : p.folderId === filter);
  const { upcoming, past } = sortPlans(shown, today);
  const todays = (plans ?? []).filter(p => tripDayOf(p, today));

  const toggle = (id: string) => setSelected(list => {
    const current = list ?? [];
    return current.includes(id) ? current.filter(i => i !== id) : [...current, id];
  });
  const choose = (value: string) => { setFilter(value); setSelected(list => (list ? [] : null)); };

  const favorite = async (plan: Plan) => {
    const set = (value: boolean) => setPlans(list => list!.map(p => (p.id === plan.id ? { ...p, isFavorite: value } : p)));
    set(!plan.isFavorite);
    try {
      await planApi.updatePlan(plan.id, { is_favorite: !plan.isFavorite });
    } catch (e) {
      set(!!plan.isFavorite);
      showError(errorText(e, 'お気に入りを変えられませんでした。'));
    }
  };

  const closeJob = () => { if (!isBusy) { setJob(null); setJobError(''); } };

  /** 途中でほかの画面へ移った人には、失敗を通知で知らせる */
  const tellIfGone = (message: string) => { if (!window.location.hash.startsWith('#/plans')) showError(message); };

  const move = async (folderId: string | null, label: string) => {
    const ids = job!.ids;
    setBusy(true);
    const failed = await eachPlan(ids, id => planApi.updatePlan(id, { folder_id: folderId }));
    setPlans(list => list!.map(p => (ids.includes(p.id) && !failed.includes(p.id) ? { ...p, folderId: folderId ?? undefined } : p)));
    setBusy(false);
    if (failed.length) {
      setJob({ kind: 'move', ids: failed });
      setJobError(`${ids.length}冊のうち${failed.length}冊を移せませんでした。移す先をもう一度選んでください。`);
      tellIfGone(`${ids.length}冊のうち${failed.length}冊を移せませんでした。`);
      return;
    }
    setJob(null);
    setJobError('');
    setSelected(null);
    showSuccess(`「${label}」へ移しました。`);
  };

  const kept = job?.kind === 'delete' ? (plans ?? []).filter(p => job.ids.includes(p.id) && p.isFavorite) : [];
  const deletable = job?.kind === 'delete' ? job.ids.filter(id => !kept.some(p => p.id === id)) : [];
  const remove = async () => {
    setBusy(true);
    const failed = await eachPlan(deletable, planApi.deletePlanIfThere);
    setPlans(list => list!.filter(p => !deletable.includes(p.id) || failed.includes(p.id)));
    setBusy(false);
    if (failed.length) {
      setJob({ kind: 'delete', ids: failed });
      setJobError(`${deletable.length}冊のうち${failed.length}冊を消せませんでした。`);
      tellIfGone(`${deletable.length}冊のうち${failed.length}冊を消せませんでした。`);
      return;
    }
    setJob(null);
    setJobError('');
    setSelected(null);
    showSuccess(`${deletable.length}冊を消しました。`);
  };

  const book = (plan: Plan) => {
    const visits = plan.spots.filter(s => !(s.spot?.category === 'Hotel' && s.note === '出発'));
    const title = planTitle(plan);
    const checked = !!selected?.includes(plan.id);
    return (
      <div key={plan.id} className="mg-book" data-selected={checked}>
        <div className="mg-cover" aria-hidden="true">
          {visits.slice(0, 3).map(visit => <span key={visit.id}><SpotGlyph category={visit.spot?.category} /></span>)}
        </div>
        <div className="mg-book-foot">
          {selected && (
            <label className="mg-check mg-raise">
              <input type="checkbox" checked={checked} aria-label={title} onChange={() => toggle(plan.id)} />
            </label>
          )}
          <div className="mg-row-body">
            <h2 className="mg-row-name">
              {selected ? title : <a href={`#/plan/${plan.id}`}>{title}</a>}
            </h2>
            <p className="mg-row-meta">{tripPeriod(plan)}</p>
            <p className="mg-row-meta">{plan.area}・{visits.length}件</p>
            {readOrderDraft(plan.id).length > 0 && <p><span className="mg-tag mg-tag--yellow">続きあり</span></p>}
          </div>
          {!selected && (
            <>
              <button type="button" className="mg-icon-button mg-star" aria-pressed={!!plan.isFavorite}
                aria-label={`${title}のお気に入り`} onClick={() => void favorite(plan)}><Icon name="star" /></button>
              <button type="button" className="mg-icon-button" aria-haspopup="dialog" aria-label={`${title}のメニュー`}
                onClick={() => setMenu(plan)}>…</button>
            </>
          )}
        </div>
      </div>
    );
  };

  const chip = (value: string, label: string) => (
    <button key={value} type="button" className="mg-chip" aria-pressed={filter === value} onClick={() => choose(value)}>{label}</button>
  );

  return (
    <div className="mg-main">
      <PageTitle title="マイしおり">
        {!!plans?.length && (
          <button type="button" className="mg-button" aria-pressed={!!selected} onClick={() => setSelected(selected ? null : [])}>
            {selected ? '選ぶのをやめる' : 'まとめて選ぶ'}
          </button>
        )}
      </PageTitle>
      {!plans ? (error ? <Failed message={error} onRetry={load} /> : <Loading label="しおりを読み込んでいます。" />) : (
        <div className="mg-stack">
          {todays.map((plan, i) => (
            <div key={plan.id}>
              <Notice kind="yellow" action={
                <a className={i === 0 ? 'mg-button mg-button--primary' : 'mg-button'} href={`#/plan/${plan.id}/today`}>今日の予定を見る</a>
              }>今日は「{planTitle(plan)}」の{tripDayOf(plan, today)}日目です。</Notice>
            </div>
          ))}
          {folderError && (
            <Notice kind="error" action={<button type="button" className="mg-button" onClick={() => void loadFolders()}>もう一度読み込む</button>}>
              整理先を読み込めませんでした。
            </Notice>
          )}
          {!!plans.length && (
            <>
              <div className="mg-chips" role="group" aria-label="表示するしおり">
                {chip(ALL, 'すべて')}
                {chip(FAVORITE, 'お気に入り')}
                {flat.map(folder => chip(folder.id, folder.label))}
              </div>
              <div className="mg-inline">
                <button type="button" className="mg-button" aria-haspopup="dialog" onClick={() => setEditingFolders(true)}>
                  <Icon name="folder" />整理先を編集
                </button>
                {!selected && (
                  <a className={todays.length ? 'mg-button' : 'mg-button mg-button--primary'} href="#/create">プランを作る</a>
                )}
              </div>
            </>
          )}
          {!plans.length ? (
            <Empty message="まだしおりがありません。">
              <a className="mg-button mg-button--primary" href="#/create">プランを作る</a>
              <a className="mg-button" href={`#${SPOT_DISCOVERY_PATH}`}>スポットを探す</a>
            </Empty>
          ) : !shown.length ? (
            <Empty message="ここには、まだしおりがありません。">
              <button type="button" className="mg-button" onClick={() => choose(ALL)}>すべて見る</button>
            </Empty>
          ) : (
            <>
              <div className="mg-rows mg-rows--wide">{upcoming.map(book)}</div>
              {past.length > 0 && (
                <details>
                  <summary className="mg-link">終わった旅（{past.length}冊）</summary>
                  <div className="mg-rows mg-rows--wide">{past.map(book)}</div>
                </details>
              )}
            </>
          )}
          {selected && (
            <div className="mg-bar">
              <p role="status">{selected.length}冊を選んでいます</p>
              <button type="button" className="mg-link mg-bar-wide"
                onClick={() => setSelected(selected.length === shown.length ? [] : shown.map(p => p.id))}>
                {selected.length === shown.length ? 'すべて外す' : 'すべて選ぶ'}
              </button>
              <button type="button" className="mg-button" disabled={!selected.length} onClick={() => setJob({ kind: 'move', ids: selected })}>整理先へ移す</button>
              <button type="button" className="mg-button mg-button--danger" disabled={!selected.length} onClick={() => setJob({ kind: 'delete', ids: selected })}>消す</button>
            </div>
          )}
        </div>
      )}

      <Sheet isOpen={!!menu} title={menu ? planTitle(menu) : ''} onClose={() => setMenu(null)}>
        <button type="button" className="mg-button" onClick={() => { setJob({ kind: 'move', ids: [menu!.id] }); setMenu(null); }}>整理先へ移す</button>
        <button type="button" className="mg-button mg-button--danger" disabled={menu?.isFavorite}
          onClick={() => { setJob({ kind: 'delete', ids: [menu!.id] }); setMenu(null); }}>消す</button>
        {menu?.isFavorite && <p className="mg-note">お気に入りのしおりは消せません。</p>}
      </Sheet>

      <Sheet isOpen={job?.kind === 'move'} title="整理先へ移す" onClose={closeJob}>
        {[{ id: null as string | null, label: '整理先なし' }, ...flat].map(folder => (
          <button key={folder.id ?? ''} type="button" className="mg-button" disabled={isBusy} onClick={() => void move(folder.id, folder.label)}>
            {folder.label}
          </button>
        ))}
        {!flat.length && <p className="mg-note">整理先は「整理先を編集」で作れます。</p>}
        {jobError && <Failed message={jobError} />}
      </Sheet>

      <ConfirmSheet isOpen={job?.kind === 'delete'} danger isBusy={isBusy} busyLabel="消しています"
        title={deletable.length === 1 ? `「${planTitle(plans?.find(p => p.id === deletable[0]) ?? { title: '' })}」を消しますか？` : `${deletable.length}冊を消しますか？`}
        confirmLabel={jobError ? 'もう一度' : '消す'} error={jobError || null}
        disabledReason={deletable.length ? null : '選んだものはお気に入りなので、消せません。'}
        onClose={closeJob} onConfirm={() => void remove()}>
        <p>消すと元に戻せません。</p>
        {kept.length > 0 && <p>お気に入りの{kept.length}冊は消さずに残します。</p>}
      </ConfirmSheet>

      {isEditingFolders && (
        <FolderSheet folders={flat} onClose={() => setEditingFolders(false)}
          onChanged={async () => { setFilter(ALL); await load(); }} />
      )}
    </div>
  );
};
