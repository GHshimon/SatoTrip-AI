import React from 'react';
import { Sheet } from './Sheet';
import { Failed } from './Failed';

interface ConfirmSheetProps {
  isOpen: boolean;
  title: string;
  /** 説明 */
  children: React.ReactNode;
  confirmLabel: string;
  busyLabel: string;
  danger?: boolean;
  isBusy?: boolean;
  /** 押せない理由。あるときは実行できない */
  disabledReason?: string | null;
  error?: string | null;
  onConfirm: () => void;
  onClose: () => void;
}

export function ConfirmSheet({ isOpen, title, children, confirmLabel, busyLabel, danger, isBusy, disabledReason, error, onConfirm, onClose }: ConfirmSheetProps) {
  const close = () => { if (!isBusy) onClose(); };
  return (
    <Sheet
      isOpen={isOpen}
      title={title}
      onClose={close}
      keepOnBackdrop
      footer={<>
        <button type="button" className="mg-button" onClick={close} disabled={isBusy}>やめる</button>
        <button type="button" className={`mg-button ${danger ? 'mg-button--danger' : 'mg-button--primary'}`}
          onClick={onConfirm} disabled={isBusy || !!disabledReason}>
          {isBusy ? busyLabel : confirmLabel}
        </button>
      </>}
    >
      {children}
      {error && <Failed message={error} />}
      {disabledReason && <p className="mg-note">{disabledReason}</p>}
    </Sheet>
  );
}
