import { getBusinessAvailability } from "@/lib/business-hours";
import type { Business, BusinessProduct } from "@/lib/types";

/**
 * The station catalog as plain JSON for clients that are not this website
 * (the mobile app). Only what a customer can already see on a station page:
 * no owner, subscription or stock-threshold details. Image paths become
 * absolute URLs on the serving origin so a native client can load them.
 */

export interface PublicProduct {
  id: string;
  name: string;
  unit: string;
  price: number;
  oldPrice: number | null;
  description: string;
  category: BusinessProduct["category"];
  inStock: boolean;
  popular: boolean;
  imageUrl: string | null;
  options: { id: string; label: string; priceDelta: number; deposit: number | null }[];
}

export interface PublicStation {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  city: string;
  estates: string[];
  rating: number;
  reviewCount: number;
  deliveryFee: number;
  freeDeliveryAbove: number;
  avgDeliveryMinutes: number;
  deliveryRadiusKm: number | null;
  verified: boolean;
  acceptsMpesa: boolean;
  accent: string;
  coverUrl: string | null;
  lat: number;
  lng: number;
  availability: { state: "open" | "closed" | "unknown"; label: string };
  products: PublicProduct[];
}

function absolute(path: string | undefined, origin: string): string | null {
  if (!path) return null;
  try {
    return new URL(path, origin).toString();
  } catch {
    return null;
  }
}

function publicProduct(product: BusinessProduct, origin: string): PublicProduct {
  return {
    id: product.id,
    name: product.name,
    unit: product.unit,
    price: product.price,
    oldPrice: product.oldPrice ?? null,
    description: product.description,
    category: product.category,
    inStock: product.stock > 0,
    popular: Boolean(product.popular),
    imageUrl: absolute(product.image, origin),
    options: (product.options ?? []).map((option) => ({
      id: option.id,
      label: option.label,
      priceDelta: option.priceDelta ?? 0,
      deposit: option.deposit ?? null,
    })),
  };
}

export function toPublicStation(station: Business, origin: string, now = new Date()): PublicStation {
  const availability = getBusinessAvailability(station.openingHours, now);
  return {
    id: station.id,
    slug: station.slug,
    name: station.name,
    tagline: station.tagline,
    city: station.city,
    estates: station.estates,
    rating: station.rating,
    reviewCount: station.reviewCount,
    deliveryFee: station.deliveryFee,
    freeDeliveryAbove: station.freeDeliveryAbove,
    avgDeliveryMinutes: station.avgDeliveryMinutes,
    deliveryRadiusKm: station.deliveryRadiusKm ?? null,
    verified: station.verified,
    acceptsMpesa: station.acceptsMpesa,
    accent: station.accent,
    coverUrl: absolute(station.cover?.src, origin),
    lat: station.lat,
    lng: station.lng,
    availability: { state: availability.state, label: availability.hoursLabel },
    products: station.products.filter((product) => !product.hidden).map((product) => publicProduct(product, origin)),
  };
}
