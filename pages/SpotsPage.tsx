import React, { useCallback, useEffect, useState } from 'react';
import type { Spot } from '../types';
import { SPOT_DISCOVERY_PATH } from '../config';
import { getSpotsByArea } from '../src/api/spots';
import { errorText } from '../src/data/errorText';
import { cachedArea, rememberSpots } from '../src/data/spotsCache';
import { Empty } from '../components/manga/Empty';
import { Failed } from '../components/manga/Failed';
import { Loading } from '../components/manga/Loading';
import { PageTitle } from '../components/manga/PageTitle';
import { SelectToggle } from '../components/manga/SelectToggle';
import { SpotBrowser } from '../components/manga/SpotBrowser';

const PAGE = 100;

/** 1回で100件までなので、ちょうど100件返ったら続きを読む */
async function loadArea(area: string): Promise<Spot[]> {
  const spots: Spot[] = [];
  for (let skip = 0; ; skip += PAGE) {
    const page = await getSpotsByArea(area, skip, PAGE);
    spots.push(...page);
    if (page.length < PAGE) return spots;
  }
}

export const SpotsPage: React.FC<{ area: string }> = ({ area }) => {
  const [spots, setSpots] = useState<Spot[] | null>(() => cachedArea(area) ?? null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    setError('');
    return loadArea(area)
      .then(loaded => { rememberSpots(loaded, area); return loaded; });
  }, [area]);

  useEffect(() => {
    let cancelled = false;
    load()
      .then(loaded => { if (!cancelled) setSpots(loaded); })
      .catch(e => { if (!cancelled) setError(errorText(e, 'スポットを読み込めませんでした。')); });
    return () => { cancelled = true; };
  }, [load]);

  const retry = () => load().then(setSpots).catch(e => setError(errorText(e, 'スポットを読み込めませんでした。')));

  return (
    <div className="mg-main mg-main--list">
      <PageTitle title={`${area}のスポット`}>{!!spots?.length && <SelectToggle />}</PageTitle>
      {!spots ? (error ? <Failed message={error} onRetry={retry} /> : <Loading label="スポットを読み込んでいます。" />)
        : !spots.length ? (
          <Empty message={`${area}のスポットは、まだ載せていません。`}>
            <a className="mg-button" href={`#${SPOT_DISCOVERY_PATH}`}>鹿児島県のスポットを見る</a>
          </Empty>
        ) : <SpotBrowser spots={spots} allowMap />}
    </div>
  );
};
