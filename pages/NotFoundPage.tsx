import { PageTitle } from '../components/manga/PageTitle';
import { Empty } from '../components/manga/Empty';
import { SPOT_DISCOVERY_PATH } from '../config';

export function NotFoundPage() {
  return (
    <div className="mg-main mg-main--form">
      <PageTitle title="ページが見つかりません" />
      <Empty message="この先は、まだ道がないようです。">
        <a className="mg-button mg-button--primary" href={`#${SPOT_DISCOVERY_PATH}`}>スポットを探す</a>
        <a className="mg-button" href="#/">表紙へ</a>
      </Empty>
    </div>
  );
}
