import React from 'react';
import { LoginSheet } from './LoginSheet';
import { rememberClip } from '../../src/hooks/useClips';

export function ClipInvite({ spotId, onClose }: { spotId: string | null; onClose: () => void }) {
  return (
    <LoginSheet isOpen={!!spotId} title="クリップを残すには" reason="ログインすると、選んだスポットをマイスポットに残せます。"
      onProceed={() => spotId && rememberClip(spotId)} onClose={onClose} />
  );
}
