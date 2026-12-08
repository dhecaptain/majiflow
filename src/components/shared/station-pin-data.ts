import { startingPrice } from "@/components/shared/station-card";
import type { StationPinData } from "@/components/ui/station-map";
import type { DiscoveredStation } from "@/lib/station-discovery";

/** A discovered station as the map draws it: price tag, open state, ETA and reach. */
export function stationPinData({ business, distanceKm, etaMinutes }: DiscoveredStation): StationPinData {
  const price = startingPrice(business);
  return {
    id: business.id,
    slug: business.slug,
    name: business.name,
    city: business.estates[0] ?? business.city,
    lat: business.lat,
    lng: business.lng,
    deliveryFee: business.deliveryFee,
    freeDeliveryAbove: business.freeDeliveryAbove,
    distanceKm,
    etaMinutes: etaMinutes ?? business.avgDeliveryMinutes,
    fromPrice: price?.amount ?? null,
    fromRefill: price?.refills ?? false,
    openingHours: business.openingHours,
    verified: business.verified,
    rating: business.rating,
    reviewCount: business.reviewCount,
    deliveryRadiusKm: business.deliveryRadiusKm,
  };
}

/** Only stations with a real position can go on the map. */
export function mappable(row: DiscoveredStation): boolean {
  return Number.isFinite(row.business.lat) && Number.isFinite(row.business.lng);
}
