import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { homeSection, homeTitle } from "@/components/home/section-styles";

const STEPS = [
  {
    title: "Set your location",
    body: "See the stations that deliver to your door, with their real prices.",
  },
  {
    title: "Pick your water",
    body: "Refill your own can, buy a sealed bottle, or rent a dispenser.",
  },
  {
    title: "Pay when it arrives",
    body: "Follow your order, then pay the rider in cash or M-Pesa at the door.",
  },
];

/** Three plain steps: what ordering on MajiFlow involves. */
export function HowItWorks() {
  return (
    <section aria-labelledby="how-title" className={homeSection}>
      <h2 id="how-title" className={homeTitle}>
        How it works
      </h2>
      <ol className="mt-3 grid gap-3 sm:grid-cols-3 lg:mt-5 lg:gap-5">
        {STEPS.map((step, index) => (
          <li key={step.title} className="flex gap-3.5 rounded-xl bg-surface-2 p-4 sm:flex-col sm:gap-3 lg:rounded-2xl lg:p-7">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[var(--brand)] text-sm font-extrabold text-white lg:size-10 lg:text-base">
              {index + 1}
            </span>
            <span className="flex flex-col gap-1">
              <span className="text-base font-bold text-foreground lg:text-lg">{step.title}</span>
              <span className="text-sm leading-relaxed text-muted-foreground lg:text-[15px]">{step.body}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Invitation for station owners, kept at the end of the home page. */
export function VendorBanner() {
  return (
    <section className={cn(homeSection, "pb-10 lg:pb-20")}>
      <div className="flex flex-col items-start gap-5 rounded-xl bg-foreground p-6 text-white sm:flex-row sm:items-center sm:justify-between lg:rounded-2xl lg:px-12 lg:py-11">
        <div className="flex flex-col gap-1.5">
          <h2 className="font-display text-2xl font-bold lg:text-[34px] lg:leading-tight">Run a refill station?</h2>
          <p className="text-[15px] text-[#cbe7ff] lg:text-lg">
            List it on MajiFlow and take orders from customers nearby.
          </p>
        </div>
        <Link
          href="/for-business"
          className="inline-flex h-12 shrink-0 items-center gap-2 rounded-lg bg-white px-6 text-[15px] font-bold text-foreground transition-colors hover:bg-surface-2 focus-visible:outline-white lg:h-13 lg:px-7"
        >
          List your station
          <ArrowRight className="size-4" aria-hidden />
        </Link>
      </div>
    </section>
  );
}
