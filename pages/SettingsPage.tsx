import React, { useEffect, useState } from 'react';
import { useAuth } from '../src/hooks/useAuth';
import * as userApi from '../src/api/users';
import * as paymentApi from '../src/api/payments';
import { getPlanUsage } from '../src/api/plans';
import { errorText } from '../src/data/errorText';
import { focusFirstError } from '../src/data/focusFirstError';
import { planName } from '../src/data/labels';
import { useToast } from '../components/Toast';
import { PageTitle } from '../components/manga/PageTitle';
import { TextField } from '../components/manga/TextField';
import { Failed } from '../components/manga/Failed';
import { ConfirmSheet } from '../components/manga/ConfirmSheet';

export const SettingsPage: React.FC = () => (
  <div className="mg-main mg-main--form">
    <PageTitle title="設定" />
    <PasswordSection />
    <ContractSection />
    <div className="mg-section">
      <h2 className="mg-heading">お問い合わせ</h2>
      <div><a className="mg-link" href="#/contact">お問い合わせの窓口を見る</a></div>
    </div>
    <WithdrawSection />
  </div>
);

function PasswordSection() {
  const { showSuccess } = useToast();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<{ current?: string; next?: string; confirm?: string }>({});
  const [failed, setFailed] = useState<string | null>(null);
  const [isSending, setSending] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isSending) return;
    const found: typeof errors = {};
    if (!current) found.current = '今のパスワードを入れてください。';
    if (next.length < 8) found.next = 'パスワードは8文字以上にしてください。';
    if (confirm !== next) found.confirm = '上の欄と同じパスワードを入れてください。';
    setErrors(found);
    setFailed(null);
    if (Object.keys(found).length > 0) {
      focusFirstError(event.currentTarget as HTMLElement);
      return;
    }
    setSending(true);
    try {
      await userApi.changePassword(current, next);
      showSuccess('パスワードを変えました。');
      setCurrent('');
      setNext('');
      setConfirm('');
    } catch (err) {
      setFailed(errorText(err, 'パスワードを変えられませんでした。今のパスワードを確かめてください。'));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="mg-section">
      <h2 className="mg-heading">パスワードを変える</h2>
      <form className="mg-stack" noValidate onSubmit={submit}>
        {failed && <Failed message={failed} />}
        <TextField label="今のパスワード" type="password" autoComplete="current-password"
          value={current} onChange={(e) => setCurrent(e.target.value)} error={errors.current} />
        <TextField label="新しいパスワード" type="password" autoComplete="new-password" hint="8文字以上"
          value={next} onChange={(e) => setNext(e.target.value)} error={errors.next} />
        <TextField label="新しいパスワード（確認）" type="password" autoComplete="new-password"
          value={confirm} onChange={(e) => setConfirm(e.target.value)} error={errors.confirm} />
        <button type="submit" className="mg-button" disabled={isSending}>
          {isSending ? '保存しています' : 'パスワードを変える'}
        </button>
      </form>
    </div>
  );
}

const PAID_PLANS = [
  { plan: 'basic', name: 'ベーシック', price: '¥980/月', desc: '月50プラン・広告なし・PDF出力' },
  { plan: 'premium', name: 'プレミアム', price: '¥2,980/月', desc: '無制限・優先サポート・高度な最適化' },
];

/** 決済が使えるときだけ出す。見出しは特定商取引法の表記が指す名前にそろえる */
function ContractSection() {
  const { showError } = useToast();
  const [isConfigured, setConfigured] = useState(false);
  // 'free' | 'basic' | 'premium'。読めなければ null のまま申し込みを出す
  const [currentPlan, setCurrentPlan] = useState<string | null>(null);
  const [checkoutPlan, setCheckoutPlan] = useState<string | null>(null);
  const [isOpeningPortal, setOpeningPortal] = useState(false);

  useEffect(() => {
    paymentApi.getPaymentConfig()
      .then((config) => setConfigured(config.configured))
      .catch(() => setConfigured(false));
    getPlanUsage()
      .then((usage) => setCurrentPlan(usage.plan_name))
      .catch(() => setCurrentPlan(null));
  }, []);

  if (!isConfigured) return null;

  const upgrade = async (plan: string) => {
    if (checkoutPlan) return;
    setCheckoutPlan(plan);
    try {
      const session = await paymentApi.createCheckout(plan);
      window.location.href = session.url;
    } catch (err) {
      showError(errorText(err, '決済の画面を開けませんでした。'));
      setCheckoutPlan(null);
    }
  };

  const openPortal = async () => {
    if (isOpeningPortal) return;
    setOpeningPortal(true);
    try {
      const session = await paymentApi.createBillingPortal();
      window.location.href = session.url;
    } catch (err) {
      showError(errorText(err, '契約の管理画面を開けませんでした。'));
      setOpeningPortal(false);
    }
  };

  const isPaid = currentPlan === 'basic' || currentPlan === 'premium';

  return (
    <div className="mg-section">
      <h2 className="mg-heading">お支払い・ご契約</h2>
      {isPaid ? (
        <>
          <p>今のプラン: <strong>{planName(currentPlan!)}</strong>（契約中）</p>
          <button type="button" className="mg-button" onClick={openPortal} disabled={isOpeningPortal}>
            {isOpeningPortal ? '開いています' : '契約を管理（解約・お支払い方法の変更）'}
          </button>
          <p className="mg-note">
            解約・お支払い方法の変更・請求履歴の確認は、Stripeの安全な管理ページで行います。
            解約後も現在の請求期間の末日まではご利用いただけます。
          </p>
        </>
      ) : (
        <dl className="mg-stack">
          {PAID_PLANS.map((p) => (
            <div key={p.plan} className="mg-stack">
              <dt><strong>{p.name}</strong> <span className="mg-number">{p.price}</span></dt>
              <dd className="mg-note">{p.desc}</dd>
              <dd>
                <button type="button" className="mg-button mg-button--block" onClick={() => upgrade(p.plan)} disabled={checkoutPlan !== null}>
                  {checkoutPlan === p.plan ? '開いています' : `${p.name}にアップグレード`}
                </button>
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

function WithdrawSection() {
  const { user, logout } = useAuth();
  const { showSuccess } = useToast();
  const [isOpen, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [isDeleting, setDeleting] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const username = user?.username ?? '';
  const matches = username ? typed.trim() === username : typed.trim() !== '';

  const withdraw = async () => {
    if (isDeleting || !matches) return;
    setDeleting(true);
    setFailed(null);
    try {
      await userApi.deleteAccount(typed.trim());
      showSuccess('退会しました。ご利用ありがとうございました。');
      window.location.hash = '#/';
      // アカウントは消えているので、端末のログイン状態も捨てる
      try { await logout(); } catch { /* トークン失効済みでも続ける */ }
    } catch (err) {
      setFailed(errorText(err, '退会できませんでした。時間をおいて、もう一度お試しください。'));
      setDeleting(false);
    }
  };

  return (
    <div className="mg-section">
      <h2 className="mg-heading">退会</h2>
      <p>アカウントと、すべてのデータを消します。元に戻せません。</p>
      <div>
        <button type="button" className="mg-button mg-button--danger" onClick={() => { setTyped(''); setFailed(null); setOpen(true); }}>
          退会する
        </button>
      </div>
      <ConfirmSheet isOpen={isOpen} title="退会しますか？" confirmLabel="消して退会する" busyLabel="消しています" danger
        isBusy={isDeleting} error={failed} disabledReason={matches ? null : 'ユーザー名を入れると退会できます。'}
        onConfirm={withdraw} onClose={() => setOpen(false)}>
        <ul>
          <li>・作成したしおり・クリップ・設定など、<strong>すべてのデータが完全に消えます</strong>。</li>
          <li>・消したデータは<strong>元に戻せません</strong>。</li>
          <li>・有料プランをご契約中の場合、サブスクリプションは自動で解約されます（日割り返金はありません）。</li>
        </ul>
        <TextField label={`確認のため、ユーザー名「${username}」を入れてください`} autoComplete="off" autoCapitalize="none"
          value={typed} onChange={(e) => setTyped(e.target.value)} />
      </ConfirmSheet>
    </div>
  );
}
