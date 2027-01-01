import { PageTitle } from './PageTitle';
import { loginPath } from '../../src/data/loginPath';

/** ログインが要る画面で、ログインしていないときに出す。戻る先は今の場所 */
export function LoginInvite({ title, reason }: { title: string; reason: string }) {
  const login = loginPath(window.location.hash.replace('#', ''));
  const register = `${login}${login.includes('?') ? '&' : '?'}mode=register`;
  return (
    <div className="mg-main mg-main--form">
      <PageTitle title={title} />
      <div className="mg-stack">
        <p>{reason}</p>
        <a className="mg-button mg-button--primary mg-button--large" href={`#${login}`}>ログインする</a>
        <a className="mg-button" href={`#${register}`}>新しく登録する</a>
      </div>
    </div>
  );
}
