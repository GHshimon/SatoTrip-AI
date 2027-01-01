/** 「しおりに足す」の計算 */
import type { Itinerary, ItineraryChange } from '../api/itinerary';

interface Named { id: string; name: string }

/** 足すものと、もうどこかの日に入っているもの。選んだ順は保つ */
export function splitExisting<T extends Named>(spots: T[], itinerary: Itinerary) {
  const inTrip = new Set(itinerary.days.flatMap(day => day.visits.map(visit => visit.spot_id)));
  return {
    fresh: spots.filter(spot => !inTrip.has(spot.id)),
    existing: spots.filter(spot => inTrip.has(spot.id)),
  };
}

/** その日の最後に足す（最後が宿なら、サーバーが宿の前に入れる）。時刻は付けない */
export function addChanges(spots: Named[], day: number): ItineraryChange[] {
  return spots.map(spot => ({ type: 'add', spot_id: spot.id, day, position: 'last' }));
}
