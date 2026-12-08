import { API_URL } from "@/lib/api";
import { authHeaders } from "@/lib/session";

/** A delivery address saved to the signed-in customer's account (website or app). */
export interface SavedAddress {
  id: string;
  label: string;
  estate: string;
  street?: string;
  building?: string;
  floor?: string;
  city?: string;
  landmark?: string;
  notes?: string;
  phone: string;
  lat?: number;
  lng?: number;
  accuracy?: number;
  locationAt?: string;
  isDefault: boolean;
}

/** Only an address with a map pin can be delivered to: the rider and the delivery-area check need the point. */
export type PinnedAddress = SavedAddress & { lat: number; lng: number };

export const isPinned = (a: SavedAddress): a is PinnedAddress =>
  typeof a.lat === "number" && typeof a.lng === "number";

export type AddressList = { ok: true; addresses: SavedAddress[] } | { ok: false; status: number };

export async function fetchAddresses(signal?: AbortSignal): Promise<AddressList> {
  try {
    const res = await fetch(`${API_URL}/api/account/addresses`, {
      signal,
      headers: { Accept: "application/json", ...authHeaders() },
    });
    const json = (await res.json().catch(() => null)) as { addresses?: SavedAddress[] } | null;
    if (!res.ok || !Array.isArray(json?.addresses)) return { ok: false, status: res.status };
    return { ok: true, addresses: json.addresses };
  } catch (error) {
    if ((error as Error).name === "AbortError") throw error;
    return { ok: false, status: 0 };
  }
}

export interface NewAddress {
  label: string;
  estate: string;
  street?: string;
  building?: string;
  floor?: string;
  city?: string;
  notes?: string;
  phone: string;
  lat: number;
  lng: number;
  accuracy?: number;
  locationAt: string;
}

/** Save to the account. The server merges the same place saved twice instead of duplicating it. */
export async function saveAddress(address: NewAddress): Promise<boolean> {
  try {
    const res = await fetch(`${API_URL}/api/account/addresses`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", ...authHeaders() },
      body: JSON.stringify(address),
    });
    return res.ok;
  } catch {
    return false;
  }
}
