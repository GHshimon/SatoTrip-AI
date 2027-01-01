import React from 'react';

interface FailedProps {
  message: string;
  onRetry?: () => void;
  children?: React.ReactNode;
}

export function Failed({ message, onRetry, children }: FailedProps) {
  return (
    <div role="alert" className="mg-notice mg-notice--error">
      <p>{message}</p>
      {(onRetry || children) && (
        <div className="mg-inline">
          {onRetry && <button type="button" className="mg-button" onClick={onRetry}>もう一度読み込む</button>}
          {children}
        </div>
      )}
    </div>
  );
}
