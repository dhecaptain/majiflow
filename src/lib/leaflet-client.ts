import type * as Leaflet from "leaflet";

export type LeafletNS = typeof import("leaflet");

export interface MapPoint {
  lat: number;
  lng: number;
  label?: string;
}

export const NAIROBI_CENTER: [number, number] = [-1.2921, 36.8219];

let leafletPromise: Promise<LeafletNS> | null = null;

export function loadLeaflet(): Promise<LeafletNS> {
  if (!leafletPromise) {
    leafletPromise = (
      // @ts-expect-error - the ESM build ships without type declarations for this path
      import("leaflet/dist/leaflet-src.esm.js")
        .catch(() => import("leaflet"))
    ).then((mod) => {
      const m = mod as { default?: LeafletNS };
      return m.default ?? (mod as LeafletNS);
    });
  }
  return leafletPromise;
}
const OSM_TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const OSM_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

/**
 * Satellite imagery from ArcGIS Location Platform. The key is public by design
 * (restrict it to the site's referrers in the ArcGIS dashboard) and is read at
 * build time. Without it the map offers streets only, never keyless Esri tiles.
 */
const ARCGIS_KEY = process.env.NEXT_PUBLIC_ARCGIS_API_KEY?.trim() ?? "";
export const SATELLITE_AVAILABLE = ARCGIS_KEY.length > 0;
const ESRI_IMAGERY =
  "https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
const ESRI_LABELS =
  "https://static-map-tiles-api.arcgis.com/arcgis/rest/services/static-basemap-tiles-service/v1/arcgis/imagery/labels/static/tile/{z}/{y}/{x}";
const ESRI_ATTRIBUTION =
  'Powered by <a href="https://www.esri.com/">Esri</a> | Esri, Maxar, Earthstar Geographics, and the GIS User Community';

export type TileTheme = "streets" | "satellite";

/**
 * Tile requests always carry the site's origin as the referrer. The tracking
 * and rider pages set `referrer: no-referrer` so their private tokens never
 * leak, but OSM's tile servers answer referrer-less requests with "Access
 * blocked" tiles, and a referrer-restricted ArcGIS key rejects them too.
 * "origin" sends only https://<site>/, never the path with the token.
 */
const TILE_REFERRER_POLICY = "origin" as const;

/**
 * Full-colour OSM streets. The `mf-vivid-tiles` filter lifts OSM's pastel
 * palette a little so parks, water and main roads read at a glance.
 */
function streetsLayer(L: LeafletNS) {
  return L.tileLayer(OSM_TILES, {
    maxZoom: 19,
    className: "mf-vivid-tiles",
    referrerPolicy: TILE_REFERRER_POLICY,
    attribution: OSM_ATTRIBUTION,
  });
}

/** Aerial imagery with road and place labels on top (needs the ArcGIS key). */
function satelliteLayer(L: LeafletNS) {
  const token = encodeURIComponent(ARCGIS_KEY);
  return L.layerGroup([
    L.tileLayer(`${ESRI_IMAGERY}?token=${token}`, {
      maxZoom: 19,
      maxNativeZoom: 19,
      attribution: ESRI_ATTRIBUTION,
      referrerPolicy: TILE_REFERRER_POLICY,
    }),
    // The static labels service serves 512px tiles.
    L.tileLayer(`${ESRI_LABELS}?token=${token}`, {
      maxZoom: 19,
      tileSize: 512,
      zoomOffset: -1,
      referrerPolicy: TILE_REFERRER_POLICY,
    }),
  ]);
}

export interface BaseMapOptions {
  theme?: TileTheme;
  zoomControl?: boolean;
  scrollWheelZoom?: boolean;
  /** Show a Map / Satellite switch in the top-right corner (only when an ArcGIS key is set). */
  layerSwitch?: boolean;
  /** Where the switch sits; the location picker keeps the top clear for search. */
  layerSwitchPosition?: Leaflet.ControlPosition;
  /** Show a metric scale bar in the bottom-left corner. */
  scale?: boolean;
  /** Called once the first batch of tiles has painted. */
  onTilesReady?: () => void;
}

/** Two-button Map / Satellite switch, styled by `.mf-layer-switch` in globals.css. */
function addLayerSwitch(
  L: LeafletNS,
  map: Leaflet.Map,
  layers: Record<TileTheme, Leaflet.Layer>,
  initial: TileTheme,
  position: Leaflet.ControlPosition
) {
  let current = initial;
  const LayerSwitch = L.Control.extend({
    onAdd() {
      const box = L.DomUtil.create("div", "mf-layer-switch leaflet-bar");
      box.setAttribute("role", "group");
      box.setAttribute("aria-label", "Map style");
      const buttons = (["streets", "satellite"] as const).map((theme) => {
        const button = L.DomUtil.create("button", "", box) as HTMLButtonElement;
        button.type = "button";
        button.textContent = theme === "streets" ? "Map" : "Satellite";
        button.setAttribute("aria-pressed", String(theme === current));
        L.DomEvent.on(button, "click", (event) => {
          L.DomEvent.stop(event);
          if (theme === current) return;
          map.removeLayer(layers[current]);
          layers[theme].addTo(map);
          current = theme;
          buttons.forEach((b, i) => b.setAttribute("aria-pressed", String(i === (theme === "streets" ? 0 : 1))));
        });
        return button;
      });
      L.DomEvent.disableClickPropagation(box);
      return box;
    },
  });
  new LayerSwitch({ position }).addTo(map);
}

export function createBaseMap(
  L: LeafletNS,
  el: HTMLElement,
  center: [number, number] = NAIROBI_CENTER,
  zoom = 13,
  options: BaseMapOptions = {}
): Leaflet.Map {
  const {
    theme: requestedTheme = "streets",
    zoomControl = true,
    scrollWheelZoom = true,
    layerSwitch: wantsSwitch = false,
    layerSwitchPosition = "topright",
    scale = false,
    onTilesReady,
  } = options;
  const theme: TileTheme = SATELLITE_AVAILABLE ? requestedTheme : "streets";
  const layerSwitch = wantsSwitch && SATELLITE_AVAILABLE;
  const map = L.map(el, {
    attributionControl: true,
    zoomControl: false,
    scrollWheelZoom,
  }).setView(center, zoom);

  const streets = streetsLayer(L);
  const layers: Record<TileTheme, Leaflet.Layer> = {
    streets,
    satellite: theme === "satellite" || layerSwitch ? satelliteLayer(L) : streets,
  };
  layers[theme].addTo(map);

  if (onTilesReady) {
    let fired = false;
    const ready = () => {
      if (fired) return;
      fired = true;
      onTilesReady();
    };
    map.on("layeradd", (e) => {
      if (e.layer instanceof L.TileLayer) e.layer.once("load", ready);
    });
    map.eachLayer((layer) => {
      if (layer instanceof L.TileLayer) layer.once("load", ready);
    });
  }
  if (layerSwitch) addLayerSwitch(L, map, layers, theme, layerSwitchPosition);
  if (zoomControl) L.control.zoom({ position: "bottomright" }).addTo(map);
  if (scale) L.control.scale({ position: "bottomleft", imperial: false, maxWidth: 110 }).addTo(map);
  return map;
}

function dot(color: string, size: number, glow?: string) {
  return `<span style="display:block;width:${size}px;height:${size}px;border-radius:9999px;background:${color};border:3px solid #fff;box-shadow:${glow ?? "0 1px 5px rgba(0,0,0,.45)"}"></span>`;
}

/**
 * Teardrop pin with an optional short label in the head.
 * The tip sits on the coordinate, so the anchor is the bottom point.
 */
function teardrop(
  L: LeafletNS,
  opts: { color: string; label?: string; selected?: boolean; closed?: boolean }
) {
  const { color, label = "", selected = false, closed = false } = opts;
  const w = selected ? 34 : 28;
  const h = selected ? 44 : 36;
  const fill = closed ? "var(--map-pin-closed)" : color;
  const scale = selected ? "transform:scale(1.02);" : "";
  const halo = selected
    ? `<span style="position:absolute;left:50%;top:${h - 20}px;transform:translate(-50%,-50%);width:44px;height:44px;border-radius:9999px;background:${fill};opacity:.18"></span>`
    : "";
  const html = `
    <span style="position:relative;display:block;width:${w}px;height:${h}px;${scale}">
      ${halo}
      <svg width="${w}" height="${h}" viewBox="0 0 28 36" fill="none" xmlns="http://www.w3.org/2000/svg" style="position:relative;display:block;filter:drop-shadow(0 3px 4px rgba(0,0,0,.3))">
        <path d="M14 0C6.3 0 0 6.2 0 13.9 0 24 14 36 14 36s14-12 14-22.1C28 6.2 21.7 0 14 0Z" fill="${fill}" stroke="#fff" stroke-width="1.5"/>
        ${label ? `<text x="14" y="18" text-anchor="middle" font-family="system-ui,sans-serif" font-size="11" font-weight="700" fill="#fff">${label}</text>` : `<circle cx="14" cy="14" r="5" fill="#fff"/>`}
      </svg>
    </span>`;
  return L.divIcon({
    className: "",
    html,
    iconSize: [w, h],
    iconAnchor: [w / 2, h],
  });
}

export type PinState = "open" | "closed" | "unknown";

const PIN_COLORS: Record<PinState, string> = {
  open: "var(--brand)",
  closed: "var(--map-pin-closed)",
  unknown: "var(--warning)",
};

/**
 * Price-tag pin for the browse map: a rounded label ("KES 50") colored by
 * whether the station is open, with a pointer whose tip sits on the station.
 * Without a price it falls back to the station's initials.
 */
export function stationTagPin(
  L: LeafletNS,
  opts: { text: string; state: PinState; selected?: boolean }
) {
  const { text, state, selected = false } = opts;
  const fill = selected ? "var(--ink)" : PIN_COLORS[state];
  const fontSize = selected ? 13 : 12;
  const padX = selected ? 11 : 9;
  const h = selected ? 30 : 26;
  // Rough width: Leaflet needs an icon size for the anchor; the label is short.
  const w = Math.round(text.length * fontSize * 0.62 + padX * 2 + (state === "open" ? 10 : 0));
  const dotHtml =
    state === "open"
      ? `<span style="width:6px;height:6px;border-radius:9999px;background:#4ade80;box-shadow:0 0 0 2px rgba(255,255,255,.35);flex:none"></span>`
      : "";
  const html = `
    <span style="position:relative;display:block;width:${w}px;height:${h + 7}px;filter:drop-shadow(0 3px 5px rgba(0,0,0,.3))">
      <span style="display:flex;align-items:center;justify-content:center;gap:4px;height:${h}px;padding:0 ${padX}px;border-radius:9999px;border:2px solid #fff;background:${fill};color:#fff;font:700 ${fontSize}px/1 system-ui,sans-serif;white-space:nowrap">${dotHtml}${text}</span>
      <span style="position:absolute;left:50%;top:${h - 2}px;width:0;height:0;transform:translateX(-50%);border-left:6px solid transparent;border-right:6px solid transparent;border-top:8px solid ${fill}"></span>
    </span>`;
  return L.divIcon({
    className: "",
    html,
    iconSize: [w, h + 7],
    iconAnchor: [w / 2, h + 7],
    popupAnchor: [0, -(h + 4)],
  });
}

/** Station pin; pass `closed` to grey it out and `label` for the initials. */
export function stationPin(L: LeafletNS, label = "", closed = false, color = "var(--brand)") {
  return teardrop(L, { color, label, closed });
}

export function selectedPin(L: LeafletNS, label = "", color = "var(--brand)") {
  return teardrop(L, { color, label, selected: true });
}

/** The customer's location: a pulsing aqua dot. */
export function userPin(L: LeafletNS, size = 16) {
  return L.divIcon({
    className: "",
    html: `<span style="position:relative;display:block;width:${size}px;height:${size}px">
      <span style="position:absolute;inset:0;border-radius:9999px;background:var(--brand);opacity:.35;animation:ping-slow 2.4s cubic-bezier(0,0,.2,1) infinite"></span>
      <span style="display:block;width:${size}px;height:${size}px;border-radius:9999px;background:var(--brand);border:3px solid #fff;box-shadow:0 1px 6px rgba(0,0,0,.4)"></span>
    </span>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

/** Backwards-compatible aliases used by the live order map. */
export const youPin = (L: LeafletNS, size = 16) => userPin(L, size);
export const selectedStationPin = selectedPin;

export function addressPin(L: LeafletNS, size = 14) {
  return L.divIcon({
    className: "",
    html: dot("var(--muted-foreground)", size, "0 1px 4px rgba(0,0,0,.4)"),
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

export function finitePoint(p: { lat?: number; lng?: number } | null | undefined): boolean {
  return (
    !!p && typeof p.lat === "number" && typeof p.lng === "number" && Number.isFinite(p.lat) && Number.isFinite(p.lng)
  );
}
