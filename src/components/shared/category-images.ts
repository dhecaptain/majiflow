import type { StaticImageData } from "next/image";
import refills from "@/assets/images/categories/refills.jpg";
import newBottles from "@/assets/images/categories/new-bottles.jpg";
import bottledPacks from "@/assets/images/categories/bottled-packs.jpg";
import dispensers from "@/assets/images/categories/dispensers.jpg";
import type { WaterCategoryId } from "@/lib/categories";

/**
 * One photo per water type (sources in IMAGE-SOURCES.md). Imported rather than
 * served from /public so each file gets a content-hashed URL: swapping a photo
 * can never be hidden by a cached copy of the old one.
 */
export const CATEGORY_IMAGES: Record<WaterCategoryId, StaticImageData> = {
  refills,
  "new-bottles": newBottles,
  "bottled-packs": bottledPacks,
  dispensers,
};
