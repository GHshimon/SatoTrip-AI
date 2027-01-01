import { useState } from 'react';
import brandMark from '../assets/manga/brand-mark.png';
import coverPanels from '../assets/manga/cover-panels.webp';
import coverPanelsSmall from '../assets/manga/cover-panels-small.webp';
import { SPOT_DISCOVERY_PATH } from '../config';
import CategoryGlyph from '../components/design/CategoryGlyph';
import { CATEGORY_TOKENS, type HobbyCategory } from '../src/design/tokens';
import '../src/design/manga.css';

const HOBBIES: [HobbyCategory, string][] = [
  ['touring', '峠・湧水・道の駅'],
  ['cafe', '焙煎所・器・古民家'],
  ['sauna', '外気浴・水風呂・整い'],
  ['photo', '黄金時間・棚田・廃線'],
  ['history', '宿場・城下・古社'],
  ['nature', '苔・滝・原生林'],
  ['food', '郷土食・名水・市場'],
  ['art', '窯元・美術館・工房'],
];

function MangaIcon({ name }: { name: 'pin' | 'calendar' | 'bookmark' | 'arrow' }) {
  return <span aria-hidden="true" className={`manga-icon manga-icon--${name}`} />;
}

export function LandingPage({ isAuthenticated }: { isAuthenticated: boolean }) {
  const [dark, setDark] = useState(false);

  return (
    <div className={`st-manga manga-cover${dark ? ' st-theme-dark' : ''}`}>
      <header className="manga-header">
        <a className="manga-brand" href="#/">
          <img src={brandMark} width={177} height={76} alt="" />
          <span><strong>SatoTrip</strong><small>サトリップ</small></span>
        </a>
        <details className="manga-menu">
          <summary aria-label="メニュー"><span className="manga-menu-icon" aria-hidden="true" /></summary>
          <nav aria-label="メインメニュー">
            <a href="#/plans">マイしおり</a>
            <a href="#/myspots">マイスポット</a>
            <a href={isAuthenticated ? '#/create' : '#/login'}>{isAuthenticated ? 'プランを作る' : 'ログインする'}</a>
            <button type="button" aria-pressed={dark} onClick={() => setDark(!dark)}>ダーク表示</button>
          </nav>
        </details>
      </header>

      <main>
        <section className="manga-front">
          <div className="manga-illustration">
            <h1 className="manga-headline" data-manga-route-title tabIndex={-1}><span>寄り道から、</span><span>旅がはじまる。</span></h1>
            <img src={coverPanels} width={1018} height={1041}
              srcSet={coverPanelsSmall + ' 560w, ' + coverPanels + ' 1018w'}
              sizes="(max-width: 40.5rem) calc(100vw - 1.5rem), 39rem"
              alt="黄色い帽子の旅人が電車の窓を眺め、カフェと渓流に立ち寄る3コマ" fetchPriority="high" />
          </div>
          <nav className="manga-actions" aria-label="旅をはじめる">
            <a className="manga-action" href={'#' + SPOT_DISCOVERY_PATH}>
              <MangaIcon name="pin" /><span>スポットを探す</span><MangaIcon name="arrow" />
            </a>
            <a className="manga-action manga-action--primary" href="#/create">
              <MangaIcon name="calendar" /><span>旅のプランを作る</span><MangaIcon name="arrow" />
            </a>
          </nav>
          <div className="manga-clip-guide">
            <a href={'#' + SPOT_DISCOVERY_PATH}><MangaIcon name="bookmark" /><span>気になる場所を<br />クリップ</span></a>
            <span aria-hidden="true" className="manga-guide-arrow">→</span>
            <span><MangaIcon name="calendar" /><strong>自分の旅に</strong></span>
          </div>
        </section>

        <section className="manga-hobbies" aria-labelledby="manga-hobbies-title">
          <h2 id="manga-hobbies-title">「何をしたいか」から、旅をはじめる。</h2>
          <div className="manga-hobby-grid">
            {HOBBIES.map(([key, note]) => (
              <a key={key} href={`#/create?hobby=${key}`} className="manga-hobby">
                <CategoryGlyph category={key} size={30} color={CATEGORY_TOKENS[key].chip} />
                <span><strong>{CATEGORY_TOKENS[key].label}</strong><small>{note}</small></span>
              </a>
            ))}
          </div>
        </section>
      </main>

      <footer className="manga-footer"><span>SatoTrip</span><a href="#/plans">マイしおりを見る</a></footer>
    </div>
  );
}
