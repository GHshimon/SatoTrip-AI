import React from 'react';
import { useSelection } from '../../src/hooks/useSelection';

/** 題の右の「まとめて選ぶ」と「やめる」 */
export function SelectToggle() {
  const { isSelecting, start, stop } = useSelection();
  return (
    <button type="button" className="mg-link" onClick={isSelecting ? stop : start}>
      {isSelecting ? 'やめる' : 'まとめて選ぶ'}
    </button>
  );
}
