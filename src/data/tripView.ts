/** しおりの画面で使う、道順の URL */

export interface Place { lat: number; lng: number }

const at = (place: Place) => `${place.lat},${place.lng}`;

/** 経由地は9か所まで。超えたら、最初の10か所にする */
export const routeUrl = (places: Place[]): { url: string; cut: boolean } | null => {
  if (!places.length) return null;
  const used = places.slice(0, 10);
  const params = new URLSearchParams({ api: '1', destination: at(used[used.length - 1]) });
  if (used.length > 1) params.set('origin', at(used[0]));
  if (used.length > 2) params.set('waypoints', used.slice(1, -1).map(at).join('|'));
  return { url: `https://www.google.com/maps/dir/?${params}`, cut: places.length > 10 };
};

export const searchUrl = (text: string) =>
  `https://www.google.com/maps/search/?${new URLSearchParams({ api: '1', query: text })}`;
