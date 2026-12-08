"use client";

import Link from "next/link";
import {
  Bell,
  ChevronRight,
  Headphones,
  MapPin,
  MessageCircle,
  PackageCheck,
  ReceiptText,
  RotateCcw,
  UserRound,
} from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { SkeletonCard } from "@/components/ui/skeleton-card";
import { useCustomer } from "@/components/order/customer-provider";
import {
  ACCOUNT_PAGE,
  AccountError,
  CustomerStatusPill,
  itemsSummary,
  OrderProgress,
  SignOutButton,
  useAccountResource,
  useReorder,
} from "@/components/account/account-ui";
import { accountApi, type AccountSummary } from "@/lib/account-client";
import { formatKES, formatRelativeTime } from "@/lib/format";
import type { Order } from "@/lib/types";
import { ACTIVE_STATUSES } from "@/lib/account";
import { cn } from "@/lib/utils";

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)]";
const RECENT_LIMIT = 3;

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "U";
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

function OrderRow({ order }: { order: Order }) {
  const active = ACTIVE_STATUSES.includes(order.status);
  return (
    <Link
      href={`/account/orders/${order.id}`}
      className={cn("flex flex-col gap-3 px-4 py-3.5 transition-colors hover:bg-surface-2", FOCUS)}
    >
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-bold text-foreground">{order.businessName}</p>
          <p className="mt-0.5 truncate text-[13px] text-muted-foreground">
            {itemsSummary(order)} · {formatKES(order.total)}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            <time dateTime={order.placedAt}>{formatRelativeTime(order.placedAt)}</time>
          </p>
        </div>
        <CustomerStatusPill status={order.status} />
      </div>
      {active && <OrderProgress status={order.status} />}
    </Link>
  );
}

function SectionTitle({ id, children, action }: { id: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mb-2 flex min-h-11 items-center justify-between px-1">
      <h2 id={id} className="text-[15px] font-extrabold text-foreground">
        {children}
      </h2>
      {action}
    </div>
  );
}

function ListRow({
  href,
  icon: Icon,
  label,
  detail,
  badge,
}: {
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  detail?: string;
  badge?: number;
}) {
  return (
    <Link href={href} className={cn("flex min-h-14 items-center gap-3 px-4 py-2.5 transition-colors hover:bg-surface-2", FOCUS)}>
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-[var(--brand)]">
        <Icon className="size-[18px]" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold text-foreground">{label}</span>
        {detail && <span className="block truncate text-[13px] text-muted-foreground">{detail}</span>}
      </span>
      {badge ? (
        <span className="flex min-w-6 items-center justify-center rounded-full bg-[var(--brand)] px-1.5 py-0.5 text-xs font-bold text-white">
          {badge}
          <span className="sr-only"> unread</span>
        </span>
      ) : null}
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
    </Link>
  );
}

function addressDetail(summary: AccountSummary | null) {
  if (!summary) return undefined;
  if (summary.addressCount === 0) return "Save your estate and building";
  const main = summary.addresses.find((a) => a.isDefault) ?? summary.addresses[0];
  const more = summary.addressCount - 1;
  return main ? `${main.label} · ${main.estate}${more > 0 ? ` + ${more} more` : ""}` : plural(summary.addressCount, "address", "addresses");
}

export function AccountPage() {
  const { profile } = useCustomer();
  const { resource, reload } = useAccountResource("summary", accountApi.summary);
  const { reorder, pendingId } = useReorder();

  const summary = resource.status === "ready" ? resource.data : null;
  const activeIds = new Set(summary?.activeOrders.map((o) => o.id));
  const pastOrders = summary?.recentOrders.filter((o) => !activeIds.has(o.id)).slice(0, RECENT_LIMIT) ?? [];
  const lastOrder = summary?.recentOrders.find((o) => o.status === "delivered");
  const contact = profile.phone || profile.email;
  const ordersPlaced = summary?.metrics.ordersPlaced ?? 0;

  return (
    <div className={cn(ACCOUNT_PAGE, "space-y-6")}>
      {/* Who is signed in */}
      <section className="flex items-center gap-4 rounded-2xl border border-border bg-white p-4 sm:p-5">
        <span
          aria-hidden
          className="flex size-14 shrink-0 items-center justify-center rounded-full bg-navy text-lg font-extrabold text-white"
        >
          {initials(profile.name || "")}
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[22px] font-extrabold leading-tight tracking-[-0.01em] text-foreground">
            {profile.name || "Your account"}
          </h1>
          {contact && <p className="mt-0.5 truncate text-sm text-muted-foreground">{contact}</p>}
          {ordersPlaced > 0 && summary && (
            <p className="mt-1 text-[13px] font-semibold text-foreground/80">
              {plural(ordersPlaced, "order", "orders")} · {plural(summary.metrics.cansDelivered, "can", "cans")} delivered
            </p>
          )}
        </div>
        <Link
          href="/account/profile"
          className={cn(
            "inline-flex min-h-11 shrink-0 items-center rounded-full px-3 text-sm font-bold text-[var(--brand)] hover:bg-brand-soft",
            FOCUS
          )}
        >
          Edit<span className="sr-only"> profile</span>
        </Link>
      </section>

      {resource.status === "error" ? (
        <AccountError message={resource.error} code={resource.code} onRetry={reload} />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr] lg:gap-8">
          <div className="space-y-6">
            {summary && summary.activeOrders.length > 0 && (
              <section aria-labelledby="active-orders">
                <SectionTitle id="active-orders">On the way</SectionTitle>
                <ul className="divide-y divide-border overflow-hidden rounded-2xl border-2 border-[var(--brand)] bg-white">
                  {summary.activeOrders.map((o) => (
                    <li key={o.id}>
                      <OrderRow order={o} />
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {lastOrder && (
              <section className="flex items-center gap-3 rounded-2xl bg-brand-soft p-4" aria-label="Order again">
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-semibold text-muted-foreground">Order again</p>
                  <p className="mt-0.5 truncate text-[15px] font-bold text-foreground">{itemsSummary(lastOrder)}</p>
                  <p className="truncate text-[13px] text-muted-foreground">{lastOrder.businessName}</p>
                </div>
                <button
                  type="button"
                  className={cn(
                    "inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-[var(--brand)] px-4 text-sm font-bold text-white transition-colors hover:bg-[var(--cta-hover)] disabled:opacity-50",
                    FOCUS
                  )}
                  disabled={pendingId === lastOrder.id}
                  aria-busy={pendingId === lastOrder.id}
                  onClick={() => reorder(lastOrder.id)}
                >
                  <RotateCcw className="size-4" aria-hidden />
                  {pendingId === lastOrder.id ? "Adding…" : "Reorder"}
                </button>
              </section>
            )}

            <section aria-labelledby="recent-orders">
              <SectionTitle
                id="recent-orders"
                action={
                  pastOrders.length > 0 && (
                    <Link
                      href="/account/orders"
                      className={cn("inline-flex min-h-11 items-center text-sm font-bold text-[var(--brand)] hover:text-brand-deep", FOCUS)}
                    >
                      See all
                    </Link>
                  )
                }
              >
                {summary && summary.activeOrders.length > 0 ? "Earlier orders" : "Recent orders"}
              </SectionTitle>
              {!summary ? (
                <div className="space-y-3" role="status" aria-label="Loading orders">
                  <SkeletonCard variant="row" />
                  <SkeletonCard variant="row" />
                </div>
              ) : pastOrders.length === 0 ? (
                summary.activeOrders.length === 0 && (
                  <div className="flex flex-col items-center rounded-2xl border border-border bg-white px-5 py-8 text-center">
                    <span className="flex size-12 items-center justify-center rounded-full bg-brand-soft text-[var(--brand)]">
                      <PackageCheck className="size-6" aria-hidden />
                    </span>
                    <p className="mt-3 text-[15px] font-bold text-foreground">No orders yet</p>
                    <p className="mt-1 max-w-xs text-sm text-muted-foreground">
                      Your orders show up here, with live tracking while they&apos;re on the way.
                    </p>
                    <Link href="/app" className={cn(buttonVariants(), "mt-4")}>
                      Find a station
                    </Link>
                  </div>
                )
              ) : (
                <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-white">
                  {pastOrders.map((o) => (
                    <li key={o.id}>
                      <OrderRow order={o} />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <div className="space-y-6">
            {/* Phones have no sidebar, so the account sections live here as a plain list. */}
            <section aria-labelledby="account-settings" className="lg:hidden">
              <SectionTitle id="account-settings">Your account</SectionTitle>
              <nav aria-label="Account sections" className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-white">
                <ListRow href="/account/orders" icon={ReceiptText} label="Orders" detail="History, receipts and tracking" />
                <ListRow href="/account/addresses" icon={MapPin} label="Addresses" detail={addressDetail(summary)} />
                <ListRow
                  href="/account/notifications"
                  icon={Bell}
                  label="Notifications"
                  detail="Order updates and messages"
                  badge={summary?.unreadNotifications}
                />
                <ListRow href="/account/profile" icon={UserRound} label="Profile and privacy" detail="Name, phone, email, consent" />
              </nav>
            </section>

            <section aria-labelledby="account-help" className="lg:hidden">
              <SectionTitle id="account-help">Help</SectionTitle>
              <nav aria-label="Help" className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-white">
                <ListRow href="/faqs" icon={MessageCircle} label="FAQs" />
                <ListRow href="/contact" icon={Headphones} label="Contact support" />
              </nav>
            </section>

            {/* Desktop: the sidebar has the sections, so this column shows saved addresses at a glance. */}
            <section aria-labelledby="saved-addresses" className="hidden lg:block">
              <SectionTitle
                id="saved-addresses"
                action={
                  <Link
                    href="/account/addresses"
                    className={cn("inline-flex min-h-11 items-center text-sm font-bold text-[var(--brand)] hover:text-brand-deep", FOCUS)}
                  >
                    Manage
                  </Link>
                }
              >
                Saved addresses
              </SectionTitle>
              {!summary ? (
                <SkeletonCard variant="row" />
              ) : summary.addresses.length === 0 ? (
                <Link
                  href="/account/addresses"
                  className={cn(
                    "block rounded-2xl border border-dashed border-border bg-white p-5 text-sm text-muted-foreground transition-colors hover:border-[var(--brand)]/40",
                    FOCUS
                  )}
                >
                  <span className="block font-semibold text-foreground">No saved addresses yet</span>
                  Save your estate and building so checkout is one tap.
                </Link>
              ) : (
                <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-white">
                  {summary.addresses.map((a) => (
                    <li key={a.id} className="flex items-start gap-3 px-4 py-3">
                      <MapPin className="mt-0.5 size-4 shrink-0 text-[var(--brand)]" aria-hidden />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-foreground">
                          {a.label} · {a.estate}
                        </p>
                        {(a.building || a.floor) && (
                          <p className="truncate text-xs text-muted-foreground">{[a.building, a.floor].filter(Boolean).join(", ")}</p>
                        )}
                      </div>
                      {a.isDefault && <span className="text-xs font-bold text-success">Default</span>}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <SignOutButton className="lg:hidden" />
          </div>
        </div>
      )}
    </div>
  );
}
