import { AppConfig } from '../../config';
import { clusterPoints, viewFor, type Point } from './geometry';
import { googleMapStatus, markGoogleFailed, markGoogleShown } from './googleStatus';
import { CLUSTER_RADIUS, FIT_PADDING, LOAD_TIMEOUT, type MapEngine, type MapPin } from './tripMap';

/** 部品は届いたのに地図の絵が出ないとき、あきらめるまでの時間 */
const TILES_TIMEOUT = 15000;
/** これより寄ったら、近い丸もまとめない */
const NO_CLUSTER_ZOOM = 17;

let library: any = null;
let loading: Promise<void> | null = null;

/**
 * 地図のある画面を初めて開いたときに1度だけ、Google の部品を読み込む。
 * 鍵はブラウザから見える。使えるサイトと使える API は、Google の管理画面で絞ってある（docs/OWNER_TASKS.md）。
 */
const ready = () => loading ??= new Promise<void>((resolve, reject) => {
  const fail = (reason: string) => {
    markGoogleFailed(reason);
    reject(new Error(reason));
  };
  const timer = setTimeout(() => fail('読み込みの時間切れ'), LOAD_TIMEOUT);
  const global = window as any;
  // 鍵の間違い、許していないサイト、API が無効、請求先が無い、など。地図を出したあとに呼ばれる
  global.gm_authFailure = () => markGoogleFailed('鍵の確認');
  global.onGoogleMapsReady = async () => {
    try {
      library = await global.google.maps.importLibrary('maps');
      clearTimeout(timer);
      resolve();
    } catch {
      fail('部品の用意');
    }
  };
  const script = document.createElement('script');
  script.src = `https://maps.googleapis.com/maps/api/js?${new URLSearchParams({
    key: AppConfig.MAP.GOOGLE_KEY,
    loading: 'async',
    callback: 'onGoogleMapsReady',
    v: 'quarterly',
    language: 'ja',
    region: 'JP',
    auth_referrer_policy: 'origin',
  })}`;
  script.async = true;
  script.onerror = () => fail('通信');
  document.head.append(script);
});

/** 丸を地図の上に置く層 */
function addPinLayer(map: any, moveTo: (points: Point[]) => void) {
  const overlay = new library.OverlayView();
  let pins: MapPin[] = [];
  let clusters = false;
  let drawnZoom: number | null = null;
  let placed: { element: HTMLElement; at: Point }[] = [];

  const place = (at: Point, options: { className: string; text?: string; title: string; isFront?: boolean; onClick?: () => void }) => {
    const element = document.createElement(options.onClick ? 'button' : 'div');
    const dot = document.createElement('span');
    dot.className = options.className;
    dot.textContent = options.text ?? '';
    element.append(dot);
    element.title = options.title;
    element.style.cssText = `position:absolute;z-index:${options.isFront ? 2 : 1};`;
    if (options.onClick) {
      (element as HTMLButtonElement).type = 'button';
      element.className = 'mg-pin-anchor';
      element.setAttribute('aria-label', options.title);
      element.style.cssText += 'width:44px;height:44px;margin:-22px 0 0 -22px;padding:0;cursor:pointer;';
      element.addEventListener('click', options.onClick);
      // 丸を押したことを、地図を押したことにしない
      library.OverlayView.preventMapHitsFrom(element);
    } else {
      element.className = 'order-pin-anchor';
    }
    placed.push({ element, at });
    overlay.getPanes().overlayMouseTarget.append(element);
  };

  const clear = () => {
    placed.forEach(({ element }) => element.remove());
    placed = [];
  };

  const render = (zoom: number) => {
    clear();
    const canGroup = (pin: MapPin) => clusters && zoom < NO_CLUSTER_ZOOM && !pin.isFront;
    pins.filter(pin => !canGroup(pin)).forEach(pin => place(pin, pin));
    for (const { items, center } of clusterPoints(pins.filter(canGroup), zoom, CLUSTER_RADIUS)) {
      if (items.length === 1) place(items[0], items[0]);
      else {
        place(center, {
          className: 'mg-pin mg-pin--group', text: String(items.length),
          title: `${items.length}件のスポットに近づく`, onClick: () => moveTo(items),
        });
      }
    }
  };

  overlay.onAdd = () => {};
  overlay.onRemove = clear;
  // 倍率が変わったときや、地図が大きく動いたときに Google が呼ぶ
  overlay.draw = () => {
    const projection = overlay.getProjection();
    if (!projection || !overlay.getPanes()) return;
    const zoom = map.getZoom();
    if (zoom !== drawnZoom) {
      render(zoom);
      drawnZoom = zoom;
    }
    for (const { element, at } of placed) {
      const { x, y } = projection.fromLatLngToDivPixel(at);
      element.style.left = `${x}px`;
      element.style.top = `${y}px`;
    }
  };
  overlay.setMap(map);

  return (nextPins: MapPin[], nextClusters: boolean) => {
    pins = nextPins;
    clusters = nextClusters;
    drawnZoom = null;
    overlay.draw();
  };
}

interface Stage { root: HTMLElement; map: any; setPins: ReturnType<typeof addPinLayer>; moveTo: (points: Point[], maxZoom: number, minZoom?: number) => void }

/**
 * 使い終わった地図。次の画面で使い回す。
 * 料金は地図を1枚作るごとに1回なので、一覧と地図を行き来しても1回で済む。
 */
const spare: Stage[] = [];

function createStage(frame: HTMLElement): Stage {
  const root = document.createElement('div');
  // Google の部品の重なり順を枠の中に閉じ込める。「読み込んでいます」や「変更案」の札の上に出さない
  root.style.cssText = 'width:100%;height:100%;isolation:isolate;';
  frame.append(root);
  const map = new library.Map(root, {
    disableDefaultUI: true,
    // 店などを押したときの Google の吹き出しを出さない
    clickableIcons: false,
  });
  map.addListener('tilesloaded', markGoogleShown);
  // 1日の上限に達したときなどに gm_authFailure が呼ばれるかは、Google の説明に無い。お詫びの表示が出たら失敗とみなす
  new MutationObserver(() => {
    if (root.querySelector('.gm-err-container, .dismissButton')) markGoogleFailed('Google のお詫びの表示');
  }).observe(root, { childList: true, subtree: true });

  const moveTo: Stage['moveTo'] = (points, maxZoom, minZoom = 0) => {
    const { center, zoom } = viewFor(points, { width: root.clientWidth, height: root.clientHeight }, FIT_PADDING, maxZoom);
    map.moveCamera({ center, zoom: Math.max(zoom, minZoom) });
  };
  return { root, map, moveTo, setPins: addPinLayer(map, points => moveTo(points, NO_CLUSTER_ZOOM, map.getZoom() + 1)) };
}

/** 隠れたタブでは地図の絵が進まないので、見えている間だけ数える */
function giveUpWithoutTiles() {
  let timer: ReturnType<typeof setTimeout>;
  const wait = () => {
    timer = setTimeout(() => {
      if (googleMapStatus() !== 'waiting') return;
      if (document.hidden) wait();
      else markGoogleFailed('地図の絵の時間切れ');
    }, TILES_TIMEOUT);
  };
  wait();
  return () => clearTimeout(timer);
}

export const googleEngine: MapEngine = {
  ready,
  create(frame, { clusters, zoomButtons }) {
    const stage = spare.pop() ?? createStage(frame);
    const { root, map } = stage;
    if (root.parentElement !== frame) frame.append(root);
    const stopWaiting = giveUpWithoutTiles();
    const setMovable = (isMovable: boolean) => map.setOptions({ gestureHandling: isMovable ? 'greedy' : 'cooperative' });
    const setZoomButtons = (isVisible: boolean) => map.setOptions({ zoomControl: isVisible, keyboardShortcuts: isVisible });
    setMovable(false);
    setZoomButtons(!!zoomButtons);

    return {
      setPins: pins => stage.setPins(pins, !!clusters),
      fit: (points, maxZoom) => stage.moveTo(points, maxZoom),
      getView: () => ({ center: map.getCenter().toJSON(), zoom: map.getZoom() }),
      setView: view => map.moveCamera(view),
      setMovable,
      setZoomButtons,
      // 枠の大きさは、地図が自分で見ている
      refreshSize: () => {},
      remove() {
        stopWaiting();
        stage.setPins([], false);
        root.remove();
        spare.push(stage);
      },
    };
  },
};
