import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type SessionUser = { id: string; name: string; email: string | null; phone: string | null; role: "customer" };
const session = vi.hoisted(() => ({ user: null as null | SessionUser }));

vi.mock("@/lib/server/auth", () => {
  class AuthenticationError extends Error {}
  return {
    AuthenticationError,
    requireCustomer: async () => {
      if (!session.user) throw new AuthenticationError("Customer access is required.");
      return session.user;
    },
    getOptionalCustomer: async () => session.user,
    getCurrentUser: async () => session.user,
  };
});

const { POST: createOrderRoute } = await import("@/app/api/orders/route");
const { GET: listRoute } = await import("@/app/api/account/orders/route");
const { POST: claimRoute } = await import("@/app/api/account/orders/claim/route");

const jane: SessionUser = { id: "user-jane", name: "Jane", email: "jane@example.com", phone: "0712345678", role: "customer" };
const otto: SessionUser = { id: "user-otto", name: "Otto", email: "otto@example.com", phone: "0722000111", role: "customer" };

let dataDir: string;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-09-21T07:00:00Z")); // Mon 10:00 Nairobi
  dataDir = await mkdtemp(path.join(tmpdir(), "mf-claim-"));
  process.env.MF_DATA_DIR = dataDir;
  session.user = null;
});

afterEach(async () => {
  vi.useRealTimers();
  delete process.env.MF_DATA_DIR;
  await rm(dataDir, { recursive: true, force: true });
});

async function placeOrder(as: SessionUser | null, id: string, phone = "+254 712 345 678") {
  session.user = as;
  const response = await createOrderRoute(
    new Request("http://localhost/api/orders", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        id,
        businessId: "bio-water-kasarani",
        businessName: "BioWater Refill Station",
        customerName: "Jane Wanjiku",
        customerPhone: phone,
        items: [{ productId: "bw-refill-20", name: "Refill - 20L can", quantity: 2, unitPrice: 350 }],
        subtotal: 700,
        deliveryFee: 120,
        total: 820,
        payment: "cod",
        paymentState: "pending",
        status: "pending",
        address: { label: "Home", estate: "Kasarani", phone },
        placedAt: new Date().toISOString(),
      }),
    })
  );
  expect(response.status).toBe(201);
  session.user = null;
  return (await response.json()).order as { id: string };
}

const claim = (orderIds: unknown) =>
  claimRoute(
    new Request("http://localhost/api/account/orders/claim", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ orderIds }),
    })
  );

const myOrderIds = async () =>
  ((await (await listRoute(new Request("http://localhost/api/account/orders?filter=all"))).json()).orders as {
    id: string;
  }[]).map((o) => o.id);

describe("claiming guest orders", () => {
  it("moves a guest order placed with the account's phone into the account", async () => {
    const order = await placeOrder(null, "o-guest-1");
    session.user = jane;
    const response = await claim([order.id]);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ claimed: [order.id], alreadyYours: [], refused: [] });
    expect(await myOrderIds()).toEqual([order.id]);

    // A second claim is a no-op the device can forget about.
    expect(await (await claim([order.id])).json()).toEqual({ claimed: [], alreadyYours: [order.id], refused: [] });
  });

  it("refuses orders placed with another phone, owned by someone else, or unknown", async () => {
    const otherPhone = await placeOrder(null, "o-guest-other", "0799999999");
    const ottos = await placeOrder(otto, "o-otto", "0712345678");
    session.user = jane;
    const body = await (await claim([otherPhone.id, ottos.id, "order-does-not-exist"])).json();
    expect(body.claimed).toEqual([]);
    expect(body.refused).toEqual([otherPhone.id, ottos.id, "order-does-not-exist"]);
    expect(await myOrderIds()).toEqual([]);
  });

  it("leaves guest orders older than the claim window alone", async () => {
    const order = await placeOrder(null, "o-guest-old");
    vi.setSystemTime(new Date("2027-01-01T07:00:00Z"));
    session.user = jane;
    expect((await (await claim([order.id])).json()).refused).toEqual([order.id]);
  });

  it("needs a customer session and a sane body", async () => {
    expect((await claim(["x"])).status).toBe(401);
    session.user = jane;
    expect((await claim([])).status).toBe(422);
    expect((await claim("o-1")).status).toBe(422);
    expect((await claim(Array.from({ length: 21 }, (_, i) => `o-${i}`))).status).toBe(422);
  });
});
