import React, { useState } from 'react';
import type { ItineraryVisit } from '../../src/api/itinerary';
import { errorText } from '../../src/data/errorText';
import { Failed } from './Failed';
import { Sheet } from './Sheet';

const MODES = [['walk', '徒歩'], ['car', '車'], ['train', '電車'], ['bus', 'バス']] as const;

interface MoveSheetProps {
  /** この予定から次へ移る */
  visit: ItineraryVisit;
  nextName: string;
  onSave: (mode: string, minutes: number) => Promise<void>;
  onClose: () => void;
}

/** 移動の手段と時間。手段だけ変えても分は計算し直されないので、両方を送る */
export function MoveSheet({ visit, nextName, onSave, onClose }: MoveSheetProps) {
  const travel = visit.travel_to_next;
  const [mode, setMode] = useState<string>(travel?.mode ?? '');
  const [minutes, setMinutes] = useState(travel?.minutes == null ? '' : String(travel.minutes));
  const [isBusy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const value = Number(minutes);
  const isReady = !!mode && minutes !== '' && Number.isInteger(value) && value >= 0 && value <= 600;

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      await onSave(mode, value);
      onClose();
    } catch (e) {
      setError(errorText(e, '移動を保存できませんでした。'));
      setBusy(false);
    }
  };

  return (
    <Sheet isOpen title="移動を変える" onClose={() => { if (!isBusy) onClose(); }} keepOnBackdrop
      footer={<>
        {!isReady && <p className="mg-note mg-bar-wide">手段を選び、0〜600の分を入れると保存できます。</p>}
        <button type="button" className="mg-button" onClick={onClose} disabled={isBusy}>やめる</button>
        <button type="button" className="mg-button mg-button--primary" onClick={save} disabled={!isReady || isBusy}>
          {isBusy ? '保存しています' : '保存する'}
        </button>
      </>}>
      <p>「{visit.name}」から「{nextName}」まで</p>
      <fieldset className="mg-group">
        <legend>手段</legend>
        <div className="mg-chips mg-chips--even">
          {MODES.map(([key, label]) => (
            <button key={key} type="button" className="mg-chip" aria-pressed={mode === key} onClick={() => setMode(key)}>{label}</button>
          ))}
        </div>
      </fieldset>
      <label className="mg-field">
        <span className="mg-label">時間（分）</span>
        <input className="mg-input" type="number" inputMode="numeric" min="0" max="600" value={minutes}
          onChange={(e: { target: HTMLInputElement }) => setMinutes(e.target.value)} />
      </label>
      <p className="mg-note">時間は、自分で調べた値を入れてください。</p>
      {error && <Failed message={error} />}
    </Sheet>
  );
}
