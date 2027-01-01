import React, { useEffect, useId, useRef } from 'react';
import { Icon } from './Icon';

interface SheetProps {
  isOpen: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  /** 入力の途中は、背景を押しても閉じない */
  keepOnBackdrop?: boolean;
}

/** 下から出る面（広い画面ではまん中）。後ろを動かさないのは kit.css がする */
export function Sheet(props: SheetProps) {
  return props.isOpen ? <OpenSheet {...props} /> : null;
}

function OpenSheet({ title, onClose, children, footer, keepOnBackdrop }: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const pressedBackdrop = useRef(false);

  useEffect(() => {
    const dialog = ref.current!;
    const opener = document.activeElement as HTMLElement | null;
    dialog.showModal();
    return () => {
      dialog.close();
      opener?.focus();
    };
  }, []);

  const isOutside = (event: React.MouseEvent) => {
    const box = ref.current!.getBoundingClientRect();
    return event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
  };

  return (
    <dialog
      ref={ref}
      className="mg-sheet st-manga"
      aria-labelledby={titleId}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      // ブラウザが自分で閉じたときも状態を合わせる。開き直した直後に届く通知は無視する
      onClose={() => { if (ref.current && !ref.current.open) onClose(); }}
      onMouseDown={(event) => { pressedBackdrop.current = isOutside(event); }}
      onClick={(event) => {
        // 中から外へなぞって離したときは閉じない
        if (!keepOnBackdrop && pressedBackdrop.current && event.target === ref.current && isOutside(event)) onClose();
      }}
    >
      <div className="mg-sheet-head">
        <h2 id={titleId}>{title}</h2>
        <button type="button" className="mg-icon-button" aria-label="閉じる" onClick={onClose}>
          <Icon name="close" />
        </button>
      </div>
      <div className="mg-stack">{children}</div>
      {footer && <div className="mg-bar">{footer}</div>}
    </dialog>
  );
}
