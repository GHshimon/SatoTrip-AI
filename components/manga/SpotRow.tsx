import React from 'react';
import type { Spot } from '../../types';
import { isGooglePhoto } from '../../src/api/spotPhotos';
import { categoryLabel } from '../../src/data/labels';
import { spotHoursView } from '../../src/data/spotHours';
import { cityOf } from '../../src/data/spotSearch';
import { rememberList } from '../../src/hooks/listPosition';
import { SpotThumb } from '../SpotPhoto';
import { SpotGlyph } from '../design/SpotGlyph';

interface SpotRowProps {
  spot: Spot;
  /** 右の操作（クリップ、外す） */
  action?: React.ReactNode;
  /** 渡すと、まとめて選ぶ形になる */
  check?: { checked: boolean; onChange: () => void };
  /** 地図を出している間は true */
  hideGooglePhoto?: boolean;
  /** 詳細へのリンクを出さない（今は載せていないスポット） */
  unlinked?: boolean;
}

/** スポットの短冊1件 */
export const SpotRow: React.FC<SpotRowProps> = ({ spot, action, check, hideGooglePhoto, unlinked }) => {
  const hasThumbButton = !hideGooglePhoto && isGooglePhoto(spot.image);
  const meta = [cityOf(spot), categoryLabel(spot.category)].filter(Boolean).join('・');
  return (
    <div className={check ? 'mg-row mg-row--check' : 'mg-row'} onClick={check?.onChange}>
      {check && (
        <input type="checkbox" checked={check.checked} aria-label={spot.name}
          onChange={check.onChange} onClick={event => event.stopPropagation()} />
      )}
      <SpotThumb src={spot.image} name={spot.name} hideGooglePhoto={hideGooglePhoto}
        className={hasThumbButton ? 'mg-thumb mg-raise' : 'mg-thumb'} fallback={<SpotGlyph category={spot.category} />} />
      <div className="mg-row-body">
        <p className="mg-row-name">
          {check || unlinked ? spot.name : <a href={`#/spot/${encodeURIComponent(spot.id)}`} onClick={rememberList}>{spot.name}</a>}
        </p>
        <p className="mg-row-meta">{meta}</p>
        {spotHoursView(spot)?.closedToday && <p><span className="mg-tag mg-tag--red">今日は休み</span></p>}
      </div>
      {!check && action}
    </div>
  );
};
