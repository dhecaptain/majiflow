"use client";

import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Banknote, X, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePathname, useRouter } from "next/navigation";
import { useCart } from "@/components/order/cart-provider";
import { showsTabBar } from "@/components/layout/bottom-tab-bar";

const STORAGE_KEY = "mf:refillPromptDismissed";

/**
 * Only on the customer pages people browse (home, stations, info pages), not
 * while they are ordering, tracking, signing in or running a station.
 */
export function showsRefillPrompt(pathname: string): boolean {
  return showsTabBar(pathname) && !pathname.startsWith("/account");
}

export function RefillPrompt() {
  const [show, setShow] = useState(false);
  const router = useRouter();
  const pathname = usePathname() ?? "/";
  const { items, hydrated } = useCart();
  const eligible = showsRefillPrompt(pathname) && hydrated && items.length === 0;

  useEffect(() => {
    if (typeof window === "undefined") return;
    let dismissed: string | null = null;
    try { dismissed = window.localStorage.getItem(STORAGE_KEY); } catch {}
    if (dismissed) return;
    const timer = window.setTimeout(() => setShow(true), 15000);
    return () => window.clearTimeout(timer);
  }, []);

  const dismiss = (permanent = false) => {
    setShow(false);
    if (permanent) {
      try { window.localStorage.setItem(STORAGE_KEY, "1"); } catch {}
    }
  };

  return (
    <AnimatePresence>
      {show && eligible && (
        <motion.div
          key="refill-prompt"
          initial={{ opacity: 0, y: 20, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 10, scale: 0.96 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className="pointer-events-auto fixed inset-x-4 z-[80] sm:left-auto sm:right-4 sm:w-full sm:max-w-sm"
          style={{ bottom: "var(--notify-bottom)" }}
          role="dialog"
          aria-labelledby="refill-prompt-title"
        >
          <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[var(--brand-bright)] via-[var(--brand)] to-[var(--brand-deep)] p-4 shadow-accent sm:p-5">
            <button
              type="button"
              onClick={() => dismiss(true)}
              className="absolute right-2 top-2 flex size-11 items-center justify-center rounded-full text-white/85 transition-colors hover:bg-white/15 hover:text-white focus-visible:outline-white"
              aria-label="Dismiss"
            >
              <X className="size-4" aria-hidden />
            </button>

            <div className="flex items-start gap-3 pr-8">
              <span className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl bg-white/15 text-white sm:size-11">
                <Truck className="size-5" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <h2 id="refill-prompt-title" className="font-display text-lg text-white">
                  Need a refill?
                </h2>
                <p className="mt-1 text-sm text-white/85">
                  Order from local refill stations and choose delivery or pickup.
                </p>
                <span className="mt-2.5 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-xs font-semibold text-white">
                  <Banknote className="size-3.5" aria-hidden /> Pay on delivery
                </span>
              </div>
            </div>

            <div className="mt-4 flex gap-2">
              <Button
                size="md"
                className="group flex-1 bg-white text-[var(--brand)] shadow-none hover:bg-white/90 focus-visible:outline-white"
                onClick={() => {
                  router.push("/browse");
                  dismiss(true);
                }}
              >
                Order water
              </Button>
              <Button
                size="md"
                variant="ghost"
                className="flex-1 text-white/85 hover:bg-white/10 hover:text-white focus-visible:outline-white"
                onClick={() => dismiss(false)}
              >
                Not now
              </Button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
