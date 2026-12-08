"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import dynamic from "next/dynamic";
import { ChevronDown, ChevronLeft, ChevronRight, Clock, LocateFixed, MapPin, Search, ShoppingBag, Star, Store } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatKES } from "@/lib/format";
import { discoverStations, type DiscoveredStation } from "@/lib/station-discovery";
import { WATER_CATEGORY_IDS, WATER_CATEGORY_LABELS, offersCategory, type WaterCategoryId } from "@/lib/categories";
import { captureLocationBestEffort, geolocationErrorMessage, type CapturedLocation } from "@/lib/geo";
import { useStations } from "@/components/order/stations-provider";
import { useOrderSession } from "@/components/order/order-session-provider";
import { useOrderEntry } from "@/components/order/order-entry-provider";
import { useCustomer } from "@/components/order/customer-provider";
import { useCartSummary } from "@/components/order/cart-entry";
import { useCartUi } from "@/components/order/cart-ui-provider";
import { useToast } from "@/components/ui/toast";
import { JourneyRecorder } from "@/components/order/journey";
import { addressLabel } from "@/components/layout/site-header";
import { CATEGORY_IMAGES } from "@/components/shared/category-images";
import { startingPrice } from "@/components/shared/station-card";
import { mappable, stationPinData } from "@/components/shared/station-pin-data";
import type { MapInset } from "@/components/ui/station-map";

const StationMap = dynamic(() => import("@/components/ui/station-map").then((m) => m.StationMap), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse bg-muted" />,
});

/** Floating controls over the top of the phone map. */
const TOP_BAR_PX = 76;
const PHONE_LIST_LIMIT = 4;

const focusRing = "outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)]";

function useWide(): boolean {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(min-width: 1024px)");
    const update = () => setWide(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return wide;
}

/** The sheet's height, so the map keeps pins out from under it. */
function useHeight<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setHeight(Math.round(el.getBoundingClientRect().height)));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, height] as const;
}

function firstName(name: string) {
  return name.trim().split(/\s+/)[0] ?? "";
}

function etaLabel(row: DiscoveredStation) {
  return `${row.etaMinutes ?? row.business.avgDeliveryMinutes} min`;
}

/**
 * The app's home: a full-screen map of stations with one sheet that does the
 * work - where the water goes, what kind, and which station. On phones the
 * sheet floats over the bottom of the map; from `lg` it is a side panel.
 */
export function AppHome() {
  const stations = useStations();
  const { address, fulfilment, hydrated } = useOrderSession();
  const { openLocation } = useOrderEntry();
  const { profile, loggedIn } = useCustomer();
  const { count: cartCount } = useCartSummary();
  const { openCart } = useCartUi();
  const { toast } = useToast();
  const wide = useWide();
  const [sheetRef, sheetHeight] = useHeight<HTMLElement>();

  const [category, setCategory] = useState<WaterCategoryId | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [located, setLocated] = useState<CapturedLocation | null>(null);
  const [locating, setLocating] = useState(false);

  // The delivery point the customer chose wins; "locate me" shows where they are now.
  const sessionPoint =
    address && typeof address.lat === "number" && typeof address.lng === "number"
      ? { lat: address.lat, lng: address.lng }
      : null;
  const point = located ? { lat: located.lat, lng: located.lng } : sessionPoint;
  const pointKey = point ? `${point.lat},${point.lng}` : "";

  const rows = useMemo(() => {
    const found = discoverStations({ stations, city: "All cities", location: point, byDistance: Boolean(point) }).results;
    const filtered = category ? found.filter((row) => offersCategory(row.business, category)) : found;
    // Open stations first; discovery's own order holds within each group.
    return [...filtered].sort((a, b) => Number(b.open) - Number(a.open));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `point` is captured by its key
  }, [stations, category, pointKey]);

  const pins = useMemo(() => rows.filter(mappable).map(stationPinData), [rows]);
  const selected = rows.find((row) => row.business.id === selectedId) ?? null;
  const listed = wide ? rows : rows.slice(0, PHONE_LIST_LIMIT);

  const inset: MapInset = wide ? {} : { top: TOP_BAR_PX, bottom: sheetHeight };

  const locate = async () => {
    setLocating(true);
    try {
      const loc = await captureLocationBestEffort();
      setLocated(loc);
      setSelectedId(null);
    } catch (err) {
      toast({ kind: "error", title: "Couldn't find you", message: geolocationErrorMessage(err) });
    } finally {
      setLocating(false);
    }
  };

  const where = addressLabel(address);
  const searchLabel = !hydrated
    ? "Where should we deliver?"
    : fulfilment === "pickup"
      ? where
        ? `Pick up near ${where}`
        : "Where are you collecting from?"
      : where
        ? where
        : "Where should we deliver?";
  const name = loggedIn ? firstName(profile.name) : "";
  const stationHref = (slug: string) => `/browse/${slug}${category ? `?category=${category}` : ""}`;

  return (
    <div className="fixed inset-x-0 top-0 bottom-[var(--tabbar-h)] isolate overflow-hidden bg-muted lg:static lg:grid lg:h-[calc(100dvh-73px)] lg:grid-cols-[420px_minmax(0,1fr)]">
      {/* A station's Back button returns here. */}
      <JourneyRecorder step="browse" href="/app" />
      {/* z-0 keeps Leaflet's own layers under the sheet; its credit line rides above the sheet. */}
      <div
        className="mf-map-under-sheet absolute inset-0 z-0 lg:relative lg:order-2"
        style={{ "--sheet-h": `${sheetHeight}px` } as React.CSSProperties}
      >
        <StationMap
          key={wide ? "wide" : "phone"}
          stations={pins}
          selectedId={selectedId}
          onSelect={setSelectedId}
          userLocation={point}
          frameless
          chrome={wide ? "full" : "minimal"}
          viewportInset={inset}
          className="h-full w-full"
        />
      </div>

      {/* Phone top bar: where the water goes, and the cart. The header carries both from lg. */}
      <div className="pointer-events-none absolute inset-x-4 top-[max(1rem,env(safe-area-inset-top))] z-[600] flex items-center justify-between gap-3 lg:hidden">
        <button
          type="button"
          onClick={openLocation}
          className={cn(
            "pointer-events-auto flex h-11 min-w-0 items-center gap-2 rounded-full bg-white pl-3 pr-4 text-sm font-semibold text-foreground shadow-float",
            focusRing
          )}
        >
          <MapPin className="size-[18px] shrink-0 text-[var(--brand)]" aria-hidden />
          <span className="truncate">{where || (fulfilment === "pickup" ? "Pick up" : "Set your location")}</span>
          <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        </button>
        <button
          type="button"
          onClick={openCart}
          aria-label={cartCount > 0 ? `Cart, ${cartCount} ${cartCount === 1 ? "item" : "items"}` : "Cart, empty"}
          className={cn("pointer-events-auto relative grid size-11 shrink-0 place-items-center rounded-full bg-white text-foreground shadow-float", focusRing)}
        >
          <ShoppingBag className="size-5" aria-hidden />
          {cartCount > 0 && (
            <span className="absolute -right-0.5 -top-0.5 grid min-w-5 place-items-center rounded-full bg-[var(--brand)] px-1 text-[11px] font-bold leading-5 text-white">
              {cartCount}
            </span>
          )}
        </button>
      </div>

      <button
        type="button"
        onClick={() => void locate()}
        disabled={locating}
        aria-label="Show stations near where I am"
        style={{ bottom: sheetHeight + 28 }}
        className={cn(
          "absolute right-4 z-[600] grid size-11 place-items-center rounded-full bg-white text-[var(--brand)] shadow-float disabled:opacity-60 lg:hidden",
          locating && "animate-pulse",
          focusRing
        )}
      >
        <LocateFixed className="size-5" aria-hidden />
      </button>

      <section
        ref={sheetRef}
        aria-label="Order water"
        className="absolute inset-x-0 bottom-0 z-[700] flex max-h-[62%] flex-col rounded-t-[28px] bg-white shadow-[0_-10px_40px_-12px_rgb(11_37_69/0.25)] lg:relative lg:order-1 lg:max-h-none lg:rounded-none lg:border-r lg:border-border lg:shadow-none"
      >
        <div aria-hidden className="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-border lg:hidden" />
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-5 pb-4 pt-3 lg:px-6 lg:pt-6">
          {selected ? (
            <StationPreview
              row={selected}
              href={stationHref(selected.business.slug)}
              onBack={() => setSelectedId(null)}
            />
          ) : (
            <>
              <div>
                <p className="text-[13px] text-muted-foreground">{name ? `Habari, ${name}` : "Karibu"}</p>
                <h1 className="font-display mt-0.5 text-2xl font-bold leading-tight tracking-tight text-foreground">
                  Clean water, at your door
                </h1>
              </div>

              <button
                type="button"
                onClick={openLocation}
                className={cn(
                  "flex h-14 w-full shrink-0 items-center gap-3 rounded-2xl bg-muted px-4 text-left text-base font-semibold text-foreground transition-colors hover:bg-[var(--brand-soft)]",
                  focusRing
                )}
              >
                <Search className="size-5 shrink-0" aria-hidden />
                <span className="min-w-0 flex-1 truncate">{searchLabel}</span>
                <span className="flex h-8 shrink-0 items-center gap-1 rounded-full bg-white px-2.5 text-xs font-semibold text-[var(--brand)]">
                  <Clock className="size-3.5" aria-hidden />
                  {fulfilment === "pickup" ? "Pickup" : "Now"}
                </span>
              </button>

              <div role="group" aria-label="What water do you need?" className="grid shrink-0 grid-cols-4 gap-2">
                {WATER_CATEGORY_IDS.map((id) => {
                  const on = category === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => {
                        setCategory(on ? null : id);
                        setSelectedId(null);
                      }}
                      className={cn(
                        "flex flex-col items-center gap-1.5 rounded-2xl border px-1 pb-2 pt-1.5 text-center transition-colors",
                        on ? "border-2 border-[var(--brand)] bg-[var(--brand-soft)]" : "border-border bg-white hover:border-[var(--brand)]/40",
                        focusRing
                      )}
                    >
                      <span className="relative block size-10 overflow-hidden rounded-xl bg-surface-3">
                        <Image src={CATEGORY_IMAGES[id]} alt="" fill sizes="40px" className="object-cover" />
                      </span>
                      <span className="text-xs font-semibold leading-tight text-foreground">{WATER_CATEGORY_LABELS[id]}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-baseline justify-between">
                <h2 className="text-[15px] font-bold text-foreground">
                  {point ? "Nearby stations" : "Stations"}
                  <span className="ml-1.5 text-sm font-medium text-muted-foreground">
                    <span className="sr-only">: </span>
                    {rows.length}
                  </span>
                </h2>
                <Link href={category ? `/browse?category=${category}` : "/browse"} className={cn("rounded text-[13px] font-semibold text-[var(--brand)]", focusRing)}>
                  See all
                </Link>
              </div>

              {rows.length === 0 ? (
                <p className="rounded-2xl bg-muted px-4 py-5 text-center text-sm text-muted-foreground">
                  No station sells {category ? WATER_CATEGORY_LABELS[category].toLowerCase() : "water"} near here yet.
                  {category && (
                    <>
                      {" "}
                      <button type="button" onClick={() => setCategory(null)} className={cn("font-semibold text-[var(--brand)] underline", focusRing)}>
                        Show all water
                      </button>
                    </>
                  )}
                </p>
              ) : (
                <ul className="-mt-2 divide-y divide-border">
                  {listed.map((row) => (
                    <li key={row.business.id}>
                      <StationRow row={row} onSelect={() => setSelectedId(row.business.id)} />
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      </section>
    </div>
  );
}

function StationRow({ row, onSelect }: { row: DiscoveredStation; onSelect: () => void }) {
  const { business, open } = row;
  const price = startingPrice(business);
  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn("flex w-full items-center gap-3 py-2.5 text-left", !open && "opacity-60", focusRing)}
    >
      <span className={cn("grid size-12 shrink-0 place-items-center rounded-[14px]", open ? "bg-[var(--aqua-soft)] text-[var(--aqua-deep)]" : "bg-muted text-muted-foreground")}>
        <Store className="size-5" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-semibold text-foreground">{business.name}</span>
        <span className="block truncate text-[13px] text-muted-foreground">
          {open ? etaLabel(row) : "Closed now"}
          {business.reviewCount > 0 ? ` · ${business.rating} ★` : " · New"}
          {` · ${formatKES(business.deliveryFee)} delivery`}
        </span>
      </span>
      {price && (
        <span className="shrink-0 text-right">
          <span className="block text-xs text-muted-foreground">from</span>
          <span className="block text-[15px] font-bold text-foreground">{formatKES(price.amount)}</span>
        </span>
      )}
    </button>
  );
}

function StationPreview({ row, href, onBack }: { row: DiscoveredStation; href: string; onBack: () => void }) {
  const { business, open, distanceKm } = row;
  const price = startingPrice(business);
  const facts = [
    open ? `${etaLabel(row)} delivery` : "Closed now",
    distanceKm !== undefined ? `${distanceKm < 10 ? distanceKm.toFixed(1) : Math.round(distanceKm)} km away` : null,
    business.freeDeliveryAbove > 0 ? `Free delivery over ${formatKES(business.freeDeliveryAbove)}` : `${formatKES(business.deliveryFee)} delivery`,
  ].filter(Boolean);
  return (
    <div className="flex flex-col gap-4">
      <button type="button" onClick={onBack} className={cn("-ml-1 flex w-fit items-center gap-1 rounded text-sm font-semibold text-[var(--brand)]", focusRing)}>
        <ChevronLeft className="size-4" aria-hidden /> All stations
      </button>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-[22px] font-bold leading-tight text-foreground">{business.name}</h1>
          <p className="mt-1 flex items-center gap-1 text-[13px] text-muted-foreground">
            {business.reviewCount > 0 ? (
              <>
                <Star className="size-3.5 fill-warning text-warning" aria-hidden /> {business.rating} ({business.reviewCount})
              </>
            ) : (
              "New on MajiFlow"
            )}
            {` · ${business.estates[0] ?? business.city}`}
          </p>
        </div>
        <span
          className={cn(
            "flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-bold",
            open ? "bg-[var(--success-soft)] text-[var(--success)]" : "bg-muted text-muted-foreground"
          )}
        >
          <span className={cn("size-1.5 rounded-full", open ? "bg-[var(--success)]" : "bg-muted-foreground")} />
          {open ? "Open" : "Closed"}
        </span>
      </div>
      <ul className="flex flex-col gap-1.5 text-sm text-foreground">
        {facts.map((fact) => (
          <li key={fact} className="flex items-center gap-2">
            <span aria-hidden className="size-1.5 rounded-full bg-[var(--brand)]" />
            {fact}
          </li>
        ))}
      </ul>
      <Link
        href={href}
        className={cn(
          "flex h-14 items-center justify-between rounded-2xl bg-[var(--cta)] px-5 text-base font-bold text-white shadow-accent transition-colors hover:bg-[var(--cta-hover)]",
          focusRing
        )}
      >
        <span>{open ? "See menu & order" : "See menu"}</span>
        <span className="flex items-center gap-1">
          {price && <span className="text-sm font-semibold opacity-90">from {formatKES(price.amount)}</span>}
          <ChevronRight className="size-5" aria-hidden />
        </span>
      </Link>
      {!open && <p className="-mt-2 text-[13px] text-muted-foreground">This station isn&apos;t taking orders right now. You can still look at its menu.</p>}
    </div>
  );
}
