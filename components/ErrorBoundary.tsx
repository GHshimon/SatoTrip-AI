import { Component, ErrorInfo, ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

/**
 * アプリ全体を囲むエラーバウンダリ。
 * 子コンポーネントのレンダリング中に例外が発生しても、画面全体が真っ白になるのを防ぎ、
 * フォールバックUI（再読み込み／トップへ戻る）を表示する。
 * ※React のエラーバウンダリはクラスコンポーネントでのみ実装可能。
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  // このプロジェクトには @types/react が無く基底クラスの props/state 型が解決されないため、
  // ここで明示的に宣言する（declare は型のみで実行コードには影響しない）。
  declare props: ErrorBoundaryProps;
  state: ErrorBoundaryState = { hasError: false, error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // 本番では監視サービス等へ送る想定。ここではコンソールに記録するに留める。
    console.error('ErrorBoundary caught an error:', error, info?.componentStack);
  }

  handleReload = () => {
    window.location.reload();
  };

  handleGoHome = () => {
    // ハッシュルーターのためトップへ遷移してから再読み込みし、壊れた状態をリセットする
    window.location.hash = '#/';
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      // ほかの部品に頼らない。部品の失敗で、この画面まで壊れないように
      return (
        <div className="mg-page st-manga">
          <div className="mg-main mg-main--form">
            <div className="mg-title">
              <h1><span>画面を表示できませんでした</span></h1>
            </div>
            <div className="mg-stack">
              <p>読み込み直すか、表紙からやり直してください。</p>
              <button type="button" className="mg-button mg-button--primary mg-button--large" onClick={this.handleReload}>
                読み込み直す
              </button>
              <button type="button" className="mg-button" onClick={this.handleGoHome}>
                表紙へ
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
