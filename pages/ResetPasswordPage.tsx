import React, { useState } from 'react';
import { confirmPasswordReset } from '../src/api/auth';
import { errorText } from '../src/data/errorText';
import { focusFirstError } from '../src/data/focusFirstError';
import { PageTitle } from '../components/manga/PageTitle';
import { TextField } from '../components/manga/TextField';
import { Failed } from '../components/manga/Failed';

/**
 * パスワード再設定ページ（メールのリンク /reset-password?token=... から遷移）
 */
export const ResetPasswordPage: React.FC = () => {
  // ハッシュルーターのため #/reset-password?token=... からクエリを取り出す
  const token = new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('token') ?? '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<{ password?: string; confirm?: string }>({});
  const [failed, setFailed] = useState<string | null>(null);
  const [isSending, setSending] = useState(false);
  const [isDone, setDone] = useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isSending) return;
    const found: typeof errors = {};
    if (password.length < 8) found.password = 'パスワードは8文字以上にしてください。';
    if (confirm !== password) found.confirm = '上の欄と同じパスワードを入れてください。';
    setErrors(found);
    setFailed(null);
    if (found.password || found.confirm) {
      focusFirstError(event.currentTarget as HTMLElement);
      return;
    }
    setSending(true);
    try {
      await confirmPasswordReset(token, password);
      setDone(true);
    } catch (err) {
      setFailed(errorText(err, 'リンクが無効か、期限が切れています。ログイン画面からやり直してください。'));
    } finally {
      setSending(false);
    }
  };

  const toLogin = <a className="mg-link" href="#/login">ログイン画面へ</a>;

  return (
    <div className="mg-main mg-main--form">
      <PageTitle title="パスワードの再設定" />
      {!token ? (
        <Failed message="リンクが途中で切れています。">
          <p>ログイン画面の「パスワードを忘れたとき」から、やり直してください。</p>
          {toLogin}
        </Failed>
      ) : isDone ? (
        <div className="mg-stack">
          <p className="mg-bubble" role="status">パスワードを再設定しました。</p>
          <a className="mg-button mg-button--primary mg-button--large" href="#/login">ログインする</a>
        </div>
      ) : (
        <form className="mg-stack" noValidate onSubmit={handleSubmit}>
          {failed && <Failed message={failed}>{toLogin}</Failed>}
          <TextField label="新しいパスワード" type="password" autoComplete="new-password" hint="8文字以上"
            value={password} onChange={(e) => setPassword(e.target.value)} error={errors.password} />
          <TextField label="新しいパスワード（確認）" type="password" autoComplete="new-password"
            value={confirm} onChange={(e) => setConfirm(e.target.value)} error={errors.confirm} />
          <button type="submit" className="mg-button mg-button--primary mg-button--large" disabled={isSending}>
            {isSending ? '保存しています' : 'パスワードを再設定する'}
          </button>
        </form>
      )}
    </div>
  );
};
