"use client";

import { useEffect, useRef, useState } from "react";
import type * as Leaflet from "leaflet";
import {
  createBaseMap,
  finitePoint,
  loadLeaflet,
  stationTagPin,
  youPin,
  type LeafletNS,
  type PinState,
} from "@/lib/leaflet-client";
import { getBusinessAvailability } from "@/lib/business-hours";
import { formatKES } from "@/lib/format";
import type { WeeklyOperatingHours } from "@/lib/types";
import { MapPlaceholder } from "@/components/ui/map-placeholder";
import "leaflet/dist/leaflet.css";

export interface StationPinData {
  id: string;
  slug: string;
  name: string;
  city: string;
  lat: number;
  lng: number;
  deliveryFee: number;
  distanceKm?: number;
  /** Orders at or above this subtotal deliver free; 0 means never. */
  freeDeliveryAbove?: number;
  /** Cheapest visible price, shown on the pin ("KES 50"). */
  fromPrice?: number | null;
  /** True when the cheapest price is a refill. */
  fromRefill?: boolean;
  /** Rider ETA to the customer, or the station's stated delivery time. */
  etaMinutes?: number;
  openingHours?: WeeklyOperatingHours;
  verified?: boolean;
  rating?: number;
  reviewCount?: number;
  /** How far the station delivers, drawn as a ring when selected. */
  deliveryRadiusKm?: number;
}

export interface UserLocation {
  lat: number;
  lng: number;
  accuracy?: number;
}

interface StationMapProps {
  stations: StationPinData[];
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  userLocation?: UserLocation | null;
  center?: [number, number];
  zoom?: number;
  className?: string;
  /** Full-bleed usage (e.g. the full-screen browse map): no card frame. */
  frameless?: boolean;
  /**
   * Pixels of the map covered by floating UI (a bottom sheet, a top bar).
   * Fitting and panning keep pins inside the part that stays visible.
   */
  viewportInset?: MapInset;
  /**
   * "full": zoom buttons, scale, Map/Satellite switch and the legend.
   * "minimal": just the map, for screens whose own UI floats over the edges.
   * Read when the map is created.
   */
  chrome?: "full" | "minimal";
}

export interface MapInset {
  top?: number;
  right?: number;
  bottom?: number;
  left?: number;
}

const FIT_MARGIN = 28;
const SELECTED_ZOOM = 13;

/** Pan so a point sits in the middle of the visible part of the map, not under the inset. */
function panIntoView(L: LeafletNS, map: Leaflet.Map, latlng: [number, number], inset: MapInset, zoom?: number) {
  const z = zoom ?? map.getZoom();
  const shift = L.point(((inset.left ?? 0) - (inset.right ?? 0)) / 2, ((inset.top ?? 0) - (inset.bottom ?? 0)) / 2);
  const target = map.unproject(map.project(latlng, z).subtract(shift), z);
  if (zoom === undefined) map.panTo(target, { animate: true });
  else map.setView(target, z, { animate: true });
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string
  );
}

const STATE_TEXT: Record<PinState, { label: string; color: string }> = {
  open: { label: "Open now", color: "var(--success)" },
  closed: { label: "Closed now", color: "var(--danger)" },
  unknown: { label: "Hours not confirmed", color: "var(--warning)" },
};

function distanceLabel(km: number) {
  if (km < 1) return `${Math.round(km * 1000)} m away`;
  return `${km < 10 ? km.toFixed(1) : Math.round(km)} km away`;
}

function popupHtml(s: StationPinData, state: PinState, hoursLabel: string) {
  const status = STATE_TEXT[state];
  const facts: string[] = [];
  if (typeof s.etaMinutes === "number") facts.push(`~${Math.round(s.etaMinutes)} min delivery`);
  if (typeof s.distanceKm === "number") facts.push(distanceLabel(s.distanceKm));
  const fee =
    s.deliveryFee > 0 ? `${formatKES(s.deliveryFee)} delivery` : "Free delivery";
  const free =
    s.deliveryFee > 0 && s.freeDeliveryAbove && s.freeDeliveryAbove > 0
      ? ` · free over ${formatKES(s.freeDeliveryAbove)}`
      : "";
  const rating =
    s.reviewCount && s.reviewCount > 0 && Number.isFinite(s.rating)
      ? `<span style="color:var(--foreground);font-weight:600">★ ${s.rating!.toFixed(1)}</span> <span>(${s.reviewCount})</span> · `
      : "";
  const price =
    typeof s.fromPrice === "number"
      ? `<div style="margin-top:8px;font-weight:700;color:var(--foreground);font-size:14px">${s.fromRefill ? "Refills" : "Items"} from ${formatKES(s.fromPrice)}</div>`
      : "";
  return `<div style="min-width:200px;max-width:240px;font:13px/1.4 system-ui,sans-serif;color:var(--muted-foreground)">
    <div style="display:flex;align-items:center;gap:6px">
      <strong style="font-size:15px;color:var(--foreground)">${escapeHtml(s.name)}</strong>
      ${s.verified ? `<span title="Verified station" style="color:var(--brand);font-size:12px;font-weight:700">✓ Verified</span>` : ""}
    </div>
    <div style="margin-top:2px">${rating}${escapeHtml(s.city)}</div>
    <div style="margin-top:6px;display:flex;align-items:center;gap:6px">
      <span style="width:8px;height:8px;border-radius:9999px;background:${status.color};flex:none"></span>
      <span style="color:${status.color};font-weight:600">${status.label}</span>
      <span>· ${escapeHtml(hoursLabel)}</span>
    </div>
    ${facts.length ? `<div style="margin-top:4px">${facts.join(" · ")}</div>` : ""}
    <div style="margin-top:2px">${fee}${free}</div>
    ${price}
    <a href="/browse/${encodeURIComponent(s.slug)}" style="display:block;margin-top:10px;padding:8px 12px;border-radius:9999px;background:var(--brand);color:#fff;text-align:center;font-weight:700;text-decoration:none">View menu</a>
  </div>`;
}

export function StationMap({
  stations,
  selectedId,
  onSelect,
  userLocation,
  center,
  zoom = 12,
  className = "",
  frameless = false,
  viewportInset,
  chrome = "full",
}: StationMapProps) {
  // Read through a ref so a changing inset object never re-runs the fit.
  const insetRef = useRef<MapInset>(viewportInset ?? {});
  useEffect(() => {
    insetRef.current = viewportInset ?? {};
  });
  const insetKey = viewportInset
    ? [viewportInset.top, viewportInset.right, viewportInset.bottom, viewportInset.left].join(",")
    : "";
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<Leaflet.Map | null>(null);
  const LRef = useRef<LeafletNS | null>(null);
  const [ready, setReady] = useState(false);
  // Leaflet loads asynchronously, so the pin effects below must re-run once
  // the map exists; otherwise stations already loaded never get pins.
  const [mapReady, setMapReady] = useState(false);
  const markersRef = useRef<Map<string, Leaflet.Marker>>(new Map());
  const userRef = useRef<{ marker: Leaflet.Marker; circle: Leaflet.Circle } | null>(null);
  const radiusRef = useRef<Leaflet.Circle | null>(null);
  const selectRef = useRef(onSelect);
  const fittedRef = useRef(false);

  useEffect(() => {
    selectRef.current = onSelect;
  });

  // Create the map once.
  useEffect(() => {
    let disposed = false;
    const el = containerRef.current;
    const markers = markersRef.current;
    if (!el) return;

    (async () => {
      const L = await loadLeaflet();
      if (disposed || !containerRef.current) return;
      LRef.current = L;
      const start = center ?? (userLocation ? [userLocation.lat, userLocation.lng] : undefined);
      const full = chrome === "full";
      const map = createBaseMap(L, containerRef.current, start ?? undefined, zoom, {
        layerSwitch: full,
        scale: full,
        zoomControl: full,
        onTilesReady: () => setReady(true),
      });
      mapRef.current = map;
      setMapReady(true);
      map.whenReady(() => map.invalidateSize());
    })();

    return () => {
      disposed = true;
      userRef.current?.marker.remove();
      userRef.current?.circle.remove();
      userRef.current = null;
      radiusRef.current?.remove();
      radiusRef.current = null;
      markers.forEach((m) => m.remove());
      markers.clear();
      mapRef.current?.remove();
      mapRef.current = null;
      LRef.current = null;
      fittedRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync station pins.
  useEffect(() => {
    const L = LRef.current;
    const map = mapRef.current;
    if (!L || !map) return;

    const seen = new Set<string>();
    for (const s of stations) {
      if (!finitePoint(s)) continue;
      seen.add(s.id);
      const selected = s.id === selectedId;
      const { state, hoursLabel } = getBusinessAvailability(s.openingHours);
      const text =
        typeof s.fromPrice === "number"
          ? formatKES(s.fromPrice)
          : s.name.split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("");
      const icon = stationTagPin(L, { text, state, selected });
      const zIndex = selected ? 800 : state === "open" ? 200 : 0;
      let marker = markersRef.current.get(s.id);
      if (!marker) {
        marker = L.marker([s.lat, s.lng], {
          icon,
          keyboard: false,
          zIndexOffset: zIndex,
          title: s.name,
          riseOnHover: true,
        })
          .addTo(map)
          .on("click", () => selectRef.current?.(s.id));
        markersRef.current.set(s.id, marker);
      } else {
        marker.setIcon(icon);
        marker.setZIndexOffset(zIndex);
      }
      // With `onSelect` the page shows its own station card, so the pin only
      // gets a hover label; on its own the map shows the details in a popup.
      if (selectRef.current) {
        const status = STATE_TEXT[state];
        const eta = typeof s.etaMinutes === "number" ? ` · ~${Math.round(s.etaMinutes)} min` : "";
        marker.unbindPopup();
        marker.bindTooltip(
          `<strong>${escapeHtml(s.name)}</strong><br><span style="color:${status.color};font-weight:600">${status.label}</span>${eta}`,
          { direction: "top", offset: [0, -34], className: "mf-station-tooltip" }
        );
      } else {
        marker.bindPopup(popupHtml(s, state, hoursLabel), {
          className: "mf-station-popup",
          maxWidth: 260,
          autoPanPadding: [16, 72],
        });
      }
    }
    markersRef.current.forEach((marker, id) => {
      if (!seen.has(id)) {
        marker.remove();
        markersRef.current.delete(id);
      }
    });

    // Ring showing how far the selected station delivers, when it says.
    radiusRef.current?.remove();
    radiusRef.current = null;
    if (selectedId) {
      const sel = stations.find((s) => s.id === selectedId);
      if (sel && finitePoint(sel)) {
        if (sel.deliveryRadiusKm && sel.deliveryRadiusKm > 0) {
          radiusRef.current = L.circle([sel.lat, sel.lng], {
            radius: sel.deliveryRadiusKm * 1000,
            color: "#0057e6",
            weight: 2,
            dashArray: "6 6",
            fillColor: "#0057e6",
            fillOpacity: 0.06,
            interactive: false,
          }).addTo(map);
        }
        // Close enough to see the streets around the station.
        panIntoView(L, map, [sel.lat, sel.lng], insetRef.current, Math.max(map.getZoom(), SELECTED_ZOOM));
      }
    }
  }, [stations, selectedId, mapReady]);

  // The floating UI changed size (a sheet grew or shrank): keep the selected station in view.
  useEffect(() => {
    const L = LRef.current;
    const map = mapRef.current;
    if (!L || !map || !selectedId) return;
    const sel = stations.find((s) => s.id === selectedId);
    if (sel && finitePoint(sel)) panIntoView(L, map, [sel.lat, sel.lng], insetRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a size change re-pans
  }, [insetKey]);

  // Sync the user's location dot.
  useEffect(() => {
    const L = LRef.current;
    const map = mapRef.current;
    if (!L || !map) return;

    if (!userLocation || !finitePoint(userLocation)) {
      userRef.current?.marker.remove();
      userRef.current?.circle.remove();
      userRef.current = null;
      return;
    }
    const latlng: [number, number] = [userLocation.lat, userLocation.lng];
    if (!userRef.current) {
      const marker = L.marker(latlng, { icon: youPin(L), keyboard: false, zIndexOffset: 600 })
        .addTo(map)
        .bindTooltip("You", { direction: "top", offset: [0, -10] });
      const circle = L.circle(latlng, {
        radius: userLocation.accuracy ?? 60,
        color: "#0057e6",
        weight: 1,
        fillColor: "#0057e6",
        fillOpacity: 0.12,
      }).addTo(map);
      userRef.current = { marker, circle };
    } else {
      userRef.current.marker.setLatLng(latlng);
      userRef.current.circle.setLatLng(latlng);
      userRef.current.circle.setRadius(userLocation.accuracy ?? 60);
    }
  }, [userLocation, mapReady]);

  // Fit bounds to results once (or when the set of stations changes meaningfully).
  useEffect(() => {
    const L = LRef.current;
    const map = mapRef.current;
    if (!L || !map || selectedId) return;
    const pts = stations.filter(finitePoint).map((s) => [s.lat, s.lng] as [number, number]);
    if (pts.length === 0) return;
    if (userLocation && finitePoint(userLocation)) pts.push([userLocation.lat, userLocation.lng]);
    const inset = insetRef.current;
    if (pts.length === 1) {
      panIntoView(L, map, pts[0], inset, 15);
      return;
    }
    map.fitBounds(L.latLngBounds(pts), {
      animate: true,
      paddingTopLeft: [(inset.left ?? 0) + FIT_MARGIN, (inset.top ?? 0) + FIT_MARGIN],
      paddingBottomRight: [(inset.right ?? 0) + FIT_MARGIN, (inset.bottom ?? 0) + FIT_MARGIN],
      maxZoom: 15,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stations.map((s) => s.id).join(","), userLocation?.lat, userLocation?.lng, mapReady, insetKey]);

  return (
    <div
      className={`relative overflow-hidden bg-muted ${frameless ? "" : "rounded-2xl border border-border"} ${className}`}
    >
      <div
        ref={containerRef}
        className="h-full w-full"
        role="application"
        aria-label="Map of refill stations"
      />
      {mapReady && chrome === "full" && stations.length > 0 && (
        <div
          className="pointer-events-none absolute bottom-9 left-2.5 z-[500] flex items-center gap-3 rounded-full bg-white/95 px-3 py-1.5 text-[11px] font-semibold text-foreground shadow-soft backdrop-blur"
          aria-hidden
        >
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-[var(--brand)]" /> Open
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-[var(--map-pin-closed)]" /> Closed
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-[var(--warning)]" /> Hours unknown
          </span>
        </div>
      )}
      {!ready && <MapPlaceholder />}
    </div>
  );
}
