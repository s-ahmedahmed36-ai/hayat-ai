// Leaflet helpers: dark basemap, priority-coloured pins, light-weight clustering.
import { LEVEL_COLOR } from "./priority.js";

const TILE_DARK = "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png";
const TILE_LIGHT = "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png";
const ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>';

export function makeMap(node, { center = [30.0444, 31.2357], zoom = 11, dark = true, interactive = true } = {}) {
  const L = window.L;
  const map = L.map(node, {
    center, zoom,
    zoomControl: interactive,
    scrollWheelZoom: false,
    dragging: interactive,
    doubleClickZoom: interactive,
    attributionControl: true,
    preferCanvas: true,
  });
  L.tileLayer(dark ? TILE_DARK : TILE_LIGHT, {
    attribution: ATTR, maxZoom: 19, subdomains: "abcd",
  }).addTo(map);
  return map;
}

export function colorFor(priority) {
  return LEVEL_COLOR[priority.level] || "#888";
}

export function drawPins(map, items, { onClick, cluster = true, radius = 7 } = {}) {
  const L = window.L;
  if (map.__pinLayer) { map.__pinLayer.remove(); }
  const layer = L.layerGroup().addTo(map);
  map.__pinLayer = layer;
  let currentZoom = -1;

  function render() {
    layer.clearLayers();
    const z = map.getZoom();
    if (!cluster) {
      items.forEach((it) => {
        const m = L.circleMarker([it.report.lat, it.report.lng], {
          radius, color: "#0a1626", weight: 1.5, fillColor: colorFor(it.priority), fillOpacity: 0.95,
        }).addTo(layer);
        m.on("click", () => onClick && onClick(it.report));
      });
      return;
    }
    const cell = 70;
    const buckets = new Map();
    for (const it of items) {
      const p = map.project([it.report.lat, it.report.lng], z);
      const key = `${Math.floor(p.x / cell)}:${Math.floor(p.y / cell)}`;
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(it);
    }
    for (const [, group] of buckets) {
      if (group.length === 1) {
        const it = group[0];
        const m = L.circleMarker([it.report.lat, it.report.lng], {
          radius, color: "#0a1626", weight: 1.5, fillColor: colorFor(it.priority), fillOpacity: 0.95,
        }).addTo(layer);
        m.on("click", () => onClick && onClick(it.report));
      } else {
        const lat = group.reduce((s, g) => s + g.report.lat, 0) / group.length;
        const lng = group.reduce((s, g) => s + g.report.lng, 0) / group.length;
        const worst = group.reduce((a, b) => (a.priority.score >= b.priority.score ? a : b));
        const size = Math.min(52, 28 + Math.log2(group.length) * 6);
        const icon = L.divIcon({
          className: "",
          html: `<div class="cluster-badge" style="width:${size}px;height:${size}px;border-color:${colorFor(worst.priority)}">${group.length}</div>`,
          iconSize: [size, size],
        });
        const m = L.marker([lat, lng], { icon }).addTo(layer);
        m.on("click", () => {
          map.setView([lat, lng], Math.min(17, z + 2));
        });
      }
    }
    currentZoom = z;
  }

  render();
  map.on("zoomend", () => { if (map.getZoom() !== currentZoom) render(); });
  return { render, layer };
}

export function drawHeatDots(map, items) {
  const L = window.L;
  const layer = L.layerGroup().addTo(map);
  for (const it of items) {
    L.circle([it.report.lat, it.report.lng], {
      radius: 140, stroke: false, fillColor: colorFor(it.priority), fillOpacity: 0.14,
    }).addTo(layer);
  }
  return layer;
}
