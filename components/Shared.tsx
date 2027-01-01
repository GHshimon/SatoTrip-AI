import React, { useEffect, useRef } from 'react';
import { useAuth } from '../src/hooks/useAuth';
import { SPOT_DISCOVERY_PATH } from '../config';
import brandMark from '../assets/manga/brand-mark.png';

interface HeaderProps {
  onNavigate: (path: string) => void;
  currentPath: string;
  isAuthenticated: boolean;
  onLogout: () => void;
}

const NAV_ITEMS = [
  { label: 'スポットを探す', path: SPOT_DISCOVERY_PATH },
  { label: 'マイスポット', path: '/myspots' },
  { label: 'マイしおり', path: '/plans' },
];

export const Header: React.FC<HeaderProps> = ({ currentPath, isAuthenticated, onLogout }) => {
  const { user } = useAuth();
  const menu = useRef<HTMLDetailsElement>(null);
  const path = currentPath.split('?')[0];
  const current = (target: string) => (path === target ? 'page' as const : undefined);
  const closeMenu = () => { if (menu.current) menu.current.open = false; };

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (menu.current?.open && !menu.current.contains(event.target as Node)) closeMenu();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !menu.current?.open) return;
      closeMenu();
      menu.current.querySelector('summary')?.focus();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  useEffect(closeMenu, [currentPath]);

  const items = isAuthenticated
    ? [
        ...NAV_ITEMS,
        { label: 'プランを作る', path: '/create' },
        { label: 'プロフィール', path: '/profile' },
        { label: '設定', path: '/settings' },
        ...(user?.role === 'admin' ? [{ label: '管理画面', path: '/admin' }] : []),
      ]
    : [
        NAV_ITEMS[0],
        { label: 'プランを作る', path: '/create' },
        { label: 'ログインする', path: '/login' },
        { label: '新しく登録する', path: '/login?mode=register' },
      ];

  return (
    <header className="mg-header">
      <div>
        <a className="manga-brand" href="#/">
          <img src={brandMark} width={177} height={76} alt="" />
          <span><strong>SatoTrip</strong><small>サトリップ</small></span>
        </a>
        <nav className="mg-nav" aria-label="主な画面">
          {NAV_ITEMS.map((item) => (
            <a key={item.path} href={`#${item.path}`} aria-current={current(item.path)}>{item.label}</a>
          ))}
        </nav>
        {path !== '/create' && (
          <a className="mg-button mg-button--primary mg-header-create" href="#/create">プランを作る</a>
        )}
        <details className="manga-menu" ref={menu}>
          <summary aria-label="メニュー"><span className="manga-menu-icon" aria-hidden="true" /></summary>
          <nav aria-label="メインメニュー">
            {items.map((item) => (
              <a key={item.path} href={`#${item.path}`} aria-current={current(item.path)} onClick={closeMenu}>{item.label}</a>
            ))}
            {isAuthenticated && (
              <button type="button" onClick={() => { closeMenu(); onLogout(); }}>ログアウトする</button>
            )}
          </nav>
        </details>
      </div>
    </header>
  );
};

export const Layout: React.FC<{
  children: React.ReactNode;
  onNavigate: (path: string) => void;
  currentPath: string;
  isAuthenticated?: boolean;
  onLogout?: () => void;
}> = ({ children, onNavigate, currentPath, isAuthenticated = false, onLogout = () => {} }) => {
  const main = useRef<HTMLElement>(null);
  return (
    <div className="mg-page st-manga">
      {/* ハッシュルーターなので、href="#main" のリンクにはできない */}
      <button type="button" className="mg-button mg-skip" onClick={() => main.current?.focus()}>本文へ移る</button>
      <Header onNavigate={onNavigate} currentPath={currentPath} isAuthenticated={isAuthenticated} onLogout={onLogout} />
      <main id="main" ref={main} tabIndex={-1}>
        {children}
      </main>
      <footer className="mg-footer">
        <div>
          <a href="#/terms">利用規約</a>
          <a href="#/privacy">プライバシー</a>
          <a href="#/legal">特定商取引法に基づく表記</a>
          <a href="#/contact">お問い合わせ</a>
          <small>© {new Date().getFullYear()} SatoTrip</small>
        </div>
      </footer>
    </div>
  );
};
