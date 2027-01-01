import { useEffect, useState } from 'react';

/** 読み込み中。空の短冊を先に出して、読み込み後に位置がずれないようにする */
export function Loading({ label }: { label: string }) {
  const [isSlow, setSlow] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 5000);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className="mg-stack">
      <div role="status">
        <p>{label}</p>
        {isSlow && <p className="mg-note">サーバーを起こしています。1分ほどかかることがあります。</p>}
      </div>
      <div className="mg-rows" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <div key={i} className="mg-row"><div className="mg-thumb mg-dots" /></div>
        ))}
      </div>
    </div>
  );
}
