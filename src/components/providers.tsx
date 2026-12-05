"use client";

import type { ReactNode } from "react";
import { CartProvider } from "@/components/order/cart-provider";
import { CartUiProvider } from "@/components/order/cart-ui-provider";
import { LazyCartDrawer } from "@/components/order/lazy-cart-drawer";
import { FloatingCartBar, SwitchStationDialog } from "@/components/order/cart-entry";
import { CustomerProvider } from "@/components/order/customer-provider";
import { SendWaterProvider } from "@/components/order/send-water-provider";
import { OrderSessionProvider } from "@/components/order/order-session-provider";
import { BrowseContextProvider } from "@/components/order/browse-context";
import { OrderEntryProvider } from "@/components/order/order-entry-provider";
import { FlyToCartProvider } from "@/components/order/fly-to-cart";
import { GeoShareEngine } from "@/components/order/geo-share-engine";
import { ToastProvider } from "@/components/ui/toast";
import { OfflineBanner } from "@/components/ui/offline-banner";
import { RefillPrompt } from "@/components/shared/refill-prompt";
import { StationsProvider } from "@/components/order/stations-provider";
import type { Business } from "@/lib/types";

export function Providers({ children, stations }: { children: ReactNode; stations: readonly Business[] }) {
  return (
    <StationsProvider stations={stations}>
      <ToastProvider>
        <CartProvider>
          <CartUiProvider>
            <FlyToCartProvider>
              <CustomerProvider>
                <SendWaterProvider>
                  <OrderSessionProvider>
                    <BrowseContextProvider>
                      <OrderEntryProvider>
                        <GeoShareEngine />
                        <OfflineBanner />
                        {children}
                        <FloatingCartBar />
                        <LazyCartDrawer />
                        <SwitchStationDialog />
                        <RefillPrompt />
                      </OrderEntryProvider>
                    </BrowseContextProvider>
                  </OrderSessionProvider>
                </SendWaterProvider>
              </CustomerProvider>
            </FlyToCartProvider>
          </CartUiProvider>
        </CartProvider>
      </ToastProvider>
    </StationsProvider>
  );
}
