import type { Station } from "@/lib/api";
import type { CartLine } from "@/lib/cart";
import type { Order } from "@/lib/orders";

export interface ReorderPlan {
  station: Station | null;
  lines: CartLine[];
  /** Items from the old order that can't be added: off the menu, out of stock, or the choice is gone. */
  unavailable: string[];
}

/**
 * Rebuild an old order's cart from the station's current menu. Only ids and
 * quantities are taken from the old order, so today's prices apply and
 * checkout shows them before anything is placed.
 */
export function planReorder(order: Pick<Order, "businessId" | "items">, stations: Station[]): ReorderPlan {
  const station = stations.find((s) => s.id === order.businessId) ?? null;
  if (!station) return { station: null, lines: [], unavailable: order.items.map((i) => i.name) };

  const lines: CartLine[] = [];
  const unavailable: string[] = [];
  for (const item of order.items) {
    const product = station.products.find((p) => p.id === item.productId);
    const optionOk = !item.optionId || product?.options.some((o) => o.id === item.optionId);
    if (!product || !product.inStock || !optionOk) {
      unavailable.push(item.optionLabel ? `${item.name} (${item.optionLabel})` : item.name);
      continue;
    }
    const optionId = item.optionId ?? null;
    const same = lines.find((l) => l.productId === product.id && l.optionId === optionId);
    if (same) same.quantity += item.quantity;
    else lines.push({ productId: product.id, optionId, quantity: item.quantity });
  }
  return { station, lines, unavailable };
}
