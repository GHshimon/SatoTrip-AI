import React, { useEffect, useRef, useState } from 'react';
import { useAuth } from '../src/hooks/useAuth';
import * as userApi from '../src/api/users';
import { getPlanUsage } from '../src/api/plans';
import { errorText } from '../src/data/errorText';
import { planName } from '../src/data/labels';
import { useToast } from '../components/Toast';
import { PageTitle } from '../components/manga/PageTitle';
import { TextField } from '../components/manga/TextField';
import { Failed } from '../components/manga/Failed';
import { Loading } from '../components/manga/Loading';
import { Icon } from '../components/manga/Icon';

type Usage = Awaited<ReturnType<typeof getPlanUsage>>;

export const ProfilePage: React.FC = () => {
  const { user, refreshUser } = useAuth();
  const { showSuccess, showError } = useToast();
  const [name, setName] = useState(user?.name ?? '');
  const [savedName, setSavedName] = useState(user?.name ?? '');
  const [email, setEmail] = useState('');
  const [avatar, setAvatar] = useState(user?.avatar ?? '');
  const [usage, setUsage] = useState<Usage | null>(null);
  const [isLoading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSaving, setSaving] = useState(false);
  const [isUploading, setUploading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const load = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await userApi.getCurrentUser();
      setName(data.name);
      setSavedName(data.name);
      setAvatar(data.avatar || '');
    } catch (err) {
      setLoadError(errorText(err, 'プロフィールを読み込めませんでした。'));
      // 期限が切れていたら、App.tsx がログインの誘いに替える
      if ((err as { status?: number })?.status === 401) refreshUser();
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // 読めなければ、プランの欄は何も出さない
    getPlanUsage().then(setUsage).catch(() => setUsage(null));
  }, []);

  const hasChange = name !== savedName || email.trim() !== '';
  const blocked = !name.trim() ? 'お名前を入れると保存できます。' : !hasChange ? '変更すると保存できます。' : null;

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (blocked || isSaving) return;
    setSaving(true);
    setSaveError(null);
    try {
      const payload: userApi.UserUpdateRequest = { name, avatar };
      // 空文字はサーバーの検査で保存全体が失敗するため、入っているときだけ送る
      if (email.trim()) payload.email = email.trim();
      await userApi.updateUser(payload);
      await refreshUser();
      setSavedName(name);
      setEmail('');
      showSuccess('保存しました。');
    } catch (err) {
      setSaveError(errorText(err, '保存できませんでした。入力を確かめて、もう一度お試しください。'));
    } finally {
      setSaving(false);
    }
  };

  const changePhoto = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // 同じファイルを選び直しても反応するように戻す
    event.target.value = '';
    if (!file || isUploading) return;
    setUploading(true);
    try {
      const updated = await userApi.uploadAvatar(file);
      setAvatar(updated.avatar || '');
      await refreshUser();
      showSuccess('写真を変えました。');
    } catch (err) {
      // 大きさや形式の間違いは、サーバーの文を出す
      showError(errorText(err, '写真を送れませんでした。'));
    } finally {
      setUploading(false);
    }
  };

  const plan = usage && planName(usage.plan_name);

  return (
    <div className="mg-main mg-main--form">
      <PageTitle title="プロフィール" />
      {isLoading ? <Loading label="プロフィールを読み込んでいます。" /> : (
        <div className="mg-stack">
          {loadError && <Failed message={loadError} onRetry={load} />}
          <div className="mg-inline">
            <span className="mg-avatar">
              {avatar ? <img src={userApi.resolveAvatarUrl(avatar)} alt="今の写真" /> : <Icon name="person" />}
            </span>
            <input ref={fileInput} type="file" accept="image/*" hidden onChange={changePhoto} />
            <button type="button" className="mg-button" disabled={isUploading} onClick={() => fileInput.current?.click()}>
              {isUploading ? '送っています' : '写真を変える'}
            </button>
          </div>
          <form className="mg-stack" noValidate onSubmit={save}>
            {saveError && <Failed message={saveError} />}
            <TextField label="お名前" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
            <TextField label="メールアドレス" type="email" inputMode="email" autoComplete="email" value={email}
              onChange={(e) => setEmail(e.target.value)} hint="空欄のままにすると、今のメールアドレスは変わりません。" />
            <button type="submit" className="mg-button mg-button--primary mg-button--large" disabled={!!blocked || isSaving}>
              {isSaving ? '保存しています' : '変更を保存する'}
            </button>
            {blocked && <p className="mg-note">{blocked}</p>}
          </form>
          {plan && (
            <div className="mg-section">
              <h2 className="mg-heading">今のプラン</h2>
              <p>{plan}</p>
              {usage!.remaining >= 0 && <p>今月あと{usage!.remaining}回、プランを作れます。</p>}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
