import React, { createContext, useContext, useState, useCallback, useEffect, useRef, ReactNode } from 'react';
import { Icon } from './manga/Icon';

export type ToastType = 'success' | 'error' | 'warning' | 'info';

export interface ToastAction {
  label: string;
  onClick: () => void;
}

/** 数字は今までどおり表示する時間（ミリ秒）。0 は閉じるまで残す */
export type ToastOptions = number | { duration?: number; action?: ToastAction | ToastAction[] };

export interface Toast {
  id: string;
  type: ToastType;
  message: string;
  duration: number;
  actions: ToastAction[];
}

interface ToastContextType {
  showToast: (type: ToastType, message: string, options?: ToastOptions) => void;
  showSuccess: (message: string, options?: ToastOptions) => void;
  showError: (message: string, options?: ToastOptions) => void;
  showWarning: (message: string, options?: ToastOptions) => void;
  showInfo: (message: string, options?: ToastOptions) => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

export const useToast = () => {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within ToastProvider');
  }
  return context;
};

const ToastItem: React.FC<{ toast: Toast; onClose: (id: string) => void }> = ({ toast, onClose }) => {
  const [isHovered, setHovered] = useState(false);
  const [hasFocus, setFocus] = useState(false);
  const isHeld = isHovered || hasFocus;

  // 指が乗っている間と、中に焦点がある間は消さない
  useEffect(() => {
    if (isHeld || toast.duration <= 0) return;
    const timer = setTimeout(() => onClose(toast.id), toast.duration);
    return () => clearTimeout(timer);
  }, [isHeld, toast.id, toast.duration, onClose]);

  return (
    <div
      className={toast.type === 'error' ? 'mg-toast mg-toast--error' : 'mg-toast'}
      role={toast.type === 'error' ? 'alert' : 'status'}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocus={() => setFocus(true)}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setFocus(false); }}
    >
      {toast.type === 'warning' && <Icon name="warning" />}
      <p>{toast.message}</p>
      {toast.actions.map((action) => (
        <button key={action.label} type="button" className="mg-link" onClick={() => { onClose(toast.id); action.onClick(); }}>
          {action.label}
        </button>
      ))}
      <button type="button" className="mg-icon-button" aria-label="閉じる" onClick={() => onClose(toast.id)}>
        <Icon name="close" />
      </button>
    </div>
  );
};

export const ToastProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const count = useRef(0);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((toast) => toast.id !== id));
  }, []);

  const showToast = useCallback((type: ToastType, message: string, options?: ToastOptions) => {
    const { duration, action } = typeof options === 'number' ? { duration: options, action: undefined } : options ?? {};
    const actions = (action ? [action].flat() : []).slice(0, 2);
    const toast: Toast = {
      id: String(++count.current),
      type,
      message,
      actions,
      duration: duration ?? (type === 'error' ? 0 : actions.length ? 8000 : 5000),
    };
    // 同じ文は重ねない。一度に出すのは2つまで
    setToasts((prev) => [...prev.filter((t) => t.message !== message), toast].slice(-2));
  }, []);

  const showSuccess = useCallback((message: string, options?: ToastOptions) => showToast('success', message, options), [showToast]);
  const showError = useCallback((message: string, options?: ToastOptions) => showToast('error', message, options), [showToast]);
  const showWarning = useCallback((message: string, options?: ToastOptions) => showToast('warning', message, options), [showToast]);
  const showInfo = useCallback((message: string, options?: ToastOptions) => showToast('info', message, options), [showToast]);

  return (
    <ToastContext.Provider value={{ showToast, showSuccess, showError, showWarning, showInfo }}>
      {children}
      <div className="mg-toasts st-manga">
        {toasts.map((toast) => <ToastItem key={toast.id} toast={toast} onClose={removeToast} />)}
      </div>
    </ToastContext.Provider>
  );
};
