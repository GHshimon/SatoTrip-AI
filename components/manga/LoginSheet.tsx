import React from 'react';
import { Sheet } from './Sheet';
import { loginPath } from '../../src/data/loginPath';

interface LoginSheetProps {
  isOpen: boolean;
  title: string;
  reason: string;
  /** ログインか登録へ進む直前 */
  onProceed?: () => void;
  onClose: () => void;
}

/** 見ている画面のまま、ログインを誘う。戻る先は今の場所 */
export function LoginSheet({ isOpen, title, reason, onProceed, onClose }: LoginSheetProps) {
  const login = loginPath(window.location.hash.replace('#', ''));
  const register = `${login}${login.includes('?') ? '&' : '?'}mode=register`;
  return (
    <Sheet isOpen={isOpen} title={title} onClose={onClose}>
      <p>{reason}</p>
      <a className="mg-button mg-button--primary mg-button--large" href={`#${login}`} onClick={onProceed}>ログインする</a>
      <a className="mg-button" href={`#${register}`} onClick={onProceed}>新しく登録する</a>
      <button type="button" className="mg-link" onClick={onClose}>あとで</button>
    </Sheet>
  );
}
