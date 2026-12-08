import type { Product, Station } from "@/lib/api";

const kes = new Intl.NumberFormat("en-KE", { maximumFractionDigits: 0 });

export function formatKES(amount: number) {
  return `KES ${kes.format(amount)}`;
}

export type LatLng = { latitude: number; longitude: number };

/** Great-circle distance in km. */
export function distanceKm(a: LatLng, b: LatLng) {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function formatDistance(km: number) {
  return km < 1 ? `${Math.round(km * 1000)} m` : `${km < 10 ? km.toFixed(1) : Math.round(km)} km`;
}

/**
 * Shopper-facing categories, named and grouped exactly as on the website
 * (src/lib/categories.ts there), so the app and site never disagree.
 */
export type WaterCategoryId = "refills" | "new-bottles" | "bottled-packs" | "dispensers";

export const WATER_CATEGORIES: { id: WaterCategoryId; label: string }[] = [
  { id: "refills", label: "Refills" },
  { id: "new-bottles", label: "New bottles" },
  { id: "bottled-packs", label: "Bottled packs" },
  { id: "dispensers", label: "Dispensers" },
];

export function productInCategory(product: Pick<Product, "category" | "unit">, category: WaterCategoryId) {
  if (category === "refills") return product.category === "refill";
  if (category === "dispensers") return product.category === "dispenser";
  if (product.category !== "bottled") return false;
  return category === "new-bottles" ? product.unit === "can" : product.unit !== "can";
}

export function offersCategory(station: Station, category: WaterCategoryId) {
  return station.products.some((p) => productInCategory(p, category));
}

/** Lowest in-stock price in a category (or across the menu), for "from KES …" lines. */
export function startingPrice(station: Station, category?: WaterCategoryId | null) {
  const prices = station.products
    .filter((p) => p.inStock && (!category || productInCategory(p, category)))
    .map((p) => p.price);
  return prices.length ? Math.min(...prices) : null;
}
