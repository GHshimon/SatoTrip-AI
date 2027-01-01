import React from 'react';

/** 空のとき。伝える1文と、次の操作 */
export function Empty({ message, children }: { message: string; children: React.ReactNode }) {
  return (
    <div className="mg-stack">
      <p className="mg-bubble">{message}</p>
      <div className="mg-inline">{children}</div>
    </div>
  );
}
