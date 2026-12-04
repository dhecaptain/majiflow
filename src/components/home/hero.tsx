"use client";

import Image from "next/image";
import { ArrowRight, Banknote, MapPin, ShieldCheck, Store } from "lucide-react";
import waterCans from "@/assets/images/hero/water-cans-bg.webp";
import { useOrderEntry } from "@/components/order/order-entry-provider";
import { useOrderSession } from "@/components/order/order-session-provider";
import { addressLabel } from "@/components/layout/site-header";
import { cn } from "@/lib/utils";

const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)]";

/**
 * The opening of the home page, one markup for every width. Phones get a
 * compact blue card so the categories and stations are already on screen;
 * tablets get a bigger card; from `lg` it splits into copy with an address
 * field on the left and a framed photo on the right.
 */
export function Hero() {
  const { startOrder } = useOrderEntry();
  const { address } = useOrderSession();
  const location = addressLabel(address);

  return (
    <section
      aria-labelledby="hero-title"
      className="mx-auto w-full max-w-[1200px] px-4 pt-4 sm:px-6 md:pt-6 lg:pt-12 xl:pt-16"
    >
      <div className="relative isolate flex min-h-[176px] overflow-hidden rounded-xl bg-[var(--brand)] text-white md:min-h-[300px] md:rounded-2xl lg:grid lg:min-h-0 lg:grid-cols-12 lg:items-center lg:gap-10 lg:overflow-visible lg:rounded-none lg:bg-transparent lg:text-foreground xl:gap-14">
        {/* The photo: behind the card on phones and tablets, framed beside the copy from lg. */}
        <div className="absolute inset-y-0 right-0 -z-10 w-[62%] md:w-1/2 lg:relative lg:z-0 lg:order-2 lg:col-span-5 lg:aspect-[4/5] lg:max-h-[600px] lg:w-auto lg:overflow-hidden lg:rounded-2xl lg:bg-[var(--brand)] lg:shadow-layered">
          <Image
            src={waterCans}
            alt="Rows of 20 litre water cans at a refill station"
            fill
            fetchPriority="high"
            loading="eager"
            placeholder="blur"
            sizes="(min-width: 1200px) 460px, (min-width: 1024px) 40vw, (min-width: 768px) 50vw, 62vw"
            className="object-cover opacity-70 md:opacity-90 lg:opacity-100"
          />
          <div
            aria-hidden
            className="absolute inset-0 bg-gradient-to-r from-[var(--brand)] via-[var(--brand)]/40 to-transparent lg:hidden"
          />
          <div className="absolute bottom-5 left-5 hidden max-w-[290px] items-center gap-3 rounded-lg bg-white px-4 py-3.5 shadow-float lg:flex xl:bottom-6 xl:left-6">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-success-soft text-success">
              <Banknote className="size-5" aria-hidden />
            </span>
            <span className="flex flex-col">
              <span className="text-sm font-bold text-foreground">Pay on delivery</span>
              <span className="text-[13px] text-muted-foreground">Cash or M-Pesa to the rider</span>
            </span>
          </div>
        </div>

        <div className="flex max-w-[17rem] flex-col gap-2 p-5 md:max-w-[24rem] md:justify-center md:gap-3 md:p-10 lg:order-1 lg:col-span-7 lg:max-w-none lg:gap-6 lg:p-0">
          <span className="hidden h-8 items-center gap-2 self-start rounded-full bg-aqua-soft px-3 text-[13px] font-bold text-[#00707d] lg:inline-flex">
            <span className="size-[7px] rounded-full bg-aqua" aria-hidden />
            Water delivery from local refill stations
          </span>

          <h1
            id="hero-title"
            className="text-balance font-display text-[26px] font-bold leading-[1.1] md:text-[40px] md:leading-[1.05] lg:text-[3.25rem] lg:leading-[1.02] lg:tracking-tight xl:text-[4.25rem]"
          >
            <span className="lg:block">Clean water,</span> at your door.
          </h1>

          <p className="max-w-[34rem] text-pretty xl:max-w-[37rem] text-sm leading-relaxed text-[#e1f1ff] md:text-base lg:text-lg lg:text-muted-foreground xl:text-xl xl:leading-relaxed">
            Order from verified refill stations near you.{" "}
            <span className="md:hidden">Pay when it arrives.</span>
            <span className="hidden md:inline">Compare prices, choose delivery or pickup, and pay when it arrives.</span>
          </p>

          {/* Phones and tablets: one button into the ordering flow. */}
          <button
            type="button"
            onClick={startOrder}
            className="mt-1.5 inline-flex h-11 items-center gap-1.5 self-start rounded-full bg-white px-5 text-sm font-bold text-[var(--brand)] transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white active:scale-[0.98] md:mt-3 md:h-12 md:px-6 md:text-[15px] lg:hidden"
          >
            Order water
            <ArrowRight className="size-4" aria-hidden />
          </button>

          {/* Desktop: the address field is the one call to action above the fold. */}
          <div className="mt-2 hidden w-full max-w-[36rem] items-center gap-2 rounded-xl border border-border bg-white p-2 shadow-card lg:flex">
            <button
              type="button"
              onClick={startOrder}
              className={cn(
                "flex h-13 min-w-0 flex-1 items-center gap-2.5 rounded-lg px-3 text-left text-base transition-colors hover:bg-surface-2",
                focusRing
              )}
            >
              <MapPin className="size-5 shrink-0 text-[var(--brand)]" aria-hidden />
              <span className={location ? "truncate font-semibold text-foreground" : "truncate text-muted-foreground"}>
                {location || "Enter your estate or street"}
              </span>
            </button>
            <button
              type="button"
              onClick={startOrder}
              className={cn(
                "inline-flex h-13 shrink-0 items-center gap-1.5 rounded-lg bg-[var(--brand)] px-6 text-[15px] font-bold text-white transition-colors hover:bg-[var(--cta-hover)]",
                focusRing
              )}
            >
              Find stations
              <ArrowRight className="size-4" aria-hidden />
            </button>
          </div>

          <ul className="hidden flex-wrap gap-x-6 gap-y-2 text-sm font-semibold text-muted-foreground lg:flex">
            <li className="inline-flex items-center gap-2">
              <ShieldCheck className="size-[18px] text-[var(--brand)]" aria-hidden />
              Verified refill stations
            </li>
            <li className="inline-flex items-center gap-2">
              <Store className="size-[18px] text-[var(--brand)]" aria-hidden />
              Delivery or pickup
            </li>
          </ul>
        </div>
      </div>
    </section>
  );
}
