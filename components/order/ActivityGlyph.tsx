import React from 'react';

/** 本人が書いた言葉から選ぶ図。上から順に見る */
const GLYPHS: Array<[RegExp, React.ReactNode]> = [
  // 買い物袋
  [/買|土産|ショッピング/, <><path d="M10 17 H 38 L 41 41 H 7 Z" /><path d="M17 22 V 14 a 7 7 0 0 1 14 0 V 22" /></>],
  // カメラ
  [/写真|撮影|カメラ/, <><path d="M6 15 H 15 L 19 9 H 29 L 33 15 H 42 V 39 H 6 Z" /><circle cx="24" cy="27" r="7.5" /></>],
  // 額
  [/展示|見学|鑑賞|美術/, <><path d="M6 9 H 42 V 39 H 6 Z" /><path d="M12 33 L 20 21 L 27 29 L 31 25 L 36 33" /><circle cx="33" cy="17" r="2.4" /></>],
  // カップ
  [/休憩|休む|お茶|カフェ|コーヒー|珈琲/, <><path d="M10 20 H 34 V 29 a 9 9 0 0 1 -9 9 H 19 a 9 9 0 0 1 -9 -9 Z" /><path d="M34 23 h 3 a 5 5 0 0 1 0 10 h -4" /><path d="M18 14 q 2 -3 0 -6 M 26 14 q 2 -3 0 -6" /></>],
  // 椀と箸
  [/食|ランチ|ご飯|ごはん|ディナー/, <><path d="M7 23 H 41 a 17 15 0 0 1 -34 0 Z" /><path d="M19 40 H 29" /><path d="M22 17 L 37 7 M 28 18 L 41 12" /></>],
  // つぼ
  [/体験|教室|陶芸|手作り/, <><path d="M17 8 H 31 M 19 8 C 20 15, 9 18, 9 27 C 9 34, 14 40, 18 41 H 30 C 34 40, 39 34, 39 27 C 39 18, 28 15, 29 8" /><path d="M11 26 H 37" /></>],
];

/** 旗 */
const DEFAULT_GLYPH = <><path d="M13 6 V 42" /><path d="M13 9 H 38 L 32 17 L 38 25 H 13" /></>;

/** 過ごし方の図。名前は、必ず隣に文字でも出すこと（図は読み上げの対象外） */
export const ActivityGlyph: React.FC<{ name: string; className?: string }> = ({ name, className }) => (
  <svg viewBox="0 0 48 48" width={24} height={24} aria-hidden="true" className={className}
    fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
    {GLYPHS.find(([pattern]) => pattern.test(name))?.[1] ?? DEFAULT_GLYPH}
  </svg>
);
