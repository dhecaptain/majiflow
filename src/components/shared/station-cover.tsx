"use client";

import { useMemo } from "react";
import Image, { type StaticImageData } from "next/image";
import kiosk from "@/assets/images/stations/kiosk.webp";
import vendors from "@/assets/images/stations/vendors.webp";
import boda from "@/assets/images/stations/boda.webp";
import bike from "@/assets/images/stations/bike.webp";
import jugs from "@/assets/images/stations/jugs.webp";
import bottles from "@/assets/images/stations/bottles.webp";
import { cn } from "@/lib/utils";
import { useStations } from "@/components/order/stations-provider";

/**
 * A station's cover photo. Stations can't upload their own photo yet, so each
 * one gets a photo of local water refill and delivery (see IMAGE-SOURCES.md).
 * Photos go round in the stations' alphabetical order, so neighbours differ
 * and a station keeps its photo; a station missing from the list (an old
 * order, say) falls back to a hash of its slug.
 */
const COVERS: StaticImageData[] = [kiosk, vendors, boda, bike, jugs, bottles];

/** FNV-1a: spreads similar slugs better than a plain multiply-and-add. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

/** The cover for `slug`, given every listed station's slug. */
export function stationCoverImage(slug: string, allSlugs: readonly string[]): StaticImageData {
  const index = [...allSlugs].sort().indexOf(slug);
  return COVERS[(index >= 0 ? index : hash(slug)) % COVERS.length]!;
}

const SIZES = {
  card: "(min-width: 1280px) 360px, (min-width: 1024px) 380px, (min-width: 640px) 45vw, 92vw",
  banner: "(min-width: 1200px) 1152px, 100vw",
  thumb: "48px",
} as const;

export function StationCover({
  slug,
  className,
  size = "card",
  muted = false,
  eager = false,
}: {
  slug: string;
  className?: string;
  /** "card" for list tiles, "banner" for the station page header, "thumb" for small squares. */
  size?: keyof typeof SIZES;
  /** Closed stations: softer and greyer, still recognisable. */
  muted?: boolean;
  /** Above the fold (the station page banner): load straight away. */
  eager?: boolean;
}) {
  const stations = useStations();
  const src = useMemo(() => stationCoverImage(slug, stations.map((s) => s.slug)), [slug, stations]);
  return (
    <Image
      src={src}
      alt=""
      fill
      placeholder="blur"
      sizes={SIZES[size]}
      loading={eager ? "eager" : undefined}
      fetchPriority={eager ? "high" : undefined}
      className={cn(
        "object-cover",
        // The banner is a wide strip: keep heads and riders in frame.
        size === "banner" && "object-[50%_30%]",
        muted && "saturate-[0.45]",
        className
      )}
    />
  );
}
