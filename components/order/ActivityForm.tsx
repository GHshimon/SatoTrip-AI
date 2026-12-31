import React, { useEffect, useRef, useState } from 'react';
import type { Activity } from '../../src/api/itinerary';

interface ActivityFormProps {
  /** 直すとき。新しく書くときは null */
  editing: Activity | null;
  /** ほかの過ごし方の名前。同じ名前は、合計が二重に見えるので使えない */
  takenNames: string[];
  onSubmit: (activity: Activity) => void;
  onCancel: () => void;
}

/** 過ごし方を、自分の予定として書く。時間が分からなければ空のままにできる */
export const ActivityForm: React.FC<ActivityFormProps> = ({ editing, takenNames, onSubmit, onCancel }) => {
  const [name, setName] = useState(editing?.name ?? '');
  const [minutes, setMinutes] = useState(editing?.minutes?.toString() ?? '');
  const firstInput = useRef<HTMLInputElement>(null);
  const trimmed = name.trim();
  const isTaken = takenNames.includes(trimmed);

  useEffect(() => { firstInput.current?.focus(); }, []);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!trimmed || isTaken) return;
    onSubmit({ name: trimmed, minutes: minutes === '' ? null : Number(minutes) });
  };

  return (
    <form className="stay-form" onSubmit={submit} aria-label={editing ? `「${editing.name}」を直す` : '過ごし方を書く'}>
      <label>
        <span>すること</span>
        <input ref={firstInput} className="stay-input" required maxLength={60} placeholder="例：買い物"
          value={name} onChange={event => setName(event.target.value)} />
      </label>
      <label>
        <span>かかる時間（分）</span>
        <input className="stay-input" type="number" inputMode="numeric" min={1} max={720} step={1} aria-describedby="stay-form-hint"
          value={minutes} onChange={event => setMinutes(event.target.value)} />
      </label>
      <p id="stay-form-hint">分からなければ、時間は空のままにできます。</p>
      {isTaken && <p role="alert" className="order-warning">「{trimmed}」は、もう書いてあります。</p>}
      <div className="order-actions">
        <button type="button" className="order-button" onClick={onCancel}>やめる</button>
        <button type="submit" className="order-button stay-form-submit" disabled={!trimmed || isTaken}>{editing ? '直す' : '足す'}</button>
      </div>
    </form>
  );
};
