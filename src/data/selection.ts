/** まとめて選ぶ。選んだ順を保つ */
export function toggleSelected<T extends { id: string }>(selected: T[], item: T, max: number): { selected: T[]; full: boolean } {
  if (selected.some(other => other.id === item.id)) {
    return { selected: selected.filter(other => other.id !== item.id), full: false };
  }
  if (selected.length >= max) return { selected, full: true };
  return { selected: [...selected, item], full: false };
}
