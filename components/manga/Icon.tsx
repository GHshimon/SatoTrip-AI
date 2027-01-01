/** マンガ版の線画。字体の読み込みに失敗しても英単語が出ないよう、SVG を自前で持つ */
const PATHS = {
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm5 12 5 5',
  filter: 'M4 5h16l-6 7v7l-4-2v-5Z',
  list: 'M9 6h11M9 12h11M9 18h11M4 6h.5M4 12h.5M4 18h.5',
  map: 'm3 6 6-2 6 2 6-2v14l-6 2-6-2-6 2ZM9 4v14m6-12v14',
  clip: 'M6 4h12v17l-6-4-6 4Z',
  plus: 'M12 5v14M5 12h14',
  close: 'm6 6 12 12M18 6 6 18',
  back: 'm15 5-7 7 7 7',
  next: 'm9 5 7 7-7 7',
  person: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM4 21c0-4 3.5-6 8-6s8 2 8 6',
  calendar: 'M4 6h16v15H4ZM4 10h16M8 3v5m8-5v5',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 4v5l4 2',
  pin: 'M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.800-7 11-7 11Zm0-13.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5Z',
  car: 'M4 17v-5l2-6h12l2 6v5ZM4 12h16M7 17v3m10-3v3M7.500 14.500h.5m8 0h.5',
  train: 'M6 4h12v13H6ZM6 11h12M9 17l-2 4m8-4 2 4M9.500 14h.5m4 0h.5',
  bus: 'M4 5h16v12H4ZM4 11h16M12 5v6M7 17v3m10-3v3M7.500 14h.5m8 0h.5',
  walk: 'M13 3.500a1.500 1.500 0 1 0 0 3 1.500 1.500 0 0 0 0-3ZM12 9l-2 6 3 2 1 4M10 15l-3 6M12 9l3 3 3 1M12 9l-4 2-1 3',
  star: 'm12 3 2.800 5.700 6.200.900-4.500 4.400 1.100 6.200L12 17.300l-5.600 2.900 1.100-6.200L3 9.600l6.200-.900Z',
  folder: 'M3 6h6l2 2h10v11H3Z',
  share: 'M12 15V3m-4 4 4-4 4 4M6 11H5v10h14V11h-1',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6m4-6v6',
  check: 'm4 12 5 5L20 6',
  warning: 'M12 3 2 21h20Zm0 7v5m0 3v.100',
  external: 'M14 4h6v6m0-6-9 9M18 13v7H4V6h7',
  menu: 'M4 6h16M4 12h16M4 18h16',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg className="mg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={PATHS[name]} />
    </svg>
  );
}
