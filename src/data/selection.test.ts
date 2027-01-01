import { describe, expect, it } from 'vitest';
import { toggleSelected } from './selection';

describe('toggleSelected', () => {
  it('選ぶ、外す、上限', () => {
    const one = toggleSelected([], { id: 'a' }, 1);
    expect(one.selected).toEqual([{ id: 'a' }]);
    expect(toggleSelected(one.selected, { id: 'b' }, 1)).toEqual({ selected: one.selected, full: true });
    expect(toggleSelected(one.selected, { id: 'a' }, 1)).toEqual({ selected: [], full: false });
  });
});
