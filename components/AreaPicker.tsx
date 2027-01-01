import React, { useState } from 'react';
import { groupByPrefecture, prefectureOf, PREFECTURES, REGIONS, sortAreas, TILES } from '../src/data/prefectures';
import type { Spot } from '../types';
import '../src/design/manga.css';
import '../src/design/area.css';

/** 選んだ県を赤く塗った日本地図。県の名前は必ず文字でも出すので、読み上げには渡さない */
export const JapanTiles: React.FC<{ areas: string[] }> = ({ areas }) => (
  <svg className="area-map" viewBox="0 0 140 130" aria-hidden="true" focusable="false">
    {/* 塗った四角の縁が隠れないよう、選んだ県を後に描く */}
    {[...PREFECTURES].sort((a, b) => Number(areas.includes(a)) - Number(areas.includes(b))).map(name => {
      const [x, y, w = 1, h = 1] = TILES[name];
      return (
        <rect
          key={name} data-pref={name} x={x * 10 + 1} y={y * 10 + 1} width={w * 10 - 1} height={h * 10 - 1} rx="1.5"
          className={areas.includes(name) ? 'area-tile area-tile--on' : 'area-tile'}
        />
      );
    })}
  </svg>
);

interface AreaPickerProps {
  /** 選んでいる都道府県 */
  areas: string[];
  onChange: (areas: string[]) => void;
  /** プランに入れるために選んだスポット */
  spots: Spot[];
  onRemoveSpots: (ids: string[]) => void;
  /** 都道府県ごとの登録スポット数。まだ分からないときは null */
  registered: Record<string, number> | null;
  /** 前の入力で選んでいて、今回のスポットには無い都道府県 */
  previousAreas: string[];
}

/**
 * 行き先の都道府県を選ぶ。いくつでも選べる。
 * 選んだ県は、下の一覧でどの地方を開いていても、いつも上に出す。
 */
export const AreaPicker: React.FC<AreaPickerProps> = ({ areas, onChange, spots, onRemoveSpots, registered, previousAreas }) => {
  const [regionId, setRegionId] = useState(
    () => (REGIONS.find(region => region.prefs.some(pref => areas.includes(pref))) ?? REGIONS[REGIONS.length - 1]).id
  );
  const region = REGIONS.find(r => r.id === regionId)!;

  const { counts, unknown } = groupByPrefecture(spots);
  const leftOut = sortAreas(Object.keys(counts)).filter(pref => !areas.includes(pref));
  const empty = registered ? areas.filter(pref => !registered[pref] && !counts[pref]) : [];
  const usable = sortAreas([...areas.filter(pref => !empty.includes(pref)), ...leftOut]);
  const suggested = previousAreas.filter(pref => !areas.includes(pref) && !leftOut.includes(pref));

  const add = (...prefs: string[]) => onChange(sortAreas([...areas, ...prefs]));
  const remove = (pref: string) => onChange(areas.filter(name => name !== pref));
  const removeSpotsIn = (pref: string) =>
    onRemoveSpots(spots.filter(spot => prefectureOf(spot.area, spot.address) === pref).map(spot => spot.id));

  return (
    <div className="st-manga area-picker">
      <section className="area-selected" aria-labelledby="area-selected-title">
        <div>
          <h3 id="area-selected-title">選んだ行き先</h3>
          {areas.length > 0 ? (
            <ul>
              {areas.map(pref => (
                <li key={pref}>
                  <span><strong>{pref}</strong>{counts[pref] && <small>{counts[pref]}か所</small>}</span>
                  <button type="button" onClick={() => remove(pref)} aria-label={`${pref}を外す`}>×</button>
                </li>
              ))}
            </ul>
          ) : (
            <p>まだ選んでいません。</p>
          )}
        </div>
        <JapanTiles areas={areas} />
      </section>

      <div className="area-notes" role="status">
        {leftOut.map(pref => (
          <div key={pref} className="area-note">
            <p>{pref}で選んだ{counts[pref]}か所は、プランに残ります。</p>
            <button type="button" onClick={() => add(pref)}>{pref}に戻す</button>
            <button type="button" onClick={() => removeSpotsIn(pref)}>スポットも外す</button>
          </div>
        ))}
        {unknown.length > 0 && (
          <div className="area-note">
            <p>「{unknown.map(spot => spot.name).join('」「')}」は、住所から県が分かりませんでした。その県を下から選んでください。</p>
          </div>
        )}
        {empty.length > 0 && (
          <div className="area-note">
            <p>
              {empty.join('と')}には、まだ登録したスポットがありません。
              {usable.length > 0 ? `今は${usable.join('と')}だけの予定になります。` : 'スポットのある県も選んでください。'}
            </p>
          </div>
        )}
        {suggested.length > 0 && (
          <div className="area-note">
            <p>前は{suggested.join('と')}を選んでいました。</p>
            <button type="button" onClick={() => add(...suggested)}>{suggested.join('と')}も入れる</button>
          </div>
        )}
      </div>

      <div role="group" aria-labelledby="area-region-title">
        <h3 id="area-region-title">都道府県を選ぶ<small>いくつでも選べます</small></h3>
        <div className="area-regions">
          {REGIONS.map(r => {
            const count = r.prefs.filter(pref => areas.includes(pref)).length;
            return (
              <button key={r.id} type="button" aria-pressed={r.id === regionId} onClick={() => setRegionId(r.id)}>
                {r.name}
                {count > 0 && <span aria-label={`${count}つ選択中`}>{count}</span>}
              </button>
            );
          })}
        </div>
        <div className="area-prefs">
          {region.prefs.map(pref => {
            const selected = areas.includes(pref);
            return (
              <button key={pref} type="button" aria-pressed={selected} onClick={() => (selected ? remove(pref) : add(pref))}>
                <span>{selected && <i aria-hidden="true">✓</i>}{pref}</span>
                {registered && <small>{registered[pref] ? `${registered[pref]}か所` : '準備中'}</small>}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

/** プランに入れるために選んだスポット。開くと、1か所ずつ外せる */
export const PickedSpots: React.FC<{ spots: Spot[]; onRemove: (ids: string[]) => void }> = ({ spots, onRemove }) => {
  if (spots.length === 0) return null;
  return (
    <details className="st-manga area-spots">
      <summary>選んだスポット {spots.length}か所を入れて作ります</summary>
      <ul>
        {spots.map(spot => (
          <li key={spot.id}>
            <span><strong>{spot.name}</strong><small>{spot.area}</small></span>
            <button type="button" onClick={() => onRemove([spot.id])} aria-label={`「${spot.name}」を外す`}>外す</button>
          </li>
        ))}
      </ul>
    </details>
  );
};
