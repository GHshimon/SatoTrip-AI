import React, { useState } from 'react';
import * as folderApi from '../../src/api/folders';
import { errorText } from '../../src/data/errorText';
import { Failed } from './Failed';
import { Sheet } from './Sheet';
import { TextField } from './TextField';

interface FolderSheetProps {
  folders: { id: string; name: string; label: string }[];
  onChanged: () => Promise<void>;
  onClose: () => void;
}

/** 整理先を作る、名前を変える、消す。確認は、シートを重ねずにその場で出す */
export function FolderSheet({ folders, onChanged, onClose }: FolderSheetProps) {
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState('');
  const [isBusy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async (action: () => Promise<unknown>, fallback: string) => {
    setBusy(true);
    setError('');
    try {
      await action();
      await onChanged();
      setEditing(null);
      setDeleting('');
    } catch (e) {
      setError(errorText(e, fallback));
      // 返事が届かないだけで済んでいることがあるので、今の一覧を読み直す
      await onChanged().catch(() => {});
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet isOpen title="整理先を編集" onClose={() => { if (!isBusy) onClose(); }} keepOnBackdrop={isBusy || !!name || !!editing}>
      <form className="mg-stack mg-stack--tight" onSubmit={(e: { preventDefault: () => void }) => {
        e.preventDefault();
        if (name.trim()) void run(async () => { await folderApi.createFolder({ name: name.trim(), parent_id: null }); setName(''); }, '整理先を作れませんでした。');
      }}>
        <TextField label="新しい整理先の名前" value={name} onChange={e => setName(e.target.value)} />
        <button type="submit" className="mg-button" disabled={isBusy || !name.trim()}>整理先を作る</button>
      </form>
      {error && <Failed message={error} />}
      {folders.map(folder => (
        <div key={folder.id} className="mg-section">
          {editing?.id === folder.id ? (
            <>
              <TextField label="整理先の名前" value={editing.name} onChange={e => setEditing({ id: folder.id, name: e.target.value })} />
              <div className="mg-inline">
                <button type="button" className="mg-button" disabled={isBusy} onClick={() => setEditing(null)}>やめる</button>
                <button type="button" className="mg-button" disabled={isBusy || !editing.name.trim()}
                  onClick={() => void run(() => folderApi.updateFolder(folder.id, { name: editing.name.trim() }), '名前を変えられませんでした。')}>
                  名前を保存する
                </button>
              </div>
            </>
          ) : deleting === folder.id ? (
            <>
              <p>「{folder.label}」を消しますか？ 中のしおりは消えません。整理先の指定だけがなくなります。</p>
              <div className="mg-inline">
                <button type="button" className="mg-button" disabled={isBusy} onClick={() => setDeleting('')}>やめる</button>
                <button type="button" className="mg-button mg-button--danger" disabled={isBusy}
                  onClick={() => void run(() => folderApi.deleteFolder(folder.id), '整理先を消せませんでした。')}>消す</button>
              </div>
            </>
          ) : (
            <>
              <h3 className="mg-row-name">{folder.label}</h3>
              <div className="mg-inline">
                <button type="button" className="mg-button" onClick={() => setEditing({ id: folder.id, name: folder.name })}>名前を変える</button>
                <button type="button" className="mg-button mg-button--danger" onClick={() => setDeleting(folder.id)}>消す</button>
              </div>
            </>
          )}
        </div>
      ))}
    </Sheet>
  );
}
