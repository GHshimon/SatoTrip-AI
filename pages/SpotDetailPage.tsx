import React, { useEffect, useState } from 'react';
import type { Spot } from '../types';
import { SPOT_DISCOVERY_PATH } from '../config';
import { getSpot } from '../src/api/spots';
import { errorText } from '../src/data/errorText';
import { categoryLabel } from '../src/data/labels';
import { mapsUrl, safeHttpUrl, telHref } from '../src/data/spotLinks';
import { spotHoursView } from '../src/data/spotHours';
import { cityOf } from '../src/data/spotSearch';
import { cachedSpot, rememberSpots } from '../src/data/spotsCache';
import { takeOpenedFromList } from '../src/hooks/listPosition';
import { useClips } from '../src/hooks/useClips';
import { useAuth } from '../src/contexts/AuthContext';
import { OpenDataCredit } from '../components/OpenDataInfo';
import { SpotPhoto } from '../components/SpotPhoto';
import { SpotGlyph } from '../components/design/SpotGlyph';
import { AddToTripSheet } from '../components/manga/AddToTripSheet';
import { ClipInvite } from '../components/manga/ClipInvite';
import { Empty } from '../components/manga/Empty';
import { Failed } from '../components/manga/Failed';
import { Icon } from '../components/manga/Icon';
import { Loading } from '../components/manga/Loading';
import { LoginSheet } from '../components/manga/LoginSheet';
import { PageTitle } from '../components/manga/PageTitle';
import { SpotFacts } from '../components/manga/SpotFacts';

export const SpotDetailPage: React.FC<{ id: string }> = ({ id }) => {
  const [spot, setSpot] = useState<Spot | null>(() => cachedSpot(id) ?? null);
  const [failure, setFailure] = useState<{ status?: number; message: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [toAdd, setToAdd] = useState<Spot[]>([]);
  const [isInvited, setInvited] = useState(false);
  const [fromList] = useState(takeOpenedFromList);
  const clips = useClips();
  const { isAuthenticated } = useAuth();

  useEffect(() => {
    let cancelled = false;
    setFailure(null);
    getSpot(id)
      .then(found => { if (!cancelled) { rememberSpots([found]); setSpot(found); } })
      .catch(e => { if (!cancelled) setFailure({ status: e?.status, message: errorText(e, 'スポットを読み込めませんでした。') }); });
    return () => { cancelled = true; };
  }, [id, attempt]);

  // 読み込みのあとに題が現れるので、焦点は自分で移す
  const isReady = !!spot;
  useEffect(() => {
    if (isReady) document.querySelector<HTMLElement>('[data-manga-route-title]')?.focus({ preventScroll: true });
  }, [isReady]);

  const back = fromList
    ? <button type="button" className="mg-link" onClick={() => window.history.back()}><Icon name="back" />戻る</button>
    : <a className="mg-link" href={`#${SPOT_DISCOVERY_PATH}`}><Icon name="back" />スポットの一覧へ</a>;

  if (failure?.status === 404) {
    return (
      <div className="mg-main mg-main--reading">
        <PageTitle title="スポット" />
        <Empty message="このスポットは、今は載せていません。">
          <a className="mg-button" href={`#${SPOT_DISCOVERY_PATH}`}>スポットを探す</a>
        </Empty>
      </div>
    );
  }
  if (!spot) {
    return (
      <div className="mg-main mg-main--reading">
        <PageTitle title="スポット" />
        {failure ? <Failed message={failure.message} onRetry={() => setAttempt(attempt + 1)} /> : <Loading label="スポットを読み込んでいます。" />}
      </div>
    );
  }

  const clipped = clips.ids.has(spot.id);
  const map = mapsUrl(spot);
  const tel = telHref(spot.phone);
  const website = safeHttpUrl(spot.website);

  return (
    <div className="mg-main">
      {back}
      <div className="mg-split">
        <div className="mg-stack">
          <SpotPhoto src={spot.image} alt="" galleryName={spot.name} frameClassName="mg-hero mg-dots"
            fallback={<SpotGlyph category={spot.category} />} />
          <PageTitle title={spot.name} />
          <p className="mg-note">{[categoryLabel(spot.category), cityOf(spot)].filter(Boolean).join('・')}</p>
          {spotHoursView(spot)?.closedToday && <p className="mg-warning">今日は休みの期間です</p>}
          {spot.description && <p>{spot.description}</p>}
          {spot.description && spot.descriptionSource === 'ai' && (
            <p className="mg-fine">紹介文はAIが作成しました。行く前に公式の情報も見てください。</p>
          )}
        </div>
        <div className="mg-stack">
          <section className="mg-section">
            <h2 className="mg-heading">行く前に</h2>
            <SpotFacts spot={spot} />
          </section>
          {(spot.address || map || tel || website) && (
            <section className="mg-section">
              <h2 className="mg-heading">場所</h2>
              {spot.address && <p>{spot.address}</p>}
              <div className="mg-inline">
                {map && <a className="mg-button" href={map} target="_blank" rel="noopener noreferrer">Googleマップで見る<Icon name="external" /></a>}
                {tel && <a className="mg-link" href={tel}>電話 {spot.phone}</a>}
                {website && <a className="mg-link" href={website} target="_blank" rel="noopener noreferrer">公式サイト<Icon name="external" /></a>}
              </div>
            </section>
          )}
          <OpenDataCredit spots={[spot]} />
        </div>
      </div>
      <div className="mg-bar">
        <button type="button" className="mg-button" onClick={() => clips.toggle(spot.id)}>
          <Icon name={clipped ? 'check' : 'clip'} />{clipped ? 'クリップ済み' : 'クリップする'}
        </button>
        <button type="button" className="mg-button mg-button--primary"
          onClick={() => (isAuthenticated ? setToAdd([spot]) : setInvited(true))}>しおりに足す</button>
      </div>
      <ClipInvite spotId={clips.invited} onClose={clips.closeInvite} />
      <LoginSheet isOpen={isInvited} title="しおりに足すには" reason="ログインすると、しおりに予定を足せます。" onClose={() => setInvited(false)} />
      <AddToTripSheet spots={toAdd} onClose={() => setToAdd([])} />
    </div>
  );
};
