import { describe, expect, it, vi } from "vitest";
import { businesses } from "@/lib/data/businesses";

const catalog = vi.hoisted(() => ({ listStations: vi.fn() }));
vi.mock("@/lib/server/catalog", () => catalog);
vi.mock("@/lib/monitoring", () => ({ reportFailure: vi.fn() }));

import { GET } from "./route";

describe("GET /api/stations", () => {
  it("returns public station fields with absolute image URLs", async () => {
    const station = businesses[0];
    const hidden = { ...station.products[0], id: "hidden-one", hidden: true };
    catalog.listStations.mockResolvedValueOnce([{ ...station, products: [...station.products, hidden] }]);

    const response = await GET(new Request("https://maji.example/api/stations"));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.stations).toHaveLength(1);

    const out = body.stations[0];
    expect(out).toMatchObject({ id: station.id, slug: station.slug, name: station.name, lat: station.lat, lng: station.lng });
    expect(["open", "closed", "unknown"]).toContain(out.availability.state);
    expect(out.products.map((p: { id: string }) => p.id)).not.toContain("hidden-one");
    expect(out.products).toHaveLength(station.products.length);
    for (const product of out.products) {
      expect(product).not.toHaveProperty("stock");
      expect(product).not.toHaveProperty("stockLow");
      if (product.imageUrl) expect(product.imageUrl.startsWith("https://maji.example/")).toBe(true);
    }
    expect(out).not.toHaveProperty("subscription");
    expect(out).not.toHaveProperty("paid");
  });

  it("answers 503 when the catalog cannot load", async () => {
    catalog.listStations.mockRejectedValueOnce(new Error("db down"));
    const response = await GET(new Request("https://maji.example/api/stations"));
    expect(response.status).toBe(503);
  });
});
