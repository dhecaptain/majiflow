"use client";

import Link from "next/link";
import { AlertCircle, ShoppingBag } from "lucide-react";
import type { Business } from "@/lib/types";
import { formatKES } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useCartSummary } from "@/components/order/cart-entry";
import { useBusinessAvailability } from "@/components/shared/business-availability";
import { useOrderSession } from "@/components/order/order-session-provider";
import { useBottomBarLift } from "@/lib/use-bottom-bar";

/** Explains why a station can't take orders right now; renders nothing while it is open. */
export function StationAvailabilityNotice({ business, className }: { business: Business; className?: string }) {
  const availability = useBusinessAvailability(business.openingHours);
  if (availability.state === "open") return null;
  const closed = availability.state === "closed";
  return (
    <div
      role="status"
      className={cn(
        "flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-[13px] leading-snug",
        closed ? "border-danger/25 bg-danger-soft text-danger" : "border-warning/25 bg-warning-soft text-warning",
        className
      )}
    >
      <AlertCircle className="mt-px size-4 shrink-0" aria-hidden />
      <p>
        <strong className="font-semibold">{closed ? "Closed right now." : "Hours not confirmed."}</strong>{" "}
        {closed
          ? `${availability.hoursLabel}. You can look around; ordering opens then.`
          : "Ordering is paused until the station publishes its opening hours."}
      </p>
    </div>
  );
}

/**
 * Sticky bar with what is in the cart; one tap to the cart. It shows the whole
 * cart (an order comes from one station) with the same count and total as the
 * header, even on another station's page, where a phone has no header cart.
 */
export function StationCartBar() {
  const { hydrated, count, total } = useCartSummary();
  const visible = hydrated && count > 0;
  useBottomBarLift(visible);
  if (!visible) return null;

  return (
    // Phones and tablets: from lg the header's cart button carries the same count and total.
    <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-white/95 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur-md lg:hidden">
      <Link
        href="/cart"
        aria-label={`View cart: ${count} ${count === 1 ? "item" : "items"}, ${formatKES(total)}`}
        className="mx-auto flex h-14 max-w-xl items-center gap-3 rounded-lg bg-[var(--brand)] px-4 text-white shadow-accent transition-colors hover:bg-[var(--cta-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)]"
      >
        <span className="flex h-7 min-w-7 items-center justify-center rounded-md bg-white/20 px-1.5 text-sm font-extrabold">
          {count}
        </span>
        <span className="flex flex-1 items-center gap-2 text-base font-bold">
          <ShoppingBag className="size-5" aria-hidden />
          View cart
        </span>
        <span className="text-base font-extrabold">{formatKES(total)}</span>
      </Link>
    </div>
  );
}

const PILL = {
  open: { label: "Open now", className: "bg-success-soft text-success" },
  closed: { label: "Closed now", className: "bg-danger-soft text-danger" },
  unknown: { label: "Hours not confirmed", className: "bg-warning-soft text-warning" },
} as const;

/** "Open now" pill with today's hours, live. */
export function StationOpenPill({ business }: { business: Business }) {
  const availability = useBusinessAvailability(business.openingHours);
  const pill = PILL[availability.state];
  return (
    <span className={cn("inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-xs font-bold", pill.className)}>
      <span className="size-1.5 rounded-full bg-current" aria-hidden />
      {pill.label}
      {availability.state !== "unknown" && <span className="font-semibold opacity-80">· {availability.hoursLabel}</span>}
    </span>
  );
}

/** Delivery or pickup, remembered for the whole order. */
export function FulfilmentToggle({ deliveryFee }: { deliveryFee?: number } = {}) {
  const { fulfilment, setFulfilment } = useOrderSession();
  // Short notes so both halves fit a phone: the price of each choice when known.
  const options = [
    {
      id: "delivery" as const,
      label: "Delivery",
      note: deliveryFee === undefined ? "to your door" : deliveryFee === 0 ? "free" : formatKES(deliveryFee),
    },
    { id: "pickup" as const, label: "Pick up", note: deliveryFee === undefined ? "no fee" : "free" },
  ];
  return (
    <div
      role="radiogroup"
      aria-label="How you get your order"
      className="grid grid-cols-2 gap-1 rounded-lg border border-border bg-surface-2 p-1"
      onKeyDown={(event) => {
        // A radio group moves with the arrow keys; Tab enters and leaves it.
        if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
        event.preventDefault();
        const next = fulfilment === "delivery" ? "pickup" : "delivery";
        setFulfilment(next);
        event.currentTarget.querySelector<HTMLButtonElement>(`[data-option="${next}"]`)?.focus();
      }}
    >
      {options.map((option) => {
        const on = fulfilment === option.id;
        return (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            data-option={option.id}
            onClick={() => setFulfilment(option.id)}
            className={cn(
              "flex h-11 min-w-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--brand)]",
              on ? "bg-white text-foreground shadow-soft" : "text-muted-foreground hover:text-foreground"
            )}
          >
            {option.label}
            <span className="font-medium text-muted-foreground">· {option.note}</span>
          </button>
        );
      })}
    </div>
  );
}
