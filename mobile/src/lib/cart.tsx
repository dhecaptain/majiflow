import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import type { Product, Station } from "@/lib/api";
import { cartTotals, type Fulfilment } from "@/lib/pricing";
import { useStations } from "@/lib/stations";
import { KEYS, readJSON, removeKey, writeJSON } from "@/lib/storage";

/**
 * The cart holds one station's items, as the server only takes an order from
 * a single station. Only ids and quantities are stored: names, prices and
 * deposits always come from the live catalog, so a price change shows up
 * before checkout rather than as a refused order.
 */
export interface CartLine {
  productId: string;
  optionId: string | null;
  quantity: number;
}

interface StoredCart {
  stationId: string;
  lines: CartLine[];
}

export interface ResolvedLine extends CartLine {
  key: string;
  product: Product;
  optionLabel: string | null;
  unitPrice: number;
  deposit: number | null;
}

const MAX_QTY = 50;

export const lineKey = (productId: string, optionId: string | null) => `${productId}::${optionId ?? ""}`;

interface CartValue {
  ready: boolean;
  stationId: string | null;
  station: Station | null;
  lines: ResolvedLine[];
  /** Lines whose product or option left the menu since they were added. */
  staleCount: number;
  count: number;
  totalsFor: (fulfilment: Fulfilment) => ReturnType<typeof cartTotals>;
  quantityOf: (productId: string, optionId: string | null) => number;
  /** False when the cart holds another station's items: ask before replacing. */
  canAdd: (stationId: string) => boolean;
  add: (stationId: string, productId: string, optionId: string | null) => void;
  setQuantity: (productId: string, optionId: string | null, quantity: number) => void;
  /** Put exactly these lines in the cart, replacing whatever was there. */
  replace: (stationId: string, lines: CartLine[]) => void;
  clear: () => void;
}

const CartContext = createContext<CartValue | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const { stations } = useStations();
  const [cart, setCart] = useState<StoredCart | null>(null);
  const [ready, setReady] = useState(false);
  const loaded = useRef(false);

  useEffect(() => {
    readJSON<StoredCart>(KEYS.cart).then((stored) => {
      if (stored && typeof stored.stationId === "string" && Array.isArray(stored.lines)) setCart(stored);
      loaded.current = true;
      setReady(true);
    });
  }, []);

  useEffect(() => {
    if (!loaded.current) return;
    if (cart && cart.lines.length > 0) void writeJSON(KEYS.cart, cart);
    else void removeKey(KEYS.cart);
  }, [cart]);

  const station = useMemo(
    () => (cart ? (stations.find((s) => s.id === cart.stationId) ?? null) : null),
    [cart, stations]
  );

  const { lines, staleCount } = useMemo(() => {
    if (!cart || !station) return { lines: [] as ResolvedLine[], staleCount: 0 };
    const resolved: ResolvedLine[] = [];
    let stale = 0;
    for (const line of cart.lines) {
      const product = station.products.find((p) => p.id === line.productId);
      const option = line.optionId ? product?.options.find((o) => o.id === line.optionId) : undefined;
      if (!product || (line.optionId && !option)) {
        stale += 1;
        continue;
      }
      resolved.push({
        ...line,
        key: lineKey(line.productId, line.optionId),
        product,
        optionLabel: option?.label ?? null,
        unitPrice: product.price + (option?.priceDelta ?? 0),
        deposit: option?.deposit ?? null,
      });
    }
    return { lines: resolved, staleCount: stale };
  }, [cart, station]);

  const count = lines.reduce((sum, l) => sum + l.quantity, 0);

  const totalsFor = useCallback(
    (fulfilment: Fulfilment) =>
      cartTotals(lines, station ?? { deliveryFee: 0, freeDeliveryAbove: 0 }, fulfilment),
    [lines, station]
  );

  const quantityOf = useCallback(
    (productId: string, optionId: string | null) =>
      cart?.lines.find((l) => l.productId === productId && l.optionId === optionId)?.quantity ?? 0,
    [cart]
  );

  const canAdd = useCallback(
    (stationId: string) => !cart || cart.lines.length === 0 || cart.stationId === stationId,
    [cart]
  );

  const add = useCallback((stationId: string, productId: string, optionId: string | null) => {
    setCart((current) => {
      // A different station's cart is replaced; callers confirm that first.
      const base = current && current.stationId === stationId ? current : { stationId, lines: [] };
      const existing = base.lines.find((l) => l.productId === productId && l.optionId === optionId);
      const lines = existing
        ? base.lines.map((l) => (l === existing ? { ...l, quantity: Math.min(MAX_QTY, l.quantity + 1) } : l))
        : [...base.lines, { productId, optionId, quantity: 1 }];
      return { stationId, lines };
    });
  }, []);

  const setQuantity = useCallback((productId: string, optionId: string | null, quantity: number) => {
    setCart((current) => {
      if (!current) return current;
      const q = Math.max(0, Math.min(MAX_QTY, Math.round(quantity)));
      const lines = current.lines
        .map((l) => (l.productId === productId && l.optionId === optionId ? { ...l, quantity: q } : l))
        .filter((l) => l.quantity > 0);
      return lines.length ? { ...current, lines } : null;
    });
  }, []);

  const replace = useCallback((stationId: string, next: CartLine[]) => {
    const lines = next
      .map((l) => ({ ...l, quantity: Math.max(0, Math.min(MAX_QTY, Math.round(l.quantity))) }))
      .filter((l) => l.quantity > 0);
    setCart(lines.length ? { stationId, lines } : null);
  }, []);

  const clear = useCallback(() => setCart(null), []);

  const value: CartValue = {
    ready,
    stationId: cart?.stationId ?? null,
    station,
    lines,
    staleCount,
    count,
    totalsFor,
    quantityOf,
    canAdd,
    add,
    setQuantity,
    replace,
    clear,
  };

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const value = useContext(CartContext);
  if (!value) throw new Error("useCart must be used inside CartProvider");
  return value;
}
