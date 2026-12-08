/**
 * Talks to the MajiFlow web backend. The base URL comes from
 * EXPO_PUBLIC_API_URL (see .env.example); it defaults to production.
 * For a dev server on your computer, use its LAN address, e.g.
 * EXPO_PUBLIC_API_URL=http://192.168.1.20:3000 — "localhost" on a phone is the phone.
 */
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? "https://majiconnect.davidpolycarp298.workers.dev").replace(/\/$/, "");

export type Category = "remineralised" | "refill" | "dispenser" | "bottled";

export interface Product {
  id: string;
  name: string;
  unit: string;
  price: number;
  oldPrice: number | null;
  description: string;
  category: Category;
  inStock: boolean;
  popular: boolean;
  imageUrl: string | null;
  options: { id: string; label: string; priceDelta: number; deposit: number | null }[];
}

export interface Station {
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
  products: Product[];
}

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function fetchStations(signal?: AbortSignal): Promise<Station[]> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api/stations`, { signal, headers: { Accept: "application/json" } });
  } catch (error) {
    if ((error as Error).name === "AbortError") throw error;
    throw new ApiError("You seem to be offline. Check your connection and try again.", 0);
  }
  const body = (await res.json().catch(() => null)) as { stations?: Station[]; error?: string } | null;
  if (!res.ok || !body?.stations) {
    throw new ApiError(body?.error ?? "Stations are unavailable right now. Try again shortly.", res.status);
  }
  return body.stations;
}

/** The station's page on the website, where ordering happens until the app has its own checkout. */
export function stationWebUrl(slug: string) {
  return `${API_URL}/browse/${encodeURIComponent(slug)}`;
}
