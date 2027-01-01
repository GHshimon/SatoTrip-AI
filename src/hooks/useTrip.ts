/**
 * しおり1冊を読む、旅程を送る、元に戻す。画面ごとに書かず、ここにまとめる。
 * 時刻はサーバーが計算した値を使う。画面では計算しない。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Plan } from '../../types';
import * as planApi from '../api/plans';
import {
  commitChanges, getItinerary, newRequestId, previewChanges, restoreRevision, toItineraryError,
  type Itinerary, type ItineraryChange, type ItineraryError,
} from '../api/itinerary';
import { errorText } from '../data/errorText';
import { describeIssue } from '../data/itineraryView';
import { useToast } from '../../components/Toast';

export const STALE_MESSAGE = '別の画面で、このしおりが変わりました。最新の内容を読み込みました。';
export const UNKNOWN_MESSAGE = '保存できたかどうか、返事が届きませんでした。もう一度確かめても、二重には保存されません。';

/** 版が違えば、しおりの中身と旅程の時刻が食い違うので、もう一度だけ読み直す */
export async function readTrip(planId: string): Promise<{ plan: Plan; itinerary: Itinerary }> {
  let [plan, itinerary] = await Promise.all([planApi.getPlan(planId), getItinerary(planId)]);
  if (plan.revision !== itinerary.revision) {
    [plan, itinerary] = await Promise.all([planApi.getPlan(planId), getItinerary(planId)]);
  }
  return { plan, itinerary };
}

export type SendResult =
  | { ok: true; from: number; revision: number }
  | { ok: false; failure: ItineraryError };

export function useTrip(planId: string) {
  const { showError } = useToast();
  const [trip, setTrip] = useState<{ plan: Plan; itinerary: Itinerary } | null>(null);
  const [loadError, setLoadError] = useState('');
  // 同じ変更のやり直しには、同じ番号を使う
  const requestIds = useRef<Record<string, string>>({});
  const latest = useRef(planId);
  latest.current = planId;

  const load = useCallback(async () => {
    const read = await readTrip(planId);
    if (latest.current === planId) setTrip(read);
  }, [planId]);

  const reload = useCallback(() => {
    setLoadError('');
    return load().catch(error => {
      if (latest.current === planId) setLoadError(errorText(error, 'しおりを読み込めませんでした。'));
    });
  }, [load, planId]);

  useEffect(() => {
    setTrip(null);
    void reload();
  }, [reload]);

  const requestIdFor = (key: string) => (requestIds.current[key] ??= newRequestId());

  /** 保存の途中でほかの画面へ移った人は連れ戻さず、失敗を通知で知らせる */
  const tellIfGone = (message: string) => {
    if (!window.location.hash.startsWith(`#/plan/${planId}`)) showError(`しおりを保存できませんでした。${message}`);
  };

  /** 下見。何も保存しない。新しく出る遅れや重なりを返す */
  const check = async (changes: ItineraryChange[]): Promise<string[]> => {
    const preview = await previewChanges(planId, trip!.itinerary.revision, changes);
    return preview.visits.flatMap(visit =>
      visit.new_issues.map(issue => describeIssue(visit.name, issue)).filter((text): text is string => !!text));
  };

  const finish = async (from: number, action: () => Promise<{ revision: number }>): Promise<SendResult> => {
    try {
      const { revision } = await action();
      await reload();
      return { ok: true, from, revision };
    } catch (error) {
      const failure = toItineraryError(error);
      tellIfGone(failure.noResponse ? '返事が届きませんでした。' : failure.message);
      if (failure.stale) {
        await reload();
        return { ok: false, failure: { ...failure, message: STALE_MESSAGE } };
      }
      return { ok: false, failure };
    }
  };

  /** 旅程の変更を保存する。返事が届かないときは、同じ中身で呼び直せば二重にならない */
  const send = (changes: ItineraryChange[]) => {
    const from = trip!.itinerary.revision;
    return finish(from, () => commitChanges(planId, from, changes, requestIdFor(JSON.stringify([planId, from, changes]))));
  };

  /** 直前の変更を元に戻す */
  const undo = (revision: number, toRevision: number) =>
    finish(revision, () => restoreRevision(planId, revision, toRevision, requestIdFor(`undo:${planId}:${revision}`)));

  /** 題、日付、お気に入り、整理先、移動の変更。読み直すまで画面は変えない */
  const update = async (data: planApi.PlanUpdateRequest) => {
    try {
      await planApi.updatePlan(planId, data);
    } catch (error) {
      tellIfGone(errorText(error, ''));
      throw error;
    }
    await reload();
  };

  return { plan: trip?.plan ?? null, itinerary: trip?.itinerary ?? null, loadError, reload, check, send, undo, update };
}

export type Trip = ReturnType<typeof useTrip>;
