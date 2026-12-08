import { describe, expect, it } from "vitest";
import {
  claimableGuestOrders,
  clearGuestData,
  DRAFT_TTL_MS,
  draftHasDetails,
  forgetGuestOrders,
  GUEST_ORDER_TTL_MS,
  pinKey,
  readCheckoutDraft,
  readGuestOrders,
  rememberGuestOrders,
  REMEMBERED_DRAFT_TTL_MS,
  saveCheckoutDraft,
} from "@/lib/guest-data";

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}

const fields = {
  name: "Jane Wanjiku",
  phone: "0712345678",
  email: "",
  city: "Nairobi",
  estate: "Kasarani",
  street: "Thika Rd",
  building: "Block C",
  floor: "3",
  notes: "Blue gate",
  location: { lat: -1.2219, lng: 36.8932, accuracy: 12, at: "2026-12-08T10:00:00Z" },
  basedOn: pinKey({ lat: -1.2219, lng: 36.8932 }),
};

describe("checkout draft", () => {
  it("survives a reload and expires after a day", () => {
    const store = memoryStorage();
    const t0 = 1_000_000;
    saveCheckoutDraft(fields, t0, store);
    const back = readCheckoutDraft(t0 + 1000, store);
    expect(back).toMatchObject({ ...fields, remembered: false });
    expect(draftHasDetails(back)).toBe(true);
    expect(readCheckoutDraft(t0 + DRAFT_TTL_MS + 1, store)).toBeNull();
    // An expired draft is removed, not just hidden.
    expect(readCheckoutDraft(t0, store)).toBeNull();
  });

  it("keeps details the customer asked to remember for 30 days", () => {
    const store = memoryStorage();
    saveCheckoutDraft({ ...fields, remembered: true }, 0, store);
    expect(readCheckoutDraft(DRAFT_TTL_MS * 2, store)?.remembered).toBe(true);
    // Later edits keep the remembered flag.
    saveCheckoutDraft({ ...fields, notes: "Green gate" }, 10, store);
    expect(readCheckoutDraft(DRAFT_TTL_MS * 2, store)).toMatchObject({ notes: "Green gate", remembered: true });
    expect(readCheckoutDraft(REMEMBERED_DRAFT_TTL_MS + 11, store)).toBeNull();
  });

  it("ignores garbage in storage", () => {
    const store = memoryStorage();
    store.setItem("mf:checkoutDraft", "{not json");
    expect(readCheckoutDraft(0, store)).toBeNull();
    store.setItem("mf:checkoutDraft", JSON.stringify({ name: 5, savedAt: 0, location: { lat: "x" } }));
    expect(readCheckoutDraft(0, store)).toMatchObject({ name: "", location: null });
    expect(draftHasDetails(readCheckoutDraft(0, store))).toBe(false);
  });
});

describe("guest orders on this device", () => {
  const order = (id: string, phone = "0712345678", placedAt = "2026-12-01T10:00:00Z") => ({
    id,
    orderNumber: `MF-${id}`,
    phone,
    placedAt,
  });
  const now = Date.parse("2026-12-08T10:00:00Z");

  it("lists newest first, without duplicates or expired orders", () => {
    const store = memoryStorage();
    rememberGuestOrders([order("a")], now, store);
    rememberGuestOrders([order("b"), order("a")], now, store);
    rememberGuestOrders([order("old", "0712345678", new Date(now - GUEST_ORDER_TTL_MS - 1).toISOString())], now, store);
    expect(readGuestOrders(now, store).map((o) => o.id)).toEqual(["b", "a"]);
    forgetGuestOrders(["b"], now, store);
    expect(readGuestOrders(now, store).map((o) => o.id)).toEqual(["a"]);
  });

  it("offers an account only the orders placed with its phone, in any format", () => {
    const store = memoryStorage();
    rememberGuestOrders([order("mine", "+254 712 345 678"), order("theirs", "0799999999")], now, store);
    expect(claimableGuestOrders("0712345678", now, store).map((o) => o.id)).toEqual(["mine"]);
    expect(claimableGuestOrders(null, now, store)).toEqual([]);
  });

  it("forgets everything on sign-out", () => {
    const store = memoryStorage();
    rememberGuestOrders([order("a")], now, store);
    saveCheckoutDraft(fields, now, store);
    clearGuestData(store);
    expect(readGuestOrders(now, store)).toEqual([]);
    expect(readCheckoutDraft(now, store)).toBeNull();
  });
});
