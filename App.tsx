import React, { useState, useEffect, useRef } from 'react';
import { Layout } from './components/Shared';
import { LoginPage } from './pages/LoginPage';
import { ProfilePage } from './pages/ProfilePage';
import { SettingsPage } from './pages/SettingsPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { PlansPage } from './pages/PlansPage';
import { TodayPage } from './pages/TodayPage';
import { readTripCache } from './src/data/tripCache';
import { SpotsPage } from './pages/SpotsPage';
import { SpotDetailPage } from './pages/SpotDetailPage';
import { MySpotsPage } from './pages/MySpotsPage';
import { PlanPage } from './pages/PlanPage';
import { CreatePlanPage } from './pages/CreatePlanPage';
import { PlanItinerary } from './pages/PlanItinerary';
import { LandingPage } from './pages/LandingPage';
import { DesignPreview } from './pages/DesignPreview';
import { AdminDashboard, AdminUsers, AdminSpots, AdminAiSettings, AdminTags } from './pages/AdminPages';
import { TermsOfService, PrivacyPolicy, CommercialTransactionAct, Contact } from './pages/LegalPages';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { AuthProvider, useAuth } from './src/contexts/AuthContext';
import { ToastProvider } from './components/Toast';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PageTitle } from './components/manga/PageTitle';
import { Loading } from './components/manga/Loading';
import { Failed } from './components/manga/Failed';
import { LoginInvite } from './components/manga/LoginInvite';
import './src/design/manga.css';
import './src/design/kit.css';

/** 使わなくなった道の行き先。null ならそのまま */
function redirectTarget(path: string): string | null {
  if (path === '/home') return '/';
  if (path === '/favorites') return '/myspots';
  if (path.startsWith('/hotels/')) return '/plans';
  const edit = path.match(/^(\/plan\/[^/]+)\/edit\/?$/);
  return edit ? edit[1] : null;
}

// Simple Hash Router Implementation
const AppContent: React.FC = () => {
  const [route, setRoute] = useState(window.location.hash.replace('#', '') || '/');
  const { isAuthenticated, isLoading, isUnreachable, refreshUser, user, logout: handleLogout } = useAuth();
  const path = route.split('?')[0];
  const previousPath = useRef(path);
  useEffect(() => {
    if (previousPath.current === path) return;
    previousPath.current = path;
    // 順番と過ごし方の画面は、自分で焦点を決める
    if (/^\/plan\/[^/]+\/(order|stay)(\/|$)/.test(path)) return;
    window.scrollTo(0, 0);
    const title = document.querySelector<HTMLElement>('[data-manga-route-title]') ?? document.querySelector<HTMLElement>('#main h1');
    if (!title) return;
    title.tabIndex = -1;
    title.focus({ preventScroll: true });
  }, [path]);

  // 置き換えるので、戻るボタンに古い道が残らない
  const redirect = redirectTarget(path);
  useEffect(() => {
    if (redirect) window.location.replace(`#${redirect}`);
  }, [redirect]);

  useEffect(() => {
    const handleHashChange = () => {
      setRoute(window.location.hash.replace('#', '') || '/');
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const navigate = (path: string) => {
    window.location.hash = path;
  };

  const onLogout = async () => {
    await handleLogout();
    navigate('/');
  };

  const inLayout = (page: React.ReactNode) => (
    <Layout onNavigate={navigate} currentPath={route} isAuthenticated={isAuthenticated} onLogout={onLogout}>{page}</Layout>
  );

  /** ログインが要る画面。確かめ終わる前に追い出さない */
  const forMember = (title: string, reason: string, page: () => React.ReactNode) => {
    if (isLoading) {
      return inLayout(
        <div className="mg-main mg-main--form">
          <PageTitle title={title} />
          <Loading label="ログインを確かめています。" />
        </div>
      );
    }
    if (!isAuthenticated && isUnreachable) {
      return inLayout(
        <div className="mg-main mg-main--form">
          <PageTitle title={title} />
          <Failed message="サーバーにつながりませんでした。電波を確かめて、もう一度お試しください。" onRetry={refreshUser} />
        </div>
      );
    }
    if (!isAuthenticated) return inLayout(<LoginInvite title={title} reason={reason} />);
    return page();
  };

  const renderPage = () => {
    if (redirect) return null;

    // Admin Routes - Protect
    if (path.startsWith('/admin')) {
      if (!isAuthenticated || user?.role !== 'admin') {
         // Redirect to login if not authenticated or not admin
         return inLayout(<LoginPage />);
      }
      
      if (path === '/admin/users') return <AdminUsers />;
      if (path === '/admin/spots') return <AdminSpots />;
      if (path === '/admin/tags') return <AdminTags />;
      if (path === '/admin/settings') return <AdminAiSettings />;
      return <AdminDashboard />;
    }
    
    // Auth Routes
    if (path === '/login') return inLayout(<LoginPage />);
    // パスワード再設定（メールのリンク: /reset-password?token=...）
    if (path.startsWith('/reset-password')) return inLayout(<ResetPasswordPage />);

    // 新デザインのランディング（自前ヘッダを持つため Layout 外・DESIGN_PROPOSAL §8-3）
    if (path === '/') return <LandingPage isAuthenticated={isAuthenticated} />;
    // デザインシステムのレビュー用ショーケース（開発者向け）
    if (path === '/design-preview') return <DesignPreview />;

    // Static Layout Routes
    if (path === '/plans') return forMember('マイしおり', '作ったしおりを見るには、ログインしてください。',
      () => inLayout(<PlansPage />));
    if (path === '/myspots') return forMember('マイスポット', 'クリップしたスポットを見るには、ログインしてください。',
      () => inLayout(<MySpotsPage />));
    if (path === '/profile') return forMember('プロフィール', 'プロフィールを見るには、ログインしてください。',
      () => inLayout(<ProfilePage />));
    if (path === '/settings') return forMember('設定', '設定を変えるには、ログインしてください。',
      () => inLayout(<SettingsPage />));

    // 法務・情報ページ
    if (path === '/terms') return inLayout(<TermsOfService />);
    if (path === '/privacy') return inLayout(<PrivacyPolicy />);
    if (path === '/legal') return inLayout(<CommercialTransactionAct />);
    if (path === '/contact') return inLayout(<Contact />);

    // Route to Plan Creator
    if (path === '/create') return inLayout(<CreatePlanPage onNavigate={navigate} />);
    
    // Dynamic Routes (Matching logic)
    if (path.startsWith('/plan/')) {
      const parts = path.split('/');
      const planId = parts[2];
      // 当日の画面は、つながらないときも、サーバーが起きるのを待つ間も、最後に読んだ内容を出す
      if (parts[3] === 'today' && !isAuthenticated && (isUnreachable || (isLoading && readTripCache(planId)))) {
        return inLayout(<TodayPage key={planId} planId={planId} />);
      }
      return forMember('しおり', 'しおりを開くには、ログインしてください。', () => {
        // 順番の画面と過ごし方の画面は、日付と保存状態の入った自前のヘッダを持つ。
        // 行き来しても下書きが消えないよう、同じ部品のまま中身だけ替える
        if (parts[3] === 'order' || parts[3] === 'stay') {
          return <PlanItinerary key={planId} planId={planId} onNavigate={navigate}
            stayVisitId={parts[3] === 'stay' ? decodeURIComponent(parts[4] ?? '') : null} />;
        }
        if (parts[3] === 'today') return inLayout(<TodayPage key={planId} planId={planId} />);
        return inLayout(<PlanPage planId={planId} onNavigate={navigate} />);
      });
    }

    if (path.startsWith('/prefecture/')) {
      const area = decodeURIComponent(path.split('/')[2]);
      return inLayout(<SpotsPage key={area} area={area} />);
    }

    if (path.startsWith('/spot/')) {
      const id = decodeURIComponent(path.split('/')[2] ?? '');
      return inLayout(<SpotDetailPage key={id} id={id} />);
    }

    return inLayout(<NotFoundPage />);
  };

  // Special layout for admin to add side-nav
  if (route.startsWith('/admin') && isAuthenticated) {
    return (
       <div className="flex h-screen bg-background-light font-display">
          <aside className="w-64 bg-white border-r border-gray-200 hidden md:flex flex-col">
             <div className="p-6 flex items-center gap-2 border-b border-gray-100 cursor-pointer" onClick={() => navigate('/')}>
                <img src="https://lh3.googleusercontent.com/aida-public/AB6AXuCfMSI_vEQcW6uWaOllfqi75Njj5epUUHan7iKYq2ddAZoSthgXSLKdhXLtyvGQeDOWHCvMIb9zHR29P6R1MHTCyE0GBmQFcmGptEhCWUuL8GTANN3rvEBzwrgvyl2srrrUMRms1iDYE5uxYWZET7_hlJDkiMX5A9SRf5w0qYmIJZMQq94roefVcSp5yXCk6-cjB3diA5SN8xBWRjHxaLVpf_bvPHdIi4cn84z3ACcaFosupiz3lF_kn0umIyl14BROFmriQ29o9iI" className="w-8 h-8" alt="Logo"/>
                <span className="font-bold text-lg">SatoTrip</span>
             </div>
             <nav className="p-4 space-y-1">
                <button onClick={() => navigate('/admin')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg font-medium transition-colors ${route === '/admin' ? 'bg-primary/10 text-primary' : 'text-text-muted hover:bg-gray-50'}`}>
                  <span className="material-symbols-outlined">dashboard</span> ダッシュボード
                </button>
                <button onClick={() => navigate('/admin/spots')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg font-medium transition-colors ${route === '/admin/spots' ? 'bg-primary/10 text-primary' : 'text-text-muted hover:bg-gray-50'}`}>
                  <span className="material-symbols-outlined">place</span> スポット管理
                </button>
                <button onClick={() => navigate('/admin/users')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg font-medium transition-colors ${route === '/admin/users' ? 'bg-primary/10 text-primary' : 'text-text-muted hover:bg-gray-50'}`}>
                  <span className="material-symbols-outlined">group</span> ユーザー管理
                </button>
                <button onClick={() => navigate('/admin/tags')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg font-medium transition-colors ${route === '/admin/tags' ? 'bg-primary/10 text-primary' : 'text-text-muted hover:bg-gray-50'}`}>
                  <span className="material-symbols-outlined">label</span> タグ管理
                </button>
                <button onClick={() => navigate('/admin/settings')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg font-medium transition-colors ${route === '/admin/settings' ? 'bg-primary/10 text-primary' : 'text-text-muted hover:bg-gray-50'}`}>
                  <span className="material-symbols-outlined">settings_suggest</span> AI設定
                </button>
             </nav>
             <div className="mt-auto p-4 border-t border-gray-100">
                <button onClick={() => navigate('/')} className="w-full flex items-center gap-3 px-4 py-3 rounded-lg font-medium text-text-muted hover:bg-gray-50">
                  <span className="material-symbols-outlined">logout</span> サイトに戻る
                </button>
             </div>
          </aside>
          <main className="flex-1 overflow-auto">
             {renderPage()}
          </main>
       </div>
    );
  }

  return renderPage();
};

// Appコンポーネント（AuthProviderとToastProviderでラップ）
const App: React.FC = () => {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <ToastProvider>
          <AppContent />
        </ToastProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
};

export default App;