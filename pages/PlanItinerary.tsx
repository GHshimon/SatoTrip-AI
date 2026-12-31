import React, { useRef, useState } from 'react';
import { useItineraryDraft } from '../src/hooks/useItineraryDraft';
import { PlanOrder } from './PlanOrder';
import { PlanStay } from './PlanStay';
import '../src/design/manga.css';
import '../src/design/order.css';
import '../src/design/stay.css';

interface PlanItineraryProps {
  planId: string;
  /** 過ごし方を決める予定。null なら順番の画面 */
  stayVisitId: string | null;
  onNavigate: (path: string) => void;
}

/** 順番の画面（04-2）と過ごし方の画面（04-3）。保存していない変更は、1つの下書きを一緒に使う */
export const PlanItinerary: React.FC<PlanItineraryProps> = ({ planId, stayVisitId, onNavigate }) => {
  const draft = useItineraryDraft(planId);
  const [selectedDay, setSelectedDay] = useState(1);
  const focusAfterRender = useRef<string | null>(null);

  if (draft.loadError || !draft.plan) {
    return (
      <main className="st-manga order-page order-page--message">
        <h1>{stayVisitId === null ? '順番を変える' : '過ごし方'}</h1>
        {draft.loadError ? (
          <div role="alert" className="order-alert">
            <p>{draft.loadError}</p>
            <button type="button" className="order-button" onClick={draft.start}>もう一度読み込む</button>
          </div>
        ) : <p role="status">旅程を読み込んでいます…</p>}
        <button type="button" className="order-button" onClick={() => onNavigate(`/plan/${planId}`)}>プランに戻る</button>
      </main>
    );
  }

  const shared = { draft, plan: draft.plan, focusAfterRender, onSelectDay: setSelectedDay, onNavigate };
  return stayVisitId === null
    ? <PlanOrder {...shared} selectedDay={Math.min(selectedDay, Math.max(1, draft.days.length))} />
    : <PlanStay {...shared} visitId={stayVisitId} />;
};
