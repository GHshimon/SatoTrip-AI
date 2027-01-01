/** クリップの一覧と切り替え。状態は画面をまたいで1つで、ログインする人が替わったら作り直す */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useToast } from '../../components/Toast';
import { useAuth } from '../contexts/AuthContext';
import * as favoritesApi from '../api/favorites';
import { createClipStore } from '../data/clipStore';

const newStore = () => createClipStore({ add: favoritesApi.addFavoriteSpot, remove: favoritesApi.removeFavoriteSpot });
let current = { userId: '', store: newStore() };

function storeFor(userId: string) {
  if (current.userId !== userId) current = { userId, store: newStore() };
  return current.store;
}

/** ログインから戻ったら、押そうとした1件だけをクリップする */
const PENDING_KEY = 'sato_pending_clip';
const PENDING_LIMIT = 30 * 60 * 1000;
const route = () => window.location.hash.replace('#', '').split('?')[0];

export function rememberClip(spotId: string) {
  try {
    sessionStorage.setItem(PENDING_KEY, JSON.stringify({ id: spotId, route: route(), at: Date.now() }));
  } catch { /* 保存できなければ、戻ってからもう一度押してもらう */ }
}

function takePendingClip(): string | null {
  try {
    const pending = JSON.parse(sessionStorage.getItem(PENDING_KEY) ?? 'null');
    if (!pending || pending.route !== route()) return null;
    sessionStorage.removeItem(PENDING_KEY);
    return Date.now() - pending.at < PENDING_LIMIT ? pending.id : null;
  } catch {
    return null;
  }
}

export function useClips() {
  const { user, isAuthenticated, isUnreachable } = useAuth();
  const { showSuccess, showError } = useToast();
  const store = storeFor(isAuthenticated ? String(user?.id) : '');
  const ids = useSyncExternalStore(store.subscribe, store.getIds);
  /** ログインの誘いを出しているスポット */
  const [invited, setInvited] = useState<string | null>(null);

  const set = (spotId: string, on: boolean) => {
    store.set(spotId, on).then(result => {
      if (result === 'superseded') return;
      if (result === 'failed') {
        showError(on ? 'クリップできませんでした。' : 'クリップを取り消せませんでした。',
          { action: { label: 'もう一度', onClick: () => set(spotId, on) } });
        return;
      }
      if (on) {
        showSuccess('クリップしました。', {
          action: [
            { label: 'マイスポットを見る', onClick: () => { window.location.hash = '/myspots'; } },
            { label: '取り消す', onClick: () => set(spotId, false) },
          ],
        });
      } else {
        showSuccess('クリップを取り消しました。', { action: { label: '元に戻す', onClick: () => set(spotId, true) } });
      }
    });
  };

  useEffect(() => {
    if (!isAuthenticated) return;
    const mark = store.beginLoad();
    favoritesApi.getFavoriteSpotIds()
      .then(loaded => store.load(loaded, mark))
      .catch(error => console.error('Failed to fetch clipped spot ids:', error));
    const pending = takePendingClip();
    if (pending) set(pending, true);
  }, [store]);

  const toggle = (spotId: string) => {
    if (isAuthenticated) set(spotId, !ids.has(spotId));
    else if (isUnreachable) showError('サーバーにつながりませんでした。電波を確かめて、もう一度お試しください。');
    else setInvited(spotId);
  };

  /** マイスポットの一覧は全部クリップ済みなので、読んだ内容をそのまま状態にする */
  const beginLoad = () => store.beginLoad();
  const load = (loaded: string[], mark: number) => store.load(loaded, mark);

  return { ids, toggle, invited, closeInvite: () => setInvited(null), beginLoad, load };
}
