/** しおりの「…」から開くシート。題、初日、共有、整理先、消す */
import React, { useEffect, useState } from 'react';
import type { Plan, PlanFolder } from '../../types';
import * as planApi from '../../src/api/plans';
import { getFolders } from '../../src/api/folders';
import type { ItineraryDay } from '../../src/api/itinerary';
import { errorText } from '../../src/data/errorText';
import { flatFolders } from '../../src/data/planList';
import { lastDayOf } from '../../src/data/planRequest';
import { planTitle } from '../../src/data/planTitle';
import { shareText } from '../../src/data/shareText';
import { useToast } from '../Toast';
import { ConfirmSheet } from './ConfirmSheet';
import { Failed } from './Failed';
import { Sheet } from './Sheet';
import { TextField } from './TextField';

export type TripDialog = 'menu' | 'title' | 'date' | 'share' | 'folder' | 'delete';

interface TripMenuProps {
  plan: Plan;
  days: ItineraryDay[];
  dialog: TripDialog | null;
  onOpen: (dialog: TripDialog | null) => void;
  update: (data: planApi.PlanUpdateRequest) => Promise<void>;
  onDeleted: () => void;
}

export function TripMenu({ plan, days, dialog, onOpen, update, onDeleted }: TripMenuProps) {
  const { showSuccess, showError } = useToast();
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [folders, setFolders] = useState<PlanFolder[] | null>(null);
  const [isBusy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const close = () => { if (!isBusy) onOpen(null); };

  useEffect(() => {
    setError('');
    setTitle(plan.title);
    setDate(plan.checkInDate ?? '');
    if (dialog === 'folder') {
      setFolders(null);
      getFolders().then(setFolders).catch(e => setError(errorText(e, '整理先を読み込めませんでした。')));
    }
  }, [dialog]);

  const run = async (action: () => Promise<void>, done: string, fallback: string) => {
    setBusy(true);
    setError('');
    try {
      await action();
      onOpen(null);
      showSuccess(done);
    } catch (e) {
      setError(errorText(e, fallback));
    } finally {
      setBusy(false);
    }
  };

  const text = dialog === 'share' ? shareText(planTitle(plan), plan.days, days, plan.checkInDate) : '';
  const canShare = typeof navigator.share === 'function';
  const share = async () => {
    if (canShare) {
      try {
        await navigator.share({ title: planTitle(plan), text });
        onOpen(null);
        return;
      } catch (e: any) {
        if (e?.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      onOpen(null);
      showSuccess('しおりの文章をコピーしました。');
    } catch {
      showError('コピーできませんでした。文章を長押しして選んでください。');
    }
  };

  const footer = (label: string, isReady: boolean, action: () => void) => (
    <>
      <button type="button" className="mg-button" onClick={close} disabled={isBusy}>やめる</button>
      <button type="button" className="mg-button mg-button--primary" onClick={action} disabled={!isReady || isBusy}>
        {isBusy ? '保存しています' : label}
      </button>
    </>
  );

  return (
    <>
      <Sheet isOpen={dialog === 'menu'} title="しおりのメニュー" onClose={close}>
        <button type="button" className="mg-button" onClick={() => onOpen('title')}>題を変える</button>
        <button type="button" className="mg-button" onClick={() => onOpen('date')}>初日を変える</button>
        <button type="button" className="mg-button" onClick={() => onOpen('share')}>共有する</button>
        <button type="button" className="mg-button" aria-pressed={!!plan.isFavorite} disabled={isBusy}
          onClick={() => run(() => update({ is_favorite: !plan.isFavorite }),
            plan.isFavorite ? 'お気に入りから外しました。' : 'お気に入りにしました。', 'お気に入りを変えられませんでした。')}>
          {plan.isFavorite ? 'お気に入りから外す' : 'お気に入りにする'}
        </button>
        <button type="button" className="mg-button" onClick={() => onOpen('folder')}>整理先へ移す</button>
        <button type="button" className="mg-button mg-button--danger" disabled={plan.isFavorite} onClick={() => onOpen('delete')}>消す</button>
        {plan.isFavorite && <p className="mg-note">お気に入りのしおりは消せません。</p>}
        {error && <Failed message={error} />}
      </Sheet>

      <Sheet isOpen={dialog === 'title'} title="題を変える" onClose={close} keepOnBackdrop
        footer={footer('保存する', !!title.trim() && title !== plan.title,
          () => run(() => update({ title: title.trim() }), '題を変えました。', '題を変えられませんでした。'))}>
        <TextField label="題" value={title} onChange={e => setTitle(e.target.value)} />
        {error && <Failed message={error} />}
      </Sheet>

      <Sheet isOpen={dialog === 'date'} title="初日を変える" onClose={close} keepOnBackdrop
        footer={footer('保存する', !!date && date !== plan.checkInDate,
          () => run(() => update({ check_in_date: date, ...(plan.days > 1 && { check_out_date: lastDayOf(date, plan.days) }) }),
            '初日を変えました。', '初日を変えられませんでした。'))}>
        <label className="mg-field">
          <span className="mg-label">初日</span>
          <input className="mg-input" type="date" value={date} onChange={(e: { target: HTMLInputElement }) => setDate(e.target.value)} />
        </label>
        <p className="mg-note">日数は{plan.days}日のままです。最後の日は、初日から数えて決まります。</p>
        {error && <Failed message={error} />}
      </Sheet>

      <Sheet isOpen={dialog === 'share'} title="共有する" onClose={close}
        footer={<button type="button" className="mg-button mg-button--primary mg-button--block mg-bar-wide" onClick={share}>
          {canShare ? '文章を共有する' : '文章をコピーする'}
        </button>}>
        <p>しおりは本人しか開けないので、文章にして渡します。宿とメモは入りません。</p>
        <pre className="mg-text">{text}</pre>
      </Sheet>

      <Sheet isOpen={dialog === 'folder'} title="整理先へ移す" onClose={close}>
        {!folders ? (error ? <Failed message={error} /> : <p role="status">整理先を読み込んでいます。</p>) : (
          <>
            {[{ id: null as string | null, label: '整理先なし' }, ...flatFolders(folders)].map(folder => (
              <button key={folder.id ?? ''} type="button" className="mg-button" aria-pressed={(plan.folderId ?? null) === folder.id}
                disabled={isBusy} onClick={() => run(() => update({ folder_id: folder.id }), `「${folder.label}」へ移しました。`, '移せませんでした。')}>
                {folder.label}
              </button>
            ))}
            {!folders.length && <p className="mg-note">整理先は、マイしおりの「整理先を編集」で作れます。</p>}
            {error && <Failed message={error} />}
          </>
        )}
      </Sheet>

      <ConfirmSheet isOpen={dialog === 'delete'} title={`「${planTitle(plan)}」を消しますか？`} confirmLabel="消す" busyLabel="消しています"
        danger isBusy={isBusy} error={error || null} onClose={close}
        onConfirm={async () => {
          setBusy(true);
          setError('');
          try {
            await planApi.deletePlanIfThere(plan.id);
            onDeleted();
          } catch (e) {
            setError(errorText(e, '消せませんでした。'));
            if (!window.location.hash.startsWith(`#/plan/${plan.id}`)) showError('しおりを消せませんでした。');
            setBusy(false);
          }
        }}>
        <p>消すと元に戻せません。</p>
      </ConfirmSheet>
    </>
  );
}
