import React, { useState } from 'react';
import type { Spot } from '../../types';
import { Icon } from './Icon';

interface SelectionBarProps {
  spots: Spot[];
  onRemove: (spot: Spot) => void;
  onAddToTrip: () => void;
  onCreate: () => void;
}

/** まとめて選んでいるときの、下の帯 */
export function SelectionBar({ spots, onRemove, onAddToTrip, onCreate }: SelectionBarProps) {
  const [isOpen, setOpen] = useState(false);
  if (!spots.length) {
    return <div className="mg-bar"><p role="status">スポットを選んでください。</p></div>;
  }
  return (
    <div className="mg-bar">
      <p role="status">{spots.length}件を選びました</p>
      <div className="mg-bar-wide">
        <button type="button" className="mg-link" aria-expanded={isOpen} onClick={() => setOpen(!isOpen)}>選んだものを見る</button>
        {isOpen && (
          <ul className="mg-picked">
            {spots.map(spot => (
              <li key={spot.id}>
                <span>{spot.name}</span>
                <button type="button" className="mg-icon-button" aria-label={`${spot.name}を外す`} onClick={() => onRemove(spot)}>
                  <Icon name="close" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <button type="button" className="mg-button" onClick={onAddToTrip}>しおりに足す</button>
      <button type="button" className="mg-button mg-button--primary" onClick={onCreate}>プランを作る</button>
    </div>
  );
}
