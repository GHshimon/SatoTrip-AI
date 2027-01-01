import React, { useEffect, useState } from 'react';
import type { HotelCategory, HotelSearchResult, Plan } from '../../types';
import { getHotelCategories, searchHotels } from '../../src/api/hotels';
import { errorText } from '../../src/data/errorText';
import { prefectureOf, prefecturesIn } from '../../src/data/prefectures';
import { lastDayOf } from '../../src/data/planRequest';
import { todayInJapan } from '../../src/data/spotHours';
import { Failed } from './Failed';
import { Icon } from './Icon';
import { TextField } from './TextField';

const SITES = [['rakuten', '楽天トラベル'], ['yahoo', 'Yahoo!トラベル'], ['jalan', 'じゃらん']] as const;

interface HotelSearchProps {
  plan: Plan;
  /** 選んでいる日の予定。県が複数のしおりで、探す県の初めの値に使う */
  day: number;
  onAddHotel: (name: string) => void;
}

/** 予約サイトで宿を探すリンク。日付と人数は、しおりの値を送る */
export function HotelSearch({ plan, day, onAddHotel }: HotelSearchProps) {
  const [categories, setCategories] = useState<HotelCategory[]>([]);
  const [category, setCategory] = useState('');
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const [result, setResult] = useState<HotelSearchResult | null>(null);
  const [error, setError] = useState('');
  const [isBusy, setBusy] = useState(false);

  useEffect(() => {
    getHotelCategories().then(setCategories).catch(() => setCategories([]));
  }, []);

  const areas = prefecturesIn(plan.area);
  const dayAreas = plan.spots.filter(s => s.day === day).map(s => prefectureOf(s.spot?.area, s.spot?.address));
  const area = areas.length > 1
    ? picked ?? [...dayAreas].reverse().find(pref => pref && areas.includes(pref)) ?? areas[0]
    : plan.area;
  const { checkInDate } = plan;
  // 保存された最後の日は、日数と食い違うことがあるので使わない
  const checkOutDate = checkInDate && plan.days > 1 ? lastDayOf(checkInDate, plan.days) : undefined;
  // 過ぎた日や日帰りを送ると、サーバーがリンクを作らない
  const sendDates = !!checkInDate && !!checkOutDate && checkInDate >= todayInJapan();

  const search = async () => {
    setBusy(true);
    setError('');
    try {
      setResult(await searchHotels({
        area,
        category: category || undefined,
        hotelName: name.trim() || undefined,
        checkIn: sendDates ? checkInDate : undefined,
        checkOut: sendDates ? checkOutDate : undefined,
        numGuests: plan.people,
      }));
    } catch (e) {
      setError(errorText(e, '宿を探せませんでした。'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <details className="mg-section">
      <summary className="mg-link">宿を探す</summary>
      <div className="mg-stack">
        {areas.length > 1 ? (
          <fieldset className="mg-group">
            <legend>探す県</legend>
            <div className="mg-chips">
              {areas.map(pref => (
                <button key={pref} type="button" className="mg-chip" aria-pressed={pref === area}
                  onClick={() => { setPicked(pref); setResult(null); }}>{pref}</button>
              ))}
            </div>
          </fieldset>
        ) : <p>探す地域: {area}</p>}
        {categories.length > 0 && (
          <fieldset className="mg-group">
            <legend>宿の種類</legend>
            <div className="mg-chips">
              {categories.map(c => (
                <button key={c.name} type="button" className="mg-chip" aria-pressed={c.name === category}
                  onClick={() => { setCategory(c.name === category ? '' : c.name); setResult(null); }}>{c.name}</button>
              ))}
            </div>
            {category && <p className="mg-note">{categories.find(c => c.name === category)?.description}</p>}
          </fieldset>
        )}
        <TextField label="宿の名前（なくても探せます）" value={name} onChange={e => { setName(e.target.value); setResult(null); }} />
        <p className="mg-note">
          {sendDates ? `しおりの日付と${plan.people}人で探します。` : `${plan.people}人で探します。日付は予約サイトで選んでください。`}
        </p>
        <button type="button" className="mg-button" onClick={search} disabled={isBusy}>
          {isBusy ? '探しています' : '予約サイトで探す'}
        </button>
        {error && <Failed message={error} onRetry={search} />}
        {result && (
          <div className="mg-stack mg-stack--tight">
            {SITES.map(([key, label]) => {
              const link = result.links[key];
              if (!link) return null;
              if (link.error) return <p key={key} className="mg-note">{label}: {link.error}</p>;
              return (
                <a key={key} className="mg-button" href={link.link} target="_blank" rel="noopener noreferrer">
                  {label}で探す<Icon name="external" />
                </a>
              );
            })}
          </div>
        )}
        <button type="button" className="mg-link" onClick={() => onAddHotel(name.trim())}>載せている宿をしおりに足す</button>
      </div>
    </details>
  );
}
