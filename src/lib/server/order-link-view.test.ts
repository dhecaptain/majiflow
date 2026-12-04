import { describe, expect, it } from "vitest";
import { awaitingPaymentToAccept } from "@/lib/order-status";
import { linkOnlyOrder, maskPhone } from "@/lib/server/order-store";
import type { Order } from "@/lib/types";

const order = {
  id: "11111111-1111-4111-8111-111111111111",
  orderNumber: "MF-TEST01",
  businessId: "station-1",
  businessName: "Test Station",
  customerName: "Amina Wanjiru Otieno",
  customerPhone: "+254712345678",
  customerUserId: "user-1",
  idempotencyKey: "attempt-1",
  items: [{ productId: "p1", name: "20L refill", quantity: 2, unitPrice: 50 }],
  subtotal: 100,
  deliveryFee: 50,
  total: 150,
  payment: "cod",
  paymentState: "pending",
  status: "pending",
  address: {
    label: "Home",
    estate: "Langas",
    street: "Kisumu Road",
    building: "Block C",
    floor: "2",
    city: "Eldoret",
    landmark: "Gate next to Naivas",
    notes: "Call when outside",
    phone: "+254712345678",
    lat: 0.48,
    lng: 35.27,
  },
  placedAt: "2026-12-04T10:00:00.000Z",
  location: { lat: 0.5, lng: 35.3 },
  riderTokenHash: "secret",
} as unknown as Order;

describe("maskPhone", () => {
  it("keeps only the last three digits", () => {
    expect(maskPhone("+254712345678")).toBe("•••• ••• 678");
    expect(maskPhone("0712 345 678")).toBe("•••• ••• 678");
  });
});

describe("linkOnlyOrder", () => {
  const view = linkOnlyOrder(order);

  it("hides the phone, exact address and map pin", () => {
    expect(view.customerPhone).toBe("•••• ••• 678");
    expect(view.address).toEqual({ label: "Home", estate: "Langas", city: "Eldoret", phone: "•••• ••• 678" });
    expect(view.customerName).toBe("Amina");
    expect(view.linkView).toBe(true);
    expect(JSON.stringify(view)).not.toContain("Kisumu Road");
    expect(JSON.stringify(view)).not.toContain("712345");
  });

  it("keeps what the holder needs to follow the order", () => {
    expect(view).toMatchObject({ orderNumber: "MF-TEST01", status: "pending", total: 150, businessName: "Test Station" });
    expect(view.items).toHaveLength(1);
  });

  it("drops server-only and staff-only fields", () => {
    expect(view).not.toHaveProperty("customerUserId");
    expect(view).not.toHaveProperty("riderTokenHash");
    expect(view).not.toHaveProperty("idempotencyKey");
    expect(view).not.toHaveProperty("location");
  });

  it("does not change the stored order", () => {
    expect(order.address.street).toBe("Kisumu Road");
    expect(order.customerPhone).toBe("+254712345678");
  });
});

describe("awaitingPaymentToAccept", () => {
  // QA 2026-12-04: the order detail page blocked pay-on-delivery orders.
  it("never blocks pay-on-delivery orders", () => {
    expect(awaitingPaymentToAccept({ payment: "cod", paymentState: "pending" })).toBe(false);
  });

  it("blocks prepaid orders until payment confirms", () => {
    expect(awaitingPaymentToAccept({ payment: "mpesa", paymentState: "pending" })).toBe(true);
    expect(awaitingPaymentToAccept({ payment: "mpesa", paymentState: "success" })).toBe(false);
  });
});
