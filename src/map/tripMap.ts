import type { MapView, Point } from './geometry';

export interface MapPin extends Point {
  title: string;
  /** 丸の見た目のクラス */
  className: string;
  text?: string;
  /** ほかの丸より手前に出す。まとまりにも入れない */
  isFront?: boolean;
  /** 渡すと押せる丸になる */
  onClick?: () => void;
}

export interface TripMapOptions {
  /** 近い丸を、件数の丸にまとめる */
  clusters?: boolean;
  /** 倍率のボタンを最初から出す */
  zoomButtons?: boolean;
}

/** 画面から見た地図。Google Maps と Leaflet（OpenStreetMap）を同じ形で扱う。最初に fit か setView で場所を決める */
export interface TripMap {
  setPins(pins: MapPin[]): void;
  /** 全部の点が収まる所へ移る */
  fit(points: Point[], maxZoom: number): void;
  getView(): MapView;
  setView(view: MapView): void;
  /** 指1本で地図を動かせるか。false の間は、指1本で画面を送れる */
  setMovable(isMovable: boolean): void;
  setZoomButtons(isVisible: boolean): void;
  /** 枠の大きさを変えたあとに呼ぶ */
  refreshSize(): void;
  remove(): void;
}

export interface MapEngine {
  /** 地図の部品が届くまで待つ。届かなければ失敗で返る */
  ready(): Promise<void>;
  create(frame: HTMLElement, options: TripMapOptions): TripMap;
}

export const FIT_PADDING = 28;
export const CLUSTER_RADIUS = 50;
/** 部品が届くのを待つ時間 */
export const LOAD_TIMEOUT = 10000;
