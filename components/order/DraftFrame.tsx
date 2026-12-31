import React from 'react';
import type { ItineraryDraft } from '../../src/hooks/useItineraryDraft';

interface DraftFrameProps {
  title: string;
  /** 保存の状態。過ごし方の画面では、日付も入る */
  status: string;
  draft: ItineraryDraft;
  backLabel: string;
  onBack: () => void;
  /** 反映していない変更案がある間は、保存できない */
  canSave: boolean;
  /** 離れるときの確認など、いちばん上に出すもの */
  alert?: React.ReactNode;
  children: React.ReactNode;
}

/** 下書きを使う画面の、章ヘッダと、保存や読み込みの失敗 */
export const DraftFrame: React.FC<DraftFrameProps> = ({
  title, status, draft, backLabel, onBack, canSave, alert, children,
}) => (
  <div className="st-manga order-page">
    <header className="order-header">
      <button type="button" className="order-back" aria-label={backLabel} onClick={onBack}>←</button>
      <div>
        <h1>{title}</h1>
        <p className={draft.hasUnsaved || !canSave ? 'order-unsaved' : undefined}>{status}</p>
      </div>
      <button type="button" className="order-button order-save" aria-label="しおりを保存" onClick={draft.save}
        disabled={!draft.hasUnsaved || !canSave || draft.isLocked}>
        <span className="order-wide">しおりを</span>保存
      </button>
    </header>

    <main>
      {alert}
      {draft.error && (
        <div role="alert" className="order-alert">
          <p>
            {draft.isUnconfirmed ? '保存できたかどうか、返事が届きませんでした。もう一度確かめても、二重には保存されません。' : draft.error.message}
          </p>
          {draft.error.stale && <p>読み込むと、保存していない変更を最新の旅程に当て直します。</p>}
          {draft.error.stale && (
            <button type="button" className="order-button" disabled={draft.isLocked} onClick={draft.reload}>最新の旅程を読み込む</button>
          )}
          {draft.isUnconfirmed && <button type="button" className="order-button" onClick={draft.save}>もう一度確かめる</button>}
        </div>
      )}
      {children}
    </main>
  </div>
);
