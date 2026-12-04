"use client";

import { useEffect, useState } from "react";

/**
 * Overlays (sheets, modals, the cart drawer) are code-split with next/dynamic
 * so their code is neither downloaded nor hydrated on page load, which was the
 * main source of blocking time on phones.
 *
 * `useMountOnFirstOpen` mounts an overlay the first time it opens and keeps it
 * mounted afterwards, so its exit animation still plays when it closes.
 */
export function useMountOnFirstOpen(open: boolean): boolean {
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);
  return mounted;
}

/**
 * Fetch overlay code once the page is idle, so the first open is instant
 * without putting that code on the critical path.
 */
export function usePrefetchWhenIdle(loaders: readonly (() => Promise<unknown>)[]) {
  useEffect(() => {
    const run = () => {
      for (const load of loaders) void load().catch(() => undefined);
    };
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(run, { timeout: 5000 });
      return () => window.cancelIdleCallback(id);
    }
    const timer = window.setTimeout(run, 3000);
    return () => window.clearTimeout(timer);
    // The loaders are module-level constants; run once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
