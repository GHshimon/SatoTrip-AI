import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { toItineraryError, type ItineraryDay, type ItineraryError, type ItineraryVisit, type MoveChange } from '../../src/api/itinerary';
import { slotLabel, slotsFor } from '../../src/data/itineraryView';

interface MoveDialogProps {
  days: ItineraryDay[];
  visit: ItineraryVisit;
  /** 今の日 */
  day: number;
  labelOf: (day: number) => string;
  onClose: () => void;
  /** 変更案を計算してもらう。失敗したら投げる */
  onPropose: (change: MoveChange) => Promise<void>;
  onReload: () => void;
}

/** 日付と位置を選ぶシート。ドラッグを使わずに、どこへでも移せる */
export const MoveDialog: React.FC<MoveDialogProps> = ({ days, visit, day, labelOf, onClose, onPropose, onReload }) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const choices = days.map(d => ({ ...d, slots: slotsFor(d, visit.visit_id) }));
  const [targetDay, setTargetDay] = useState(
    () => (choices.find(c => c.day === day && c.slots.length) ?? choices.find(c => c.slots.length))!.day,
  );
  const [slotIndex, setSlotIndex] = useState<number | null>(null);
  const [startTime, setStartTime] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<ItineraryError | null>(null);

  useLayoutEffect(() => {
    const dialog = dialogRef.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  const slots = choices.find(c => c.day === targetDay)!.slots;
  const isEmptyDay = slots.length === 1 && !slots[0].previous && !slots[0].next;
  const slot = isEmptyDay ? slots[0] : slotIndex === null ? null : slots[slotIndex];

  useEffect(() => setError(null), [targetDay, slotIndex, startTime]);

  const chooseDay = (value: number) => {
    setTargetDay(value);
    setSlotIndex(null);
    setStartTime(null);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!slot || startTime === '') return;
    setIsLoading(true);
    setError(null);
    try {
      await onPropose({
        type: 'move', visit_id: visit.visit_id, day: targetDay, ...slot.place,
        ...(isEmptyDay && startTime && { start_time: startTime }),
      });
    } catch (e) {
      setError(toItineraryError(e));
      setIsLoading(false);
    }
  };

  return (
    <dialog ref={dialogRef} className="order-dialog" aria-labelledby="order-dialog-title"
      onCancel={event => { event.preventDefault(); if (!isLoading) onClose(); }}>
      <form onSubmit={submit}>
        <h2 id="order-dialog-title">
          <span className="order-number">{visit.number}</span>「{visit.name}」をどこへ移しますか？
        </h2>

        <fieldset disabled={isLoading}>
          <legend>日付</legend>
          <div className="order-day-choices">
            {choices.map(choice => (
              <label key={choice.day} className="order-choice">
                <input type="radio" name="order-day" checked={choice.day === targetDay}
                  disabled={choice.slots.length === 0} onChange={() => chooseDay(choice.day)} />
                <span>{labelOf(choice.day)} <small>{choice.visits.length}件</small></span>
              </label>
            ))}
          </div>
        </fieldset>

        {isEmptyDay ? (
          <fieldset disabled={isLoading}>
            <legend>{slotLabel(slots[0])}</legend>
            <label className="order-choice">
              <input type="radio" name="order-start" checked={startTime === null} onChange={() => setStartTime(null)} />
              <span>時刻はまだ決めない</span>
            </label>
            <label className="order-choice">
              <input type="radio" name="order-start" checked={startTime !== null} onChange={() => setStartTime('09:00')} />
              <span>始まる時刻を決める</span>
            </label>
            {startTime !== null && (
              <input type="time" className="order-time-input" aria-label="始まる時刻" required
                value={startTime} onChange={event => setStartTime(event.target.value)} />
            )}
          </fieldset>
        ) : (
          <fieldset disabled={isLoading}>
            <legend>{labelOf(targetDay)}のどこに置きますか</legend>
            {slots.map((option, index) => (
              <label key={index} className="order-choice">
                <input type="radio" name="order-slot" checked={index === slotIndex} onChange={() => setSlotIndex(index)} />
                <span>{slotLabel(option)}</span>
              </label>
            ))}
          </fieldset>
        )}

        {error && (
          <div role="alert" className="order-alert">
            <p>{error.message}</p>
            {error.stale && <button type="button" className="order-button" onClick={onReload}>最新の旅程を読み込む</button>}
          </div>
        )}

        <div className="order-dialog-actions">
          <button type="button" className="order-button" disabled={isLoading} onClick={onClose}>やめる</button>
          <button type="submit" className="order-button order-button--primary"
            disabled={!slot || startTime === '' || isLoading || error?.stale}>
            {isLoading ? '時刻を計算しています…' : error ? 'もう一度計算する' : '変更案を見る'}
          </button>
        </div>
      </form>
    </dialog>
  );
};
