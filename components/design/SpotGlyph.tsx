/**
 * SpotGlyph — スポットの種類の図。写真を出せない画面で、写真の代わりに置く。
 * 種類の名前は、必ず隣に文字でも出すこと（図は読み上げの対象外）。
 */
import React from 'react';
import type { SpotCategory } from '../../types';
import type { HobbyCategory } from '../../src/design/tokens';
import CategoryGlyph from './CategoryGlyph';

const HOBBY_GLYPHS: Partial<Record<SpotCategory, HobbyCategory>> = {
  History: 'history', Culture: 'history',
  Nature: 'nature', ScenicView: 'nature',
  Food: 'food',
  Cafe: 'cafe', Drink: 'cafe',
  HotSpring: 'sauna', Relax: 'sauna',
  Art: 'art', Experience: 'art',
  Drive: 'touring', Date: 'photo', Event: 'photo',
};

const OTHER_GLYPHS: Partial<Record<SpotCategory, React.ReactNode>> = {
  // 買い物袋
  Shopping: <><path d="M10 17 H 38 L 41 41 H 7 Z" /><path d="M17 22 V 14 a 7 7 0 0 1 14 0 V 22" /></>,
  // 服
  Fashion: <path d="M17 8 L 6 15 L 10 24 L 15 21 V 41 H 33 V 21 L 38 24 L 42 15 L 31 8 C 29 13, 19 13, 17 8 Z" />,
  // ベッド
  Hotel: <><path d="M6 12 V 39 M 42 26 V 39 M 6 33 H 42" /><path d="M6 26 H 42 a 8 8 0 0 0 -8 -8 H 21 V 26" /><circle cx="13.5" cy="20.5" r="3" /></>,
};

/** 案内板 */
const DEFAULT_GLYPH = <><path d="M24 6 V 42 M 16 42 H 32" /><path d="M8 11 H 34 L 41 18 L 34 25 H 8 Z" /></>;

export const SpotGlyph: React.FC<{ category: string | null; className?: string }> = ({ category, className }) => {
  const hobby = HOBBY_GLYPHS[category as SpotCategory];
  if (hobby) return <CategoryGlyph category={hobby} className={className} />;
  return (
    <svg viewBox="0 0 48 48" width={24} height={24} aria-hidden="true" className={className}
      fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
      {OTHER_GLYPHS[category as SpotCategory] ?? DEFAULT_GLYPH}
    </svg>
  );
};
