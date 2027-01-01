import { CLUSTER_RADIUS, FIT_PADDING, LOAD_TIMEOUT, type MapEngine, type MapPin } from './tripMap';

const leaflet = () => (window as any).L;

/** Leaflet は index.html の CDN から入る。読み込みが遅れることがあるので待つ */
const ready = () => new Promise<void>((resolve, reject) => {
  const startedAt = Date.now();
  const check = () => {
    if (leaflet()) resolve();
    else if (Date.now() - startedAt > LOAD_TIMEOUT) reject(new Error('Leaflet did not load'));
    else setTimeout(check, 100);
  };
  check();
});

const markerOf = (pin: MapPin) => {
  const L = leaflet();
  const dot = document.createElement('span');
  dot.className = pin.className;
  dot.textContent = pin.text ?? '';
  const position = [pin.lat, pin.lng];
  const zIndexOffset = pin.isFront ? 1000 : 0;
  if (!pin.onClick) {
    return L.marker(position, {
      icon: L.divIcon({ className: 'order-pin-anchor', html: dot, iconSize: [0, 0] }),
      title: pin.title, keyboard: false, interactive: false, zIndexOffset,
    });
  }
  return L.marker(position, {
    icon: L.divIcon({ className: 'mg-pin-anchor', html: dot, iconSize: [44, 44] }),
    title: pin.title, alt: pin.title, zIndexOffset,
  }).on('click', pin.onClick);
};

/** 今までの地図（Leaflet + OpenStreetMap）。Google の鍵が無いときと、Google の地図を出せないときに使う */
export const leafletEngine: MapEngine = {
  ready,
  create(frame, { clusters, zoomButtons }) {
    const L = leaflet();
    const map = L.map(frame, { dragging: false, scrollWheelZoom: false, zoomControl: !!zoomButtons });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map);
    const layer = (clusters && L.markerClusterGroup
      ? L.markerClusterGroup({
        showCoverageOnHover: false,
        maxClusterRadius: CLUSTER_RADIUS,
        iconCreateFunction: (cluster: any) => L.divIcon({
          className: 'mg-pin-anchor',
          html: `<span class="mg-pin mg-pin--group">${cluster.getChildCount()}</span>`,
          iconSize: [44, 44],
        }),
      })
      : L.layerGroup()).addTo(map);

    return {
      setPins(pins) {
        layer.clearLayers();
        for (const pin of pins) markerOf(pin).addTo(layer);
      },
      fit(points, maxZoom) {
        map.fitBounds(points.map(p => [p.lat, p.lng]), { padding: [FIT_PADDING, FIT_PADDING], maxZoom, animate: false });
      },
      getView() {
        const { lat, lng } = map.getCenter();
        return { center: { lat, lng }, zoom: map.getZoom() };
      },
      setView({ center, zoom }) {
        map.setView([center.lat, center.lng], zoom, { animate: false });
      },
      setMovable(isMovable) {
        map.dragging[isMovable ? 'enable' : 'disable']();
      },
      setZoomButtons(isVisible) {
        if (isVisible) map.addControl(map.zoomControl ??= L.control.zoom());
        else if (map.zoomControl) map.removeControl(map.zoomControl);
      },
      refreshSize() {
        map.invalidateSize();
      },
      remove() {
        map.remove();
      },
    };
  },
};
