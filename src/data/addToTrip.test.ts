import { describe, expect, it } from 'vitest';
import type { Itinerary } from '../api/itinerary';
import { addChanges, splitExisting } from './addToTrip';

const itinerary = { plan_id: 'p', revision: 1, days: [{ day: 2, visits: [{ spot_id: 'b' }] }] } as unknown as Itinerary;
const spots = ['c', 'b', 'a'].map(id => ({ id, name: id }));

describe('addToTrip', () => {
  it('どの日に入っていても、もう入っているとみなす', () => {
    const { fresh, existing } = splitExisting(spots, itinerary);
    expect(fresh.map(s => s.id)).toEqual(['c', 'a']);
    expect(existing.map(s => s.id)).toEqual(['b']);
  });
  it('選んだ順に、その日の最後へ', () => {
    expect(addChanges(spots.slice(0, 2), 2)).toEqual([
      { type: 'add', spot_id: 'c', day: 2, position: 'last' },
      { type: 'add', spot_id: 'b', day: 2, position: 'last' },
    ]);
  });
});
