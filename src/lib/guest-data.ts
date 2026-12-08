import { normalizeKenyanPhone } from "@/lib/phone";

/**
 * What a guest leaves on this device while ordering without an account:
 *
 * - the checkout draft, so a refresh (or a dropped connection) never wipes
 *   the details they typed, and
 * - the orders they placed, so signing in or creating an account later can
 *   move them into that account.
 *
 * Both live in localStorage and expire on their own, so a shared phone does
 * not keep a stranger's details for long.
 */

const DRAFT_KEY = "mf:checkoutDraft";

/** Fired on window once guest orders or details land in the account, so open account screens reload. */
export const ACCOUNT_CHANGED_EVENT = "mf:account-changed";
const ORDERS_KEY = "mf:guestOrders";

/** A draft the customer is still typing is kept for a day. */
export const DRAFT_TTL_MS = 24 * 60 * 60 * 1000;
/** Details the customer asked us to remember ("save my details") are kept for 30 days. */
export const REMEMBERED_DRAFT_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/** Guest orders older than this are no longer offered to an account. */
export const GUEST_ORDER_TTL_MS = 90 * 24 * 60 * 60 * 1000;
const GUEST_ORDER_CAP = 20;

export interface CheckoutDraft {
  name: string;
  phone: string;
  email: string;
  city: string;
  estate: string;
  street: string;
  building: string;
  floor: string;
  notes: string;
  /** A location captured on the checkout form itself ("use my location"). */
  location: DraftLocation | null;
  /**
   * The map pin the address fields were based on. When the customer picks a
   * different pin later, the old address fields no longer apply.
   */
  basedOn: string;
  /** True once the customer ticked "save my details" and an order went through. */
  remembered: boolean;
  savedAt: number;
}

export interface DraftLocation {
  lat: number;
  lng: number;
  accuracy?: number;
  at: string;
}

/** A stable key for the pin a draft's address was typed against. */
export function pinKey(p: { lat: number; lng: number } | null | undefined): string {
  return p ? `${p.lat.toFixed(5)},${p.lng.toFixed(5)}` : "";
}

function readLocation(v: unknown): DraftLocation | null {
  const o = v as Partial<DraftLocation> | null;
  if (!o || typeof o.lat !== "number" || typeof o.lng !== "number") return null;
  if (!Number.isFinite(o.lat) || !Number.isFinite(o.lng)) return null;
  return {
    lat: o.lat,
    lng: o.lng,
    accuracy: typeof o.accuracy === "number" && Number.isFinite(o.accuracy) ? o.accuracy : undefined,
    at: typeof o.at === "string" ? o.at : "",
  };
}

export interface GuestOrderRef {
  id: string;
  orderNumber: string;
  /** The phone the order was placed with, so only the matching account claims it. */
  phone: string;
  placedAt: string;
}

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function storage(): StorageLike | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function readJson(key: string, store: StorageLike | null): unknown {
  if (!store) return null;
  try {
    return JSON.parse(store.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown, store: StorageLike | null) {
  try {
    store?.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: the draft is a convenience, never required */
  }
}

const str = (v: unknown, max = 500) => (typeof v === "string" ? v.slice(0, max) : "");

/** The stored draft, or null when there is none or it has expired. */
export function readCheckoutDraft(now = Date.now(), store = storage()): CheckoutDraft | null {
  const raw = readJson(DRAFT_KEY, store) as Partial<CheckoutDraft> | null;
  if (!raw || typeof raw !== "object" || typeof raw.savedAt !== "number") return null;
  const remembered = raw.remembered === true;
  if (now - raw.savedAt > (remembered ? REMEMBERED_DRAFT_TTL_MS : DRAFT_TTL_MS)) {
    clearCheckoutDraft(store);
    return null;
  }
  return {
    name: str(raw.name, 80),
    phone: str(raw.phone, 20),
    email: str(raw.email, 320),
    city: str(raw.city, 80),
    estate: str(raw.estate, 120),
    street: str(raw.street, 160),
    building: str(raw.building, 120),
    floor: str(raw.floor, 40),
    notes: str(raw.notes, 500),
    location: readLocation(raw.location),
    basedOn: str(raw.basedOn, 40),
    remembered,
    savedAt: raw.savedAt,
  };
}

export function saveCheckoutDraft(
  draft: Omit<CheckoutDraft, "savedAt" | "remembered"> & { remembered?: boolean },
  now = Date.now(),
  store = storage()
) {
  // Keep "remembered" once set, until the draft is cleared.
  const remembered = draft.remembered ?? readCheckoutDraft(now, store)?.remembered ?? false;
  writeJson(DRAFT_KEY, { ...draft, remembered, savedAt: now }, store);
}

export function clearCheckoutDraft(store = storage()) {
  try {
    store?.removeItem(DRAFT_KEY);
  } catch {
    /* noop */
  }
}

/** True when the draft holds anything worth restoring. */
export function draftHasDetails(draft: CheckoutDraft | null): draft is CheckoutDraft {
  return Boolean(
    draft &&
      [draft.name, draft.phone, draft.email, draft.estate, draft.street, draft.building, draft.floor, draft.notes].some(
        (v) => v.trim()
      )
  );
}

function isGuestOrderRef(v: unknown): v is GuestOrderRef {
  const o = v as GuestOrderRef | null;
  return (
    !!o &&
    typeof o.id === "string" &&
    typeof o.orderNumber === "string" &&
    typeof o.phone === "string" &&
    typeof o.placedAt === "string"
  );
}

/** Guest orders placed on this device, newest first, without expired ones. */
export function readGuestOrders(now = Date.now(), store = storage()): GuestOrderRef[] {
  const raw = readJson(ORDERS_KEY, store);
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(isGuestOrderRef)
    .filter((o) => {
      const placed = Date.parse(o.placedAt);
      return Number.isFinite(placed) && now - placed <= GUEST_ORDER_TTL_MS;
    })
    .slice(0, GUEST_ORDER_CAP);
}

export function rememberGuestOrders(orders: GuestOrderRef[], now = Date.now(), store = storage()) {
  if (orders.length === 0) return;
  const fresh = orders.map((o) => o.id);
  const kept = readGuestOrders(now, store).filter((o) => !fresh.includes(o.id));
  writeJson(ORDERS_KEY, [...orders, ...kept].slice(0, GUEST_ORDER_CAP), store);
}

export function forgetGuestOrders(ids: readonly string[], now = Date.now(), store = storage()) {
  if (ids.length === 0) return;
  writeJson(
    ORDERS_KEY,
    readGuestOrders(now, store).filter((o) => !ids.includes(o.id)),
    store
  );
}

/** The guest orders an account with this phone may claim (the server checks again). */
export function claimableGuestOrders(accountPhone: string | null | undefined, now = Date.now(), store = storage()) {
  const phone = normalizeKenyanPhone(accountPhone);
  if (!phone) return [];
  return readGuestOrders(now, store).filter((o) => normalizeKenyanPhone(o.phone) === phone);
}

/** Drop everything a guest left on this device (sign-out, account deletion). */
export function clearGuestData(store = storage()) {
  clearCheckoutDraft(store);
  try {
    store?.removeItem(ORDERS_KEY);
  } catch {
    /* noop */
  }
}
