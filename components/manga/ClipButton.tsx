import React from 'react';
import { Icon } from './Icon';

/** リボン。読み上げの名前は変えず、aria-pressed だけを変える */
export function ClipButton({ name, clipped, onClick }: { name: string; clipped: boolean; onClick: () => void }) {
  return (
    <button type="button" className="mg-icon-button mg-clip" aria-pressed={clipped} aria-label={`${name}をクリップする`} onClick={onClick}>
      <Icon name="clip" />
    </button>
  );
}
