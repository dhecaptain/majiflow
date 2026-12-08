import { randomUUID } from "expo-crypto";

import { API_URL } from "@/lib/api";
import type { ResolvedLine } from "@/lib/cart";
import type { Fulfilment } from "@/lib/pricing";
import { authHeaders } from "@/lib/session";
import { KEYS, readJSON, writeJSON } from "@/lib/storage";

export type OrderStatus =
  | "pending"
  | "accepted"
  | "preparing"
  | "rider_assigned"
  | "out_for_delivery"
  | "delivered"
  | "rejected"
  | "cancelled";

export interface Order {
  id: string;
  orderNumber: string;
  businessId: string;
  businessName: string;
  customerName: string;
  items: {
    productId: string;
    name: string;
    quantity: number;
    unitPrice: number;
    optionId?: string;
    optionLabel?: string;
    deposit?: number;
  }[];
  subtotal: number;
  deliveryFee: number;
  deposit?: number;
  total: number;
  fulfilment?: Fulfilment;
  payment: "cod" | "mpesa" | "card";
  status: OrderStatus;
  address: { label: string; estate: string; city?: string };
  placedAt: string;
  eta?: string;
  rider?: { name: string; phone?: string };
  timeline?: { status: OrderStatus; at: string }[];
  /** Customer-facing reason given with a rejection or cancellation. */
  closedReason?: string;
}

export const ACTIVE: OrderStatus[] = ["pending", "accepted", "preparing", "rider_assigned", "out_for_delivery"];

export const STATUS_TEXT: Record<OrderStatus, { title: string; detail: string }> = {
  pending: { title: "Waiting for the station", detail: "The station will confirm your order shortly." },
  accepted: { title: "Order accepted", detail: "The station has your order." },
  preparing: { title: "Being prepared", detail: "Your water is being filled and packed." },
  rider_assigned: { title: "Rider assigned", detail: "A rider is picking up your order." },
  out_for_delivery: { title: "On the way", detail: "Your rider is heading to you." },
  delivered: { title: "Delivered", detail: "Enjoy your water." },
  rejected: { title: "Declined by the station", detail: "The station couldn't take this order. You haven't been charged." },
  cancelled: { title: "Cancelled", detail: "This order was cancelled. You haven't been charged." },
};

/** What the customer typed, kept on this phone (only if they chose to save it). */
export interface SavedDetails {
  name: string;
  phone: string;
  estate: string;
  street: string;
  building: string;
  floor: string;
  notes: string;
}

export interface PlaceOrderInput {
  attemptId: string;
  station: { id: string; name: string };
  lines: ResolvedLine[];
  totals: { subtotal: number; deliveryFee: number; deposit: number; total: number };
  fulfilment: Fulfilment;
  details: SavedDetails;
  /** Town from the customer's location, when known. */
  city?: string;
  pin: { lat: number; lng: number; accuracy?: number; at: string } | null;
  smsUpdates: boolean;
}

export type PlaceOrderResult =
  | { ok: true; order: Order }
  | { ok: false; error: string; fields: Record<string, string> };

/** A new id per checkout attempt; the server returns the same order if the same attempt is retried. */
export function newAttemptId() {
  return `app-${randomUUID()}`;
}

export async function placeOrder(input: PlaceOrderInput): Promise<PlaceOrderResult> {
  const { details, pin } = input;
  const body = {
    id: input.attemptId,
    businessId: input.station.id,
    businessName: input.station.name,
    customerName: details.name.trim(),
    customerPhone: details.phone.trim(),
    items: input.lines.map((l) => ({
      productId: l.productId,
      name: l.product.name,
      quantity: l.quantity,
      unitPrice: l.unitPrice,
      ...(l.optionId ? { optionId: l.optionId } : {}),
    })),
    subtotal: input.totals.subtotal,
    deliveryFee: input.totals.deliveryFee,
    deposit: input.totals.deposit,
    total: input.totals.total,
    fulfilment: input.fulfilment,
    payment: "cod",
    paymentState: "pending",
    status: "pending",
    placedAt: new Date().toISOString(),
    address:
      input.fulfilment === "pickup"
        ? undefined
        : {
            label: "Delivery",
            estate: details.estate.trim(),
            city: input.city?.trim() || undefined,
            street: details.street.trim() || undefined,
            building: details.building.trim() || undefined,
            floor: details.floor.trim() || undefined,
            notes: details.notes.trim() || undefined,
            phone: details.phone.trim(),
            ...(pin ? { lat: pin.lat, lng: pin.lng, accuracy: pin.accuracy, locationAt: pin.at } : {}),
          },
    consent: { location: false, smsUpdates: input.smsUpdates },
  };

  let res: Response;
  try {
    res = await fetch(`${API_URL}/api/orders`, {
      method: "POST",
      // Signed in, the order lands in the customer's account.
      headers: { "Content-Type": "application/json", Accept: "application/json", ...authHeaders() },
      body: JSON.stringify(body),
    });
  } catch {
    return { ok: false, error: "You seem to be offline. Your cart is safe; try again when you're connected.", fields: {} };
  }
  const json = (await res.json().catch(() => null)) as
    | { order?: Order; error?: string; fields?: Record<string, string> }
    | null;
  if (res.ok && json?.order) return { ok: true, order: json.order };
  return {
    ok: false,
    error: json?.error ?? "We couldn't place your order. Please try again.",
    fields: json?.fields ?? {},
  };
}

export async function fetchOrder(id: string, signal?: AbortSignal): Promise<Order | null> {
  const res = await fetch(`${API_URL}/api/orders/${encodeURIComponent(id)}`, {
    signal,
    headers: { Accept: "application/json", ...authHeaders() },
  });
  if (res.status === 404) return null;
  const json = (await res.json().catch(() => null)) as { order?: Order } | null;
  if (!res.ok || !json?.order) throw new Error("Couldn't load the order.");
  return json.order;
}

/* ---- the signed-in customer's account ---- */

export type AccountOrders = { ok: true; orders: Order[] } | { ok: false; status: number };

/** Orders in the signed-in customer's account, newest first. */
export async function fetchAccountOrders(signal?: AbortSignal): Promise<AccountOrders> {
  try {
    const res = await fetch(`${API_URL}/api/account/orders?filter=all`, {
      signal,
      headers: { Accept: "application/json", ...authHeaders() },
    });
    const json = (await res.json().catch(() => null)) as { orders?: Order[] } | null;
    if (!res.ok || !json?.orders) return { ok: false, status: res.status };
    return { ok: true, orders: json.orders };
  } catch (error) {
    if ((error as Error).name === "AbortError") throw error;
    return { ok: false, status: 0 };
  }
}

/** The server takes at most this many ids per claim. */
const CLAIM_BATCH = 20;

/**
 * Move the guest orders placed on this phone into the account. The server
 * only moves orders placed with the account's own number that nobody owns
 * yet, so sending every remembered id is safe.
 */
export async function claimRememberedOrders(): Promise<number> {
  const ids = (await rememberedOrders()).map((o) => o.id).slice(0, CLAIM_BATCH);
  if (!ids.length) return 0;
  try {
    const res = await fetch(`${API_URL}/api/account/orders/claim`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", ...authHeaders() },
      body: JSON.stringify({ orderIds: ids }),
    });
    const json = (await res.json().catch(() => null)) as { claimed?: string[] } | null;
    return json?.claimed?.length ?? 0;
  } catch {
    return 0;
  }
}

/* ---- remembered on this phone ---- */

export interface RememberedOrder {
  id: string;
  orderNumber: string;
  businessName: string;
  total: number;
  placedAt: string;
  status: OrderStatus;
}

const MAX_REMEMBERED = 20;

export async function rememberedOrders(): Promise<RememberedOrder[]> {
  const list = await readJSON<RememberedOrder[]>(KEYS.orders);
  return Array.isArray(list) ? list : [];
}

export async function rememberOrder(order: Order) {
  const list = await rememberedOrders();
  const entry: RememberedOrder = {
    id: order.id,
    orderNumber: order.orderNumber,
    businessName: order.businessName,
    total: order.total,
    placedAt: order.placedAt,
    status: order.status,
  };
  const next = [entry, ...list.filter((o) => o.id !== order.id)].slice(0, MAX_REMEMBERED);
  await writeJSON(KEYS.orders, next);
}

export async function savedDetails(): Promise<SavedDetails | null> {
  return readJSON<SavedDetails>(KEYS.details);
}

export async function saveDetails(details: SavedDetails) {
  await writeJSON(KEYS.details, details);
}
