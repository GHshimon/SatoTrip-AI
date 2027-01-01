import React from 'react';

interface NoticeProps {
  kind: 'plain' | 'yellow' | 'error';
  children: React.ReactNode;
  action?: React.ReactNode;
}

export function Notice({ kind, children, action }: NoticeProps) {
  return (
    <div className={kind === 'plain' ? 'mg-notice' : `mg-notice mg-notice--${kind}`} role={kind === 'error' ? 'alert' : 'status'}>
      <div>{children}</div>
      {action && <div className="mg-inline">{action}</div>}
    </div>
  );
}
