import React, { useEffect, useRef, useState } from 'react';
import { useAuth } from '../src/hooks/useAuth';
import { requestPasswordReset } from '../src/api/auth';
import { errorText } from '../src/data/errorText';
import { safeNext } from '../src/data/loginPath';
import { focusFirstError } from '../src/data/focusFirstError';
import { NEW_PASSWORD_HINT, newPasswordError } from '../src/data/newPassword';
import { PageTitle } from '../components/manga/PageTitle';
import { TextField } from '../components/manga/TextField';
import { Failed } from '../components/manga/Failed';
import { Sheet } from '../components/manga/Sheet';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Field = 'name' | 'email' | 'username' | 'password' | 'agreed';
type Errors = Partial<Record<Field, string>>;

const readQuery = () => new URLSearchParams(window.location.hash.split('?')[1] ?? '');

export const LoginPage: React.FC = () => {
  const { login, register, isAuthenticated } = useAuth();
  const query = readQuery();
  const modeInAddress = query.get('mode') === 'register';

  const [isRegistering, setRegistering] = useState(modeInAddress);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [isSending, setSending] = useState(false);
  const [isResetOpen, setResetOpen] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  const clearMessages = () => { setErrors({}); setServerError(null); };

  // 住所の mode が変わったら合わせる（メニューから来たときも）
  useEffect(() => { setRegistering(modeInAddress); clearMessages(); }, [modeInAddress]);

  // もうログインしている（ほかのタブや、確かめ終わった直後）なら、そのまま元の画面へ
  useEffect(() => {
    if (isAuthenticated && window.location.hash.startsWith('#/login')) {
      window.location.replace(`#${safeNext(readQuery().get('next'))}`);
    }
  }, [isAuthenticated]);

  const switchMode = (next: boolean) => {
    setRegistering(next);
    clearMessages();
    if (window.location.hash.startsWith('#/login')) {
      const params = readQuery();
      if (next) params.set('mode', 'register'); else params.delete('mode');
      const text = params.toString();
      window.location.replace(`#/login${text ? `?${text}` : ''}`);
    }
  };

  const check = (): Errors => {
    const found: Errors = {};
    if (isRegistering && !name.trim()) found.name = 'お名前を入れてください。';
    if (isRegistering && !EMAIL.test(email.trim())) found.email = 'メールアドレスを、例のように入れてください（name@example.com）。';
    if (!username.trim()) found.username = 'ユーザー名を入れてください。';
    if (!password) found.password = 'パスワードを入れてください。';
    else if (isRegistering) found.password = newPasswordError(password) ?? undefined;
    if (isRegistering && !agreed) found.agreed = '登録するには、同意のチェックを入れてください。';
    if (!found.password) delete found.password;
    return found;
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isSending) return;
    const found = check();
    setErrors(found);
    setServerError(null);
    if (Object.keys(found).length > 0) {
      focusFirstError(form.current);
      return;
    }
    setSending(true);
    const target = safeNext(readQuery().get('next'));
    try {
      if (isRegistering) await register(username, email.trim(), password, name);
      else await login(username, password);
      // 戻るボタンでログイン画面に戻らないようにする。/admin から出たときは表紙へ
      window.location.replace(`#${target}`);
    } catch (error) {
      setServerError(errorText(error, isRegistering
        ? '登録できませんでした。入力を確かめて、もう一度お試しください。'
        : 'ログインできませんでした。入力を確かめて、もう一度お試しください。'));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="mg-main mg-main--form">
      <PageTitle title={isRegistering ? '新しく登録' : 'ログイン'} />
      <div className="mg-stack">
        {serverError && <Failed message={serverError} />}
        <form ref={form} className="mg-stack" noValidate onSubmit={handleSubmit}>
          {isRegistering && <>
            <TextField label="お名前" name="name" autoComplete="name" value={name}
              onChange={(e) => setName(e.target.value)} error={errors.name} />
            <TextField label="メールアドレス" name="email" type="email" inputMode="email" autoComplete="email" value={email}
              onChange={(e) => setEmail(e.target.value)} error={errors.email} />
          </>}
          <TextField label="ユーザー名" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false}
            hint={isRegistering ? 'ログインするときに使います。' : undefined}
            value={username} onChange={(e) => setUsername(e.target.value)} error={errors.username} />
          <TextField label="パスワード" name="password" type={showPassword ? 'text' : 'password'}
            autoComplete={isRegistering ? 'new-password' : 'current-password'} autoCapitalize="none"
            hint={isRegistering ? NEW_PASSWORD_HINT : undefined}
            value={password} onChange={(e) => setPassword(e.target.value)} error={errors.password}
            action={
              <button type="button" className="mg-link" aria-label={showPassword ? 'パスワードを隠す' : 'パスワードを表示する'} onClick={() => setShowPassword(!showPassword)}>
                {showPassword ? '隠す' : '表示する'}
              </button>
            } />

          {isRegistering && (
            <div className="mg-field">
              <label className="mg-check">
                <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)}
                  aria-invalid={errors.agreed && !agreed ? true : undefined}
                  aria-describedby={errors.agreed && !agreed ? 'agree-error' : undefined} />
                <span>利用規約とプライバシーポリシーに同意します</span>
              </label>
              <div className="mg-inline">
                <a className="mg-link" href="#/terms" target="_blank" rel="noopener">利用規約を読む</a>
                <a className="mg-link" href="#/privacy" target="_blank" rel="noopener">プライバシーポリシーを読む</a>
              </div>
              {errors.agreed && !agreed && <p className="mg-error" id="agree-error">{errors.agreed}</p>}
            </div>
          )}

          <button type="submit" className="mg-button mg-button--primary mg-button--large" disabled={isSending}>
            {isRegistering
              ? (isSending ? '登録しています' : '登録する')
              : (isSending ? 'ログインしています' : 'ログインする')}
          </button>
        </form>

        {!isRegistering && (
          <div>
            <button type="button" className="mg-link" onClick={() => setResetOpen(true)}>パスワードを忘れたとき</button>
          </div>
        )}

        <div className="mg-section">
          <p>{isRegistering ? '登録がお済みの方' : 'はじめての方'}</p>
          <button type="button" className="mg-button" onClick={() => switchMode(!isRegistering)}>
            {isRegistering ? 'ログインする' : '新しく登録する'}
          </button>
        </div>
      </div>

      <ResetRequestSheet isOpen={isResetOpen} initialEmail={EMAIL.test(username) ? username : ''} onClose={() => setResetOpen(false)} />
    </div>
  );
};

/** パスワードの再設定を頼む。登録があるかどうかは知らせない */
function ResetRequestSheet({ isOpen, initialEmail, onClose }: { isOpen: boolean; initialEmail: string; onClose: () => void }) {
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [isSending, setSending] = useState(false);
  const [isSent, setSent] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setEmail(initialEmail);
    setError(null);
    setFailed(null);
    setSent(false);
  }, [isOpen]);

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isSending) return;
    if (!EMAIL.test(email.trim())) {
      setError('メールアドレスを、例のように入れてください（name@example.com）。');
      return;
    }
    setError(null);
    setFailed(null);
    setSending(true);
    try {
      await requestPasswordReset(email.trim());
      setSent(true);
    } catch (err) {
      setFailed(errorText(err, '送れませんでした。電波を確かめて、もう一度お試しください。'));
    } finally {
      setSending(false);
    }
  };

  return (
    <Sheet isOpen={isOpen} title="パスワードの再設定" onClose={onClose} keepOnBackdrop={!isSent && email !== ''}>
      {isSent ? (
        <>
          <p role="status">登録があれば、メールが届きます。</p>
          <button type="button" className="mg-button" onClick={onClose}>閉じる</button>
        </>
      ) : (
        <form className="mg-stack" noValidate onSubmit={send}>
          <p>登録のメールアドレスに、設定し直すためのリンクを送ります。</p>
          {failed && <Failed message={failed} />}
          <TextField label="メールアドレス" type="email" inputMode="email" autoComplete="email" value={email}
            onChange={(e) => setEmail(e.target.value)} error={error} />
          <button type="submit" className="mg-button mg-button--primary" disabled={isSending}>
            {isSending ? '送っています' : 'リンクを送る'}
          </button>
        </form>
      )}
    </Sheet>
  );
}
