import React, { useEffect, useState } from 'react';
import type { Spot } from '../types';
import { SPOT_DISCOVERY_PATH } from '../config';
import { getFavoriteSpots } from '../src/api/favorites';
import { errorText } from '../src/data/errorText';
import { isPublished } from '../src/data/published';
import { rememberSpots } from '../src/data/spotsCache';
import { useClips } from '../src/hooks/useClips';
import { ClipButton } from '../components/manga/ClipButton';
import { Empty } from '../components/manga/Empty';
import { Failed } from '../components/manga/Failed';
import { Loading } from '../components/manga/Loading';
import { PageTitle } from '../components/manga/PageTitle';
import { SelectToggle } from '../components/manga/SelectToggle';
import { SpotBrowser } from '../components/manga/SpotBrowser';
import { SpotRow } from '../components/manga/SpotRow';

/** これ以下なら、検索と絞り込みは出さない */
const FEW = 5;

export function MySpotsPage() {
  // クリップを外した行は、次に開くまで残す（押し間違いで行が飛ばないように）
  const [spots, setSpots] = useState<Spot[] | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const clips = useClips();

  useEffect(() => {
    let cancelled = false;
    setError('');
    const mark = clips.beginLoad();
    getFavoriteSpots()
      .then(loaded => {
        if (cancelled) return;
        rememberSpots(loaded);
        clips.load(loaded.map(spot => spot.id), mark);
        setSpots(loaded);
      })
      .catch(e => { if (!cancelled) setError(errorText(e, 'マイスポットを読み込めませんでした。')); });
    return () => { cancelled = true; };
  }, [attempt]);

  const published = spots?.filter(isPublished) ?? [];
  const unpublished = spots?.filter(spot => !isPublished(spot)) ?? [];

  return (
    <div className="mg-main mg-main--list">
      <PageTitle title="マイスポット">{published.length > 0 && <SelectToggle />}</PageTitle>
      {!spots ? (error ? <Failed message={error} onRetry={() => setAttempt(attempt + 1)} /> : <Loading label="マイスポットを読み込んでいます。" />)
        : !spots.length ? (
          <Empty message="まだクリップがありません。">
            <div className="mg-stack">
              <p>気になるスポットのリボンを押すと、ここに集まります。</p>
              <a className="mg-button mg-button--primary" href={`#${SPOT_DISCOVERY_PATH}`}>スポットを探す</a>
            </div>
          </Empty>
        ) : (
          <div className="mg-stack">
            {published.length > 0 && <SpotBrowser spots={published} showSearch={published.length > FEW} />}
            {unpublished.length > 0 && (
              <section className="mg-section">
                <h2 className="mg-heading">今は載せていないスポット</h2>
                <div className="mg-rows mg-rows--wide">
                  {unpublished.map(spot => (
                    <SpotRow key={spot.id} spot={spot} unlinked
                      action={<ClipButton name={spot.name} clipped={clips.ids.has(spot.id)} onClick={() => clips.toggle(spot.id)} />} />
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
    </div>
  );
}
