"use client";

import dynamic from "next/dynamic";
import { useCartUi } from "@/components/order/cart-ui-provider";
import { useMountOnFirstOpen, usePrefetchWhenIdle } from "@/lib/lazy-overlay";

// Code-split: the drawer is loaded when first opened (and prefetched when idle).
const loadCartDrawer = () => import("@/components/order/cart-drawer");
const CartDrawer = dynamic(() => loadCartDrawer().then((m) => m.CartDrawer), { ssr: false });

export function LazyCartDrawer() {
  const { open } = useCartUi();
  const mounted = useMountOnFirstOpen(open);
  usePrefetchWhenIdle([loadCartDrawer]);
  return mounted ? <CartDrawer /> : null;
}
