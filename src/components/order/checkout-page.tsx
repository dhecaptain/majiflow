"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import type { Transition } from "framer-motion";
import {
  AlertCircle,
  Banknote,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Navigation,
  RefreshCcw,
  ShieldCheck,
  Smartphone,
  Store,
  UserRound,
} from "lucide-react";
import { Container } from "@/components/ui/container";
import { Button } from "@/components/ui/button";
import { LoadingState } from "@/components/ui/feedback";
import { OrderMap } from "@/components/ui/order-map";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { useCart } from "@/components/order/cart-provider";
import { useOrderSession } from "@/components/order/order-session-provider";
import { useCustomer, type CustomerProfile } from "@/components/order/customer-provider";
import { useOrderEntry } from "@/components/order/order-entry-provider";
import { useToast } from "@/components/ui/toast";
import { useStations } from "@/components/order/stations-provider";
import { CITIES, ESTATES } from "@/lib/constants";
import { formatKES } from "@/lib/format";
import { isKenyanMobile } from "@/lib/phone";
import { computeCartTotals, deliveryFeeForStation, feeStations } from "@/lib/pricing";
import {
  captureLocationBestEffort,
  geolocationErrorMessage,
  nearestPlace,
  resolveCity,
  reverseGeocode,
  type CapturedLocation,
} from "@/lib/geo";
import { createOrder, fetchOrder, generateOrderNumber, OrderValidationError, postLocation } from "@/lib/orders";
import { resolveCart } from "@/lib/cart";
import { useMotionSafe } from "@/lib/motion";
import { cn } from "@/lib/utils";
import type { DeliveryAddress, Order, PaymentMethod } from "@/lib/types";
import { ButtonLoader } from "@/components/ui/button-loader";
import { MpesaWait } from "@/components/motion/mpesa-wait";
import { SuccessCheck } from "@/components/motion/success-check";
import { OrderTotalsList } from "@/components/shared/order-totals";
import { SendWaterSummary } from "@/components/order/send-water-summary";
import {
  clearCheckoutDraft,
  pinKey,
  readCheckoutDraft,
  rememberGuestOrders,
  saveCheckoutDraft,
  type CheckoutDraft,
} from "@/lib/guest-data";

type PayState = "idle" | "working" | "awaiting-provider" | "failed" | "stale";
type FieldErrors = Record<string, string>;

const CONSENT_KEY = "mf:profileConsent";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const SERVER_FIELD_MAP: Record<string, string> = {
  customerName: "name",
  customerPhone: "phone",
  phone: "phone",
  city: "city",
  estate: "estate",
  notes: "notes",
  items: "_form",
  address: "_form",
  subtotal: "_form",
  total: "_form",
  payment: "_form",
};

function mapServerFields(fields: Record<string, string>): FieldErrors {
  const out: FieldErrors = {};
  for (const [key, message] of Object.entries(fields)) {
    out[SERVER_FIELD_MAP[key] ?? "_form"] = message;
  }
  return out;
}

function makeId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `k-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }
}

function readConsent(): boolean {
  try {
    const raw = window.localStorage.getItem(CONSENT_KEY);
    return raw === "1";
  } catch {
    return false;
  }
}

function writeConsent(v: boolean) {
  try {
    window.localStorage.setItem(CONSENT_KEY, v ? "1" : "0");
  } catch {
    /* noop */
  }
}

function defaultAddress(profile: CustomerProfile): DeliveryAddress | undefined {
  return profile.addresses[profile.defaultAddressIndex] ?? profile.addresses[0];
}

function addressLocation(a: DeliveryAddress | undefined): CapturedLocation | null {
  if (!a || typeof a.lat !== "number" || typeof a.lng !== "number") return null;
  return { lat: a.lat, lng: a.lng, accuracy: a.accuracy, at: a.locationAt ?? "" };
}

/** Delivery fields prefilled from the picked location or the profile's saved one. */
function prefillFromAddress(a: DeliveryAddress | undefined) {
  const location = addressLocation(a);
  const near = location ? nearestPlace(location.lat, location.lng) : {};
  return {
    city: a?.city || near.city || "Nairobi",
    estate: a?.estate || near.estate || "",
    street: a?.street ?? "",
    building: a?.building ?? "",
    floor: a?.floor ?? "",
    notes: a?.landmark ?? "",
    location,
  };
}

/**
 * The prefill with the stored checkout draft on top. The draft's address
 * fields only count while the customer is on the same pin they typed them
 * against; after picking a new spot on the map, the new spot's details win.
 */
function prefillWithDraft(base: ReturnType<typeof prefillFromAddress>, draft: CheckoutDraft | null) {
  if (!draft || draft.basedOn !== pinKey(base.location)) return base;
  const pick = (stored: string, fallback: string) => (stored.trim() ? stored : fallback);
  return {
    city: pick(draft.city, base.city),
    estate: pick(draft.estate, base.estate),
    street: pick(draft.street, base.street),
    building: pick(draft.building, base.building),
    floor: pick(draft.floor, base.floor),
    notes: pick(draft.notes, base.notes),
    location: draft.location ?? base.location,
  };
}

export function CheckoutPage() {
  const { hydrated, accountSynced } = useCustomer();
  const { hydrated: sessionHydrated } = useOrderSession();
  // Re-prefill once the stored order session (the pin picked on the map) and,
  // for a signed-in customer, their saved details arrive.
  const profileKey = !hydrated ? "initial" : accountSynced ? "account" : "hydrated";
  return <CheckoutForm key={`${profileKey}-${sessionHydrated ? "session" : "nosession"}`} />;
}

function CheckoutForm() {
  const businesses = useStations();
  const router = useRouter();
  const { items, clear, hydrated: cartHydrated } = useCart();
  const { profile, loggedIn, saveProfileDetails } = useCustomer();
  const { fulfilment, address: sessionAddress } = useOrderSession();
  const { openAuth } = useOrderEntry();
  const { toast } = useToast();
  // Collection from the station: no delivery fee, and the order is collected
  // at the station's own address.
  const pickup = fulfilment === "pickup";

  // What was typed here before a refresh (or before signing in) comes back.
  const [draft] = useState(readCheckoutDraft);
  const [name, setName] = useState(profile.name || draft?.name || "");
  const [phone, setPhone] = useState(profile.phone || draft?.phone || "");
  const [email, setEmail] = useState(profile.email || draft?.email || "");
  // The location picked in this session (guest or signed in) wins over the profile default.
  const [base] = useState(() => prefillFromAddress(sessionAddress ?? defaultAddress(profile)));
  const draftBasis = pinKey(base.location);
  const [prefill] = useState(() => prefillWithDraft(base, draft));
  const [city, setCity] = useState(prefill.city);
  const [estate, setEstate] = useState(prefill.estate);
  const [street, setStreet] = useState(prefill.street);
  const [building, setBuilding] = useState(prefill.building);
  const [floor, setFloor] = useState(prefill.floor);
  const [notes, setNotes] = useState(prefill.notes);
  const [location, setLocation] = useState<CapturedLocation | null>(prefill.location);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [chosenMethod, setMethod] = useState<PaymentMethod>("cod");
  const [saveProfile, setSaveProfile] = useState(readConsent);
  const [shareLocation, setShareLocation] = useState(true);
  const [smsUpdates, setSmsUpdates] = useState(true);
  const [touch, setTouch] = useState(false);
  const [editingAddress, setEditingAddress] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [payState, setPayState] = useState<PayState>("idle");
  const [submitting, setSubmitting] = useState(false);
  const [lastOrder, setLastOrder] = useState<Order | null>(null);
  const { reduce, transition } = useMotionSafe();

  const formRef = useRef<HTMLFormElement>(null);
  const submittingRef = useRef(false);
  const attemptKeyRef = useRef<string | null>(null);
  /** The provider's own reason for the last failed payment, read once the poll ends. */
  const failureReasonRef = useRef<string | null>(null);
  const lastSigRef = useRef<string | null>(null);
  const mountedRef = useRef(true);
  const paymentIdRef = useRef<string | null>(null);
  const orderIdsRef = useRef<string[] | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [testMode, setTestMode] = useState(false);
  const checkoutDoneRef = useRef(false);

  // Keep the form on this device as it is typed, so a refresh, a dropped
  // connection or signing in halfway through never loses it.
  useEffect(() => {
    if (checkoutDoneRef.current) return;
    const timer = window.setTimeout(() => {
      if (checkoutDoneRef.current) return;
      saveCheckoutDraft({ name, phone, email, city, estate, street, building, floor, notes, location, basedOn: draftBasis });
    }, 400);
    return () => window.clearTimeout(timer);
  }, [name, phone, email, city, estate, street, building, floor, notes, location, draftBasis]);

  /** The order went through: keep the details only if the customer asked us to. */
  const settleDraft = () => {
    checkoutDoneRef.current = true;
    if (saveProfile && !loggedIn) {
      saveCheckoutDraft({
        name,
        phone,
        email,
        city,
        estate,
        street,
        building,
        floor,
        notes,
        location,
        basedOn: draftBasis,
        remembered: true,
      });
    } else {
      // A signed-in customer's details live in the account; a guest who did
      // not ask to be remembered leaves nothing behind.
      clearCheckoutDraft();
    }
  };

  // The mobile pay bar owns the bottom of the screen; tell the toast stack to
  // sit above it so notifications never cover the pay button.
  useEffect(() => {
    if (payState !== "idle") return;
    document.documentElement.dataset.checkoutPayBar = "true";
    return () => {
      delete document.documentElement.dataset.checkoutPayBar;
    };
  }, [payState]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const cart = useMemo(() => resolveCart(items, businesses), [items, businesses]);
  const rows = cart.orderable;
  // M-Pesa up front only where every station in the cart offers it on this
  // deployment; pay on delivery is always there.
  const mpesaOffered = rows.length > 0 && rows.every((r) => r.business!.acceptsMpesa);
  const method: PaymentMethod = chosenMethod === "mpesa" && mpesaOffered ? "mpesa" : "cod";
  const cartProblems = cart.problems;

  const totals = computeCartTotals(
    rows.map((r) => ({
      businessId: r.business!.id,
      quantity: r.line.quantity,
      unitPrice: r.unitPrice,
      deposit: r.deposit,
    })),
    feeStations(businesses, fulfilment)
  );
  const { total } = totals;
  const totalsByStation = new Map(totals.groups.map((group) => [group.businessId, group]));
  const station = rows[0]?.business;

  // Once the pin (or saved address) gave a town and area, those fields fold
  // into the summary line; they open again on "Edit address" or any problem.
  const addressErrors = touch && Boolean(errors.city || errors.estate || errors.street);
  const showAreaFields = editingAddress || !city || !estate.trim() || addressErrors;

  const savedAddress = defaultAddress(profile);
  const profileComplete = Boolean(profile.name && profile.phone && typeof savedAddress?.lat === "number");

  const signature = useMemo(
    () =>
      [
        rows
          .map((r) => `${r.line.businessId}:${r.line.productId}:${r.line.optionId ?? ""}:${r.line.quantity}`)
          .join(","),
        name.trim(),
        phone.trim(),
        email.trim(),
        city,
        estate.trim(),
        street.trim(),
        building.trim(),
        floor.trim(),
        notes.trim(),
        method,
        fulfilment,
        location ? `${location.lat},${location.lng}` : "",
      ].join("|"),
    [rows, name, phone, email, city, estate, street, building, floor, notes, method, fulfilment, location]
  );

  const ensureAttemptKey = () => {
    if (attemptKeyRef.current === null || lastSigRef.current !== signature) {
      attemptKeyRef.current = makeId();
      lastSigRef.current = signature;
    }
    return attemptKeyRef.current;
  };

  const validate = (): FieldErrors => {
    const errs: FieldErrors = {};
    const n = name.trim();
    if (!n || n.length < 2) {
      errs.name = "Enter your full name.";
    } else if (!/^[\p{L}\p{M}'’.\- ]+$/u.test(n) || n.length > 80) {
      errs.name = "Name can only contain letters (up to 80 chars).";
    }
    // A mobile number: the rider calls it and M-Pesa prompts it (a landline can't take either).
    if (!isKenyanMobile(phone)) {
      errs.phone = "Use a Kenyan mobile number, e.g. 07XX XXX XXX or +254 7XX….";
    }
    if (!city) errs.city = "Choose your town.";
    // A collected order is collected at the station, so it needs no address.
    if (!pickup && !estate.trim())
      errs.estate = "Tell us your area - riders use it to navigate.";
    if (notes.length > 500) errs.notes = "Directions must be under 500 characters.";
    // A phone-first customer has no email, so an empty field is fine. An
    // account that already has one cannot leave it blank.
    if (email.trim() && !EMAIL_RE.test(email.trim())) {
      errs.email = "Enter a valid email address.";
    } else if (!email.trim() && profile.email && saveProfile) {
      errs.email = "Your email is your sign-in and can't be left blank.";
    }
    return errs;
  };

  const focusField = (key: string) => {
    // A field with an error may only appear on the next render (the folded
    // address opens itself), so focus after it is drawn.
    window.requestAnimationFrame(() => {
      formRef.current?.querySelector<HTMLElement>(`[name="${key}"]`)?.focus();
    });
  };

  const allowNewLocation = async () => {
    setLocating(true);
    setLocationError(null);
    try {
      const loc = await captureLocationBestEffort();
      const near = nearestPlace(loc.lat, loc.lng);
      const geo = await reverseGeocode(loc.lat, loc.lng, loc.accuracy);
      const nextEstate = geo?.estate || near.estate || "";
      const nextCity = resolveCity(geo?.city, near.city) ?? city;
      setLocation(loc);
      if (nextEstate) setEstate(nextEstate);
      setCity(nextCity);
      if (geo?.street) setStreet(geo.street);
      if (geo?.building) setBuilding(geo.building);
      toast({
        kind: "success",
        title: "New location set",
        message: nextEstate
          ? `We'll deliver to ${nextEstate}${nextCity ? `, ${nextCity}` : ""}.`
          : "We'll deliver to your current location.",
      });
    } catch (err) {
      setLocationError(geolocationErrorMessage(err));
    } finally {
      setLocating(false);
    }
  };

  const submitDelivery = (e: React.FormEvent) => {
    e.preventDefault();
    setTouch(true);
    const errs = validate();
    setErrors(errs);
    const first = ["name", "phone", "email", "city", "estate", "street", "notes"].find((k) => errs[k]);
    if (first) {
      toast({
        kind: "error",
        title: "A few details need fixing",
        message:
          errs[first] ??
          "Please correct the highlighted fields before paying. Nothing was charged.",
      });
      focusField(first);
      return;
    }
    startPayment();
  };

  const stationBlockers = cart.stationBlockers;

  const startPayment = () => {
    setErrors({});
    if (cartProblems.length > 0) {
      const message = "Some items in your cart need attention - review your cart before paying.";
      setErrors({ _form: message });
      toast({ kind: "error", title: "Check your cart", message });
      return;
    }
    if (stationBlockers.length > 0) {
      setErrors({ _form: stationBlockers[0].reason });
      toast({ kind: "error", title: "Station unavailable", message: stationBlockers[0].reason });
      return;
    }
    ensureAttemptKey();
    setPayState("working");
    void runCheckout();
  };

  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  async function pollPayment(paymentId: string): Promise<string> {
    // ~2 minutes of provider grace, then the order page takes over.
    for (let i = 0; i < 40; i++) {
      await sleep(3000);
      if (!mountedRef.current) return "pending";
      try {
        const res = await fetch(`/api/payments/${encodeURIComponent(paymentId)}`, { cache: "no-store" });
        if (!res.ok) continue;
        const data = (await res.json()) as { payment?: { status?: string; failureReason?: string | null } };
        const status = data.payment?.status ?? "pending";
        if (status !== "pending") {
          if (data.payment?.failureReason) failureReasonRef.current = data.payment.failureReason;
          return status;
        }
        setPayState("awaiting-provider");
      } catch {
        /* transient - keep polling */
      }
    }
    return "pending";
  }

  const simulateProviderApproval = async () => {
    if (!paymentIdRef.current) return;
    try {
      await fetch("/api/payments/callback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ test: true, paymentId: paymentIdRef.current, outcome: "success" }),
      });
    } catch {
      /* the poller surfaces the real state either way */
    }
  };

  /**
   * Re-reads the payment status from the server. Read-only: it never creates a
   * second charge, it just asks the provider state we already have.
   */
  const recheckPayment = async () => {
    const paymentId = paymentIdRef.current;
    if (!paymentId) return;
    try {
      const res = await fetch(`/api/payments/${encodeURIComponent(paymentId)}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { payment?: { status?: string; failureReason?: string | null } };
      const status = data.payment?.status ?? "pending";
      if (status === "success") {
        const created = orderIdsRef.current ?? [];
        const confirmed: Order[] = [];
        for (const id of created) {
          const fresh = await fetchOrder(id);
          if (fresh) confirmed.push(fresh);
        }
        const first = confirmed[0];
        if (!first) return;
        setLastOrder(first);
        clear();
        settleDraft();
        setPayState("idle");
        toast({
          kind: "success",
          title: "Payment confirmed",
          message: `Order ${first.orderNumber} is paid and with ${first.businessName}.`,
        });
        window.setTimeout(() => router.push(`/order/${first.id}`), 1200);
      } else if (status !== "pending") {
        setStatusMessage(
          status === "cancelled"
            ? "Payment was cancelled - no money left your account."
            : status === "timeout"
              ? "Confirmation took too long - no money left your account."
              : "Payment failed - no money left your account."
        );
        setPayState("failed");
      }
    } catch {
      /* transient - the poller keeps watching */
    }
  };

  /**
   * Verified checkout: create PENDING orders first (the server validates
   * hours, catalog prices, stock, and totals), then initiate payment, then
   * wait for the provider - never the customer's word - to confirm it.
   */
  const runCheckout = async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setStatusMessage(null);
    failureReasonRef.current = null;
    try {
      let coords: CapturedLocation | null = location;
      let addrEstate = estate;
      let addrStreet = street;
      let addrCity = city;
      let addrBuilding = building;
      // Pickup orders are collected at the station: no need to locate the customer.
      if (!coords && shareLocation && !pickup) {
        try {
          coords = await captureLocationBestEffort();
          const near = nearestPlace(coords.lat, coords.lng);
          const geo = await reverseGeocode(coords.lat, coords.lng, coords.accuracy);
          if (!addrEstate) addrEstate = geo?.estate || near.estate || "";
          if (!addrStreet) addrStreet = geo?.street || "";
          if (!addrCity) addrCity = resolveCity(geo?.city, near.city) ?? city;
          if (!addrBuilding) addrBuilding = geo?.building || "";
        } catch {
          coords = null;
        }
      }
      const groups = new Map<string, typeof rows>();
      for (const r of rows) {
        const list = groups.get(r.business!.id) ?? [];
        list.push(r);
        groups.set(r.business!.id, list);
      }
      const attemptKey = ensureAttemptKey();
      let created: Order[];
      if (orderIdsRef.current) {
        // Retry after a failed payment: the pending orders already exist,
        // so rejoin them instead of duplicating.
        const existing: Order[] = [];
        for (const id of orderIdsRef.current) {
          const found = await fetchOrder(id);
          if (found) existing.push(found);
        }
        if (existing.length !== orderIdsRef.current.length) {
          throw new Error("An order went missing - please start checkout again.");
        }
        if (existing.some((o) => o.payment !== method || o.paymentState !== "pending")) {
          // Paid differently or already settled: never reuse, never mark it placed.
          orderIdsRef.current = null;
          attemptKeyRef.current = null;
          throw new Error("Your earlier attempt can't be reused. Tap the button again to place a fresh order.");
        }
        created = existing;
      } else {
        created = [];
        for (const group of groups.values()) {
          const station = group[0].business!;
          // The station totals come from the same calculation the summary shows,
          // so the amount charged can never drift from the amount displayed.
          const stationTotals = totalsByStation.get(station.id);
          const groupSubtotal =
            stationTotals?.subtotal ??
            group.reduce((s, r) => s + r.unitPrice * r.line.quantity, 0);
          const groupFee = pickup
            ? 0
            : (stationTotals?.deliveryFee ??
              deliveryFeeForStation(groupSubtotal, station));
          const groupDeposit =
            stationTotals?.deposit ??
            group.reduce((s, r) => s + r.deposit * r.line.quantity, 0);
          const order: Order = {
            id: `order-${attemptKey}-${station.id}`,
            orderNumber: generateOrderNumber(),
            businessId: station.id,
            businessName: station.name,
            customerName: name,
            customerPhone: phone,
            items: group.map((r) => ({
              productId: r.product!.id,
              name: r.product!.name,
              quantity: r.line.quantity,
              unitPrice: r.unitPrice,
              ...(r.option
                ? { optionId: r.option.id, optionLabel: r.option.label, deposit: r.deposit }
                : {}),
            })),
            subtotal: groupSubtotal,
            deliveryFee: groupFee,
            deposit: groupDeposit,
            total: stationTotals?.total ?? groupSubtotal + groupFee + groupDeposit,
            fulfilment,
            payment: method,
            paymentState: "pending",
            status: "pending",
            address: pickup
              ? {
                  label: "Pickup",
                  estate: station.name,
                  city: station.city,
                  notes: `Collect from ${station.name}`,
                  phone,
                  lat: station.lat,
                  lng: station.lng,
                }
              : {
                  label: "Delivery",
                  estate: addrEstate || addrBuilding || "Area on file",
                  street: addrStreet.trim() || undefined,
                  city: addrCity || undefined,
                  building: addrBuilding || undefined,
                  floor: floor || undefined,
                  landmark: notes.trim() || undefined,
                  notes: notes || undefined,
                  phone,
                  lat: coords?.lat,
                  lng: coords?.lng,
                  accuracy: coords?.accuracy,
                  locationAt: coords?.at,
                },
            placedAt: new Date().toISOString(),
            // The station's own delivery estimate, not a made-up number.
            eta: pickup ? undefined : `≈ ${station.avgDeliveryMinutes} min`,
            consent: { location: shareLocation && !pickup, smsUpdates, updatedAt: new Date().toISOString() },
          };
          created.push(await createOrder(order));
        }
        orderIdsRef.current = created.map((o) => o.id);
        // A guest's orders are remembered on this device, so creating an
        // account (or signing in) later moves them into it.
        if (!loggedIn) {
          rememberGuestOrders(
            created.map((o) => ({ id: o.id, orderNumber: o.orderNumber, phone: o.customerPhone, placedAt: o.placedAt }))
          );
        }
      }

      /** The orders are in: save what the customer asked us to, then take them to tracking. */
      const completeCheckout = async (created: Order[], first: Order, title: string, message: string) => {

          if (shareLocation && coords && !pickup) {
            await Promise.all(
              created.map((o) =>
                postLocation(o.id, {
                  lat: coords!.lat,
                  lng: coords!.lng,
                  accuracy: coords!.accuracy,
                  at: coords!.at,
                })
              )
            );
          }
          setLastOrder(first);
          clear();
          settleDraft();
          if (saveProfile) {
            saveProfileDetails({
              name,
              phone,
              email: email.trim() || undefined,
              // A pickup order has no delivery address to remember.
              address: pickup ? undefined : {
                label: "Home",
                estate: addrEstate,
                street: addrStreet.trim() || undefined,
                city: addrCity || undefined,
                building: addrBuilding.trim() || undefined,
                floor: floor.trim() || undefined,
                landmark: notes.trim() || undefined,
                phone,
                lat: coords?.lat,
                lng: coords?.lng,
                accuracy: coords?.accuracy,
                locationAt: coords?.at,
              },
            });
          }
          setPayState("idle");
          toast({ kind: "success", title, message });
          window.setTimeout(() => router.push(`/order/${first.id}`), 1600);
      };

      if (method === "cod") {
        // Pay on delivery: nothing to charge now. The station sees the order at once.
        const first = created[0];
        await completeCheckout(
          created,
          first,
          "Order placed",
          created.length > 1
            ? `${created.length} orders placed. Pay each station when your water arrives.`
            : `Order ${first.orderNumber} is with ${first.businessName}. Pay when it ${pickup ? "is ready to collect" : "arrives"}.`
        );
        return;
      }

      const payable = created.reduce((s, o) => s + o.total, 0);
      const initRes = await fetch("/api/payments/initiate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderIds: created.map((o) => o.id),
          phone,
          method,
          // A fresh key per payment attempt: retries never double-charge.
          idempotencyKey: `${attemptKey}-${created.map((o) => o.id).join("+")}-${makeId()}`,
        }),
      });
      if (!initRes.ok) {
        const detail = (await initRes.json().catch(() => ({}))) as { error?: string };
        throw new Error(detail.error ?? "Payment could not be started.");
      }
      const init = (await initRes.json()) as {
        payment: { id: string; amount: number; status: string };
        testMode?: boolean;
      };
      paymentIdRef.current = init.payment.id;
      setTestMode(init.testMode === true);
      setPayState("awaiting-provider");

      const outcome = await pollPayment(init.payment.id);
      if (!mountedRef.current) return;
      if (outcome === "success") {
        const confirmed: Order[] = [];
        for (const o of created) {
          const fresh = await fetchOrder(o.id);
          if (fresh) confirmed.push(fresh);
        }
        const first = confirmed[0] ?? created[0];
        await completeCheckout(
          created,
          first,
          "Payment confirmed",
          confirmed.length > 1
            ? `${confirmed.length} orders paid (${formatKES(payable)}). Start with ${first.orderNumber} - ${first.businessName}.`
            : `Order ${first.orderNumber} is paid and with ${first.businessName}. Track it now.`
        );
      } else if (outcome === "pending") {
        // Poll budget spent but the provider may still confirm late.
        setPayState("stale");
        setStatusMessage(
          "Still waiting on the provider - your orders are saved as pending. Check the order page; it updates the moment payment lands."
        );
      } else {
        // The provider said no. These orders can't be paid again, so a retry
        // (with M-Pesa or pay on delivery) places fresh ones.
        orderIdsRef.current = null;
        attemptKeyRef.current = null;
        setPayState("failed");
        setStatusMessage(
          failureReasonRef.current ??
            (outcome === "cancelled"
              ? "Payment was cancelled on your phone."
              : outcome === "timeout"
                ? "The M-Pesa prompt timed out before it was approved."
                : "M-Pesa didn't accept the payment.")
        );
      }
    } catch (err) {
      const fields = err instanceof OrderValidationError ? mapServerFields(err.fields) : {};
      setErrors(fields);
      setPayState("failed");
      toast({
        kind: "error",
        title: "Order not placed",
        message:
          err instanceof OrderValidationError
            ? (fields._form ?? "Please fix the highlighted fields and retry.")
            : err instanceof Error
              ? err.message
              : "We hit a snag - nothing was charged and nothing was duplicated, so please retry.",
      });
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  if (lastOrder) {
    return (
      <div className="min-h-screen bg-surface-2">
        <CheckoutTopBar />
        <Container className="py-16 lg:py-24">
          <div className="mx-auto max-w-md rounded-xl border border-border bg-white p-6 text-center">
            <SuccessCheck className="mx-auto" />
            <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-foreground">
              {lastOrder.paymentState === "success" ? "Payment confirmed" : "Order placed"}
            </h1>
            <p className="mt-3 leading-relaxed text-muted-foreground">
              <strong className="text-foreground">{lastOrder.orderNumber}</strong> ·{" "}
              {lastOrder.businessName} · <strong className="text-foreground">{formatKES(lastOrder.total)}</strong>
            </p>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Thanks for ordering. {lastOrder.consent?.smsUpdates ? "We'll text you as it moves along, and you" : "You"} can
              follow it from the order page.
            </p>
            <div className="mt-6 flex flex-col gap-2.5">
              <Link href={`/order/${lastOrder.id}`} className={PRIMARY_LINK}>
                Track order
              </Link>
              <Link
                href="/browse"
                className="flex min-h-11 items-center justify-center text-sm font-bold text-[var(--brand)] hover:text-[var(--brand-deep)]"
              >
                Continue browsing
              </Link>
            </div>
          </div>
        </Container>
      </div>
    );
  }

  if (!cartHydrated) {
    return (
      <div className="min-h-screen bg-surface-2">
        <CheckoutTopBar />
        <Container className="py-24">
          <LoadingState label="Loading your order…" />
        </Container>
      </div>
    );
  }

  if (cart.lines.length === 0) {
    return (
      <div className="min-h-screen bg-surface-2">
        <CheckoutTopBar />
        <Container className="py-16 lg:py-24">
          <div className="mx-auto max-w-md rounded-xl border border-border bg-white p-6 text-center">
            <h2 className="text-xl font-extrabold tracking-tight text-foreground lg:hidden">Nothing to check out</h2>
            <h1 className="hidden text-2xl font-extrabold tracking-tight text-foreground lg:block">Nothing to check out</h1>
            <p className="mt-2 text-sm text-muted-foreground">Your cart is empty. Add water from a station first.</p>
            <Link href="/browse" className={cn(PRIMARY_LINK, "mt-6")}>
              Browse stations
            </Link>
          </div>
        </Container>
      </div>
    );
  }

  if (rows.length === 0 || cartProblems.length > 0) {
    return (
      <div className="min-h-screen bg-surface-2">
        <CheckoutTopBar />
        <Container className="py-16 lg:py-24">
          <div className="mx-auto max-w-md rounded-xl border border-border bg-white p-6 text-center">
            <h2 className="text-xl font-extrabold tracking-tight text-foreground lg:hidden">Your cart needs a quick check</h2>
            <h1 className="hidden text-2xl font-extrabold tracking-tight text-foreground lg:block">
              Your cart needs a quick check
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              {cartProblems.length === 1 ? "One item is" : `${cartProblems.length} items are`} unavailable or over the
              stock a station can fill. Update your cart, then come back to pay - nothing has been charged.
            </p>
            <Link href="/cart" className={cn(PRIMARY_LINK, "mt-6")}>
              Review cart
            </Link>
          </div>
        </Container>
      </div>
    );
  }

  const ctaLabel = method === "mpesa" ? "Pay with M-Pesa" : "Place order";

  return (
    <div className="min-h-screen bg-surface-2 pb-40 lg:pb-16">
      <CheckoutTopBar />

      <div className="mx-auto max-w-[1200px] px-4 pt-4 sm:px-6 lg:pt-10">
        <div className="mb-6 hidden lg:block">
          <Link
            href="/cart"
            className="mb-2 inline-flex min-h-11 items-center gap-1 text-sm font-bold text-[var(--brand)] hover:text-[var(--brand-deep)]"
          >
            <ChevronLeft className="size-4" aria-hidden /> Back to cart
          </Link>
          <h1 className="text-3xl font-extrabold tracking-tight text-foreground">Checkout</h1>
        </div>

        <form
          id="checkout-form"
          ref={formRef}
          onSubmit={submitDelivery}
          className="grid gap-3.5 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start lg:gap-8"
          noValidate
        >
          <div className="flex min-w-0 flex-col gap-3.5">
            {!loggedIn && (
              <button
                type="button"
                onClick={() => openAuth("account")}
                className="flex min-h-11 w-full items-center gap-3 rounded-lg bg-brand-soft px-3.5 py-3 text-left text-sm font-semibold text-[var(--brand-deep)] transition-colors hover:bg-brand-soft/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)]"
              >
                <UserRound className="size-5 shrink-0" aria-hidden />
                <span className="flex-1">Have an account? Sign in to use saved details.</span>
                <ChevronRight className="size-4 shrink-0" aria-hidden />
              </button>
            )}
            {loggedIn && !profileComplete && (
              <div className="flex items-start gap-3 rounded-lg bg-brand-soft px-3.5 py-3">
                <AlertCircle className="mt-0.5 size-5 shrink-0 text-[var(--brand)]" aria-hidden />
                <p className="text-sm text-foreground/85">
                  <strong className="font-semibold text-foreground">Finish your profile</strong> to speed up checkout.{" "}
                  <Link href="/account/profile" className="font-semibold text-[var(--brand)] hover:underline">
                    Complete your delivery details
                  </Link>
                </p>
              </div>
            )}

            {/* Where it goes: the delivery point, or the station for a collection. */}
            <section aria-labelledby="checkout-where" className="overflow-hidden rounded-xl border border-border bg-white">
              {pickup ? (
                <div className="flex flex-col gap-3 p-4 lg:p-5">
                  <div className="flex items-start gap-3">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-brand-soft text-[var(--brand)]" aria-hidden>
                      <Store className="size-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <h2 id="checkout-where" className="flex items-center gap-2.5 text-[15px] font-extrabold tracking-tight text-foreground">
                        <StepNumber n={1} />
                        Collection
                      </h2>
                      <p className="text-[13px] text-muted-foreground">
                        Collect at the station - no delivery fee, no rider needed.
                      </p>
                    </div>
                  </div>
                  {station && (
                    <div className="rounded-md bg-surface-2 p-3.5">
                      <p className="text-sm font-bold text-foreground">{station.name}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {station.city} · {station.tagline}
                      </p>
                      <p className="mt-2 text-xs text-muted-foreground">
                        The station starts on your order once it accepts it. Collect it during opening hours.
                      </p>
                    </div>
                  )}
                </div>
              ) : (
                <>
                  {location ? (
                    <OrderMap
                      address={{ lat: location.lat, lng: location.lng, label: "Your delivery point" }}
                      className="h-[140px] w-full rounded-none! border-0! lg:h-[200px]"
                    />
                  ) : null}
                  <div className="flex flex-col gap-3 p-4 lg:p-5">
                    <div className="flex items-start gap-3">
                      <div className="min-w-0 flex-1">
                        <h2 id="checkout-where" className="flex items-center gap-2.5 text-[15px] font-extrabold tracking-tight text-foreground">
                          <StepNumber n={1} />
                          {location ? "Delivering to your pinned location" : "Delivery address"}
                        </h2>
                        <p className="mt-0.5 text-[13px] text-muted-foreground">
                          {[street, estate, city].filter(Boolean).join(" · ") || "No town or area set yet"}
                          {location && typeof location.accuracy === "number" && location.accuracy > 0
                            ? ` · ±${Math.round(location.accuracy)} m`
                            : ""}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={allowNewLocation}
                        disabled={locating}
                        className="-mr-2 -mt-2.5 inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-md px-2 text-sm font-bold text-[var(--brand)] hover:text-[var(--brand-deep)] disabled:opacity-60"
                      >
                        {locating ? <ButtonLoader className="size-4" /> : <Navigation className="size-4" aria-hidden />}
                        {locating ? "Locating…" : location ? "Update pin" : "Use my location"}
                      </button>
                    </div>
                    {locationError && (
                      <p className="flex items-start gap-2 text-xs text-danger">
                        <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden /> {locationError}
                      </p>
                    )}
                    {!location && (
                      <p className="flex items-start gap-2 rounded-md bg-brand-soft/60 px-3 py-2.5 text-xs text-foreground/80">
                        <MapPin className="mt-px size-4 shrink-0 text-[var(--brand)]" aria-hidden />
                        Pin your exact spot with &ldquo;Use my location&rdquo; so the rider finds you faster, or type your
                        address below.
                      </p>
                    )}
                    {!showAreaFields && (
                      <button
                        type="button"
                        onClick={() => setEditingAddress(true)}
                        className="-mt-1 w-fit rounded text-sm font-semibold text-[var(--brand)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)]"
                      >
                        Edit address
                      </button>
                    )}
                    <div className="grid gap-3.5 sm:grid-cols-2">
                      {showAreaFields && (
                        <>
                      <Field label="Town" required error={touch ? errors.city : undefined}>
                        <Select
                          name="city"
                          invalid={Boolean(touch && errors.city)}
                          value={city}
                          onChange={(e) => setCity(e.target.value)}
                          className={INPUT}
                        >
                          {CITIES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </Select>
                      </Field>
                      <Field label="Estate / area" required error={touch ? errors.estate : undefined}>
                        <Input
                          id="estate"
                          name="estate"
                          required
                          value={estate}
                          invalid={Boolean(touch && errors.estate)}
                          onChange={(e) => setEstate(e.target.value)}
                          list="estate-options"
                          placeholder="e.g. Kasarani, Nyali, Milimani…"
                          autoComplete="street-address"
                          className={INPUT}
                        />
                        <datalist id="estate-options">
                          {ESTATES.map((e) => (
                            <option key={e} value={e} />
                          ))}
                        </datalist>
                      </Field>
                      <Field label="Street / road" required={saveProfile} error={touch ? errors.street : undefined}>
                        <Input
                          name="street"
                          value={street}
                          invalid={Boolean(touch && errors.street)}
                          onChange={(e) => setStreet(e.target.value)}
                          placeholder="e.g. Mwiki Road"
                          autoComplete="address-line1"
                          className={INPUT}
                        />
                      </Field>
                        </>
                      )}
                      <div className="grid grid-cols-2 gap-3 sm:col-span-2">
                      <Field label="Building">
                        <Input
                          name="building"
                          value={building}
                          onChange={(e) => setBuilding(e.target.value)}
                          placeholder="e.g. Singa Court"
                          className={INPUT}
                        />
                      </Field>
                      <Field label="Floor / unit">
                        <Input
                          name="floor"
                          value={floor}
                          onChange={(e) => setFloor(e.target.value)}
                          placeholder="e.g. 3rd, Unit 12"
                          className={INPUT}
                        />
                      </Field>
                      </div>
                      <div className="sm:col-span-2">
                        <Field
                          label="Landmark / delivery directions"
                          required={saveProfile}
                          error={touch ? errors.notes : undefined}
                          hint={saveProfile ? undefined : "Call on arrival, gate on the left…"}
                        >
                          <Textarea
                            name="notes"
                            invalid={Boolean(touch && errors.notes)}
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                            placeholder="Call on arrival, gate on the left, avoid the school run 3–4pm…"
                            className="rounded-md text-[15px] shadow-none"
                          />
                        </Field>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </section>

            <section aria-labelledby="checkout-details" className={cn(CARD, "flex flex-col gap-3")}>
              <div>
<h2 id="checkout-details" className="flex items-center gap-2.5 text-[15px] font-extrabold tracking-tight text-foreground">
                  <StepNumber n={2} />
                  Your details
                </h2>
                <p className="text-[13px] text-muted-foreground">Who we call when your water arrives.</p>
              </div>
              <div className="grid gap-3.5 sm:grid-cols-2">
                <Field label="Full name" required error={touch ? errors.name : undefined}>
                  <Input
                    name="name"
                    required
                    invalid={Boolean(touch && errors.name)}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Jane Wanjiku"
                    autoComplete="name"
                    className={INPUT}
                  />
                </Field>
                <Field
                  label="Phone for rider"
                  required
                  hint="The rider calls this number."
                  error={touch ? errors.phone : undefined}
                >
                  <Input
                    name="phone"
                    required
                    type="tel"
                    invalid={Boolean(touch && errors.phone)}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="07XX XXX XXX"
                    autoComplete="tel"
                    className={INPUT}
                  />
                </Field>
                <div className="sm:col-span-2">
                  <Field
                    label="Email"
                    required={Boolean(saveProfile && profile.email)}
                    error={touch ? errors.email : undefined}
                    hint={saveProfile ? undefined : "Optional - we text you about your order."}
                  >
                    <Input
                      name="email"
                      type="email"
                      invalid={Boolean(touch && errors.email)}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      autoComplete="email"
                      className={INPUT}
                    />
                  </Field>
                </div>
              </div>
            </section>

            <section aria-labelledby="checkout-payment" className={cn(CARD, "flex flex-col gap-2.5")}>
              <div>
<h2 id="checkout-payment" className="flex items-center gap-2.5 text-[15px] font-extrabold tracking-tight text-foreground">
                  <StepNumber n={3} />
                  Payment
                </h2>
                <p className="text-[13px] text-muted-foreground">
                  {mpesaOffered ? "Pay when your water arrives, or pay now with M-Pesa." : "Pay when your water arrives."}
                </p>
              </div>
              <div className="flex flex-col gap-2.5">
                <PaymentOption
                  selected={method === "cod"}
                  onSelect={() => setMethod("cod")}
                  tone="success"
                  icon={<Banknote className="size-5" aria-hidden />}
                  title={pickup ? "Pay at the station" : "Pay on delivery"}
                  subtitle={pickup ? "Cash or M-Pesa at the counter" : "Cash or M-Pesa to the rider"}
                />
                {mpesaOffered && (
                  <PaymentOption
                    selected={method === "mpesa"}
                    onSelect={() => setMethod("mpesa")}
                    tone="brand"
                    icon={<Smartphone className="size-5" aria-hidden />}
                    title="M-Pesa now"
                    subtitle="Approve it on your phone"
                  />
                )}
              </div>
              <p className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
                <ShieldCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                {method === "cod"
                  ? "You pay the station directly when your order is handed over. Nothing is charged now."
                  : "If the station rejects or cancels a paid order, we start a refund to your M-Pesa and show its progress on the order page. M-Pesa PINs are never seen or stored."}
              </p>
            </section>

            <section aria-labelledby="checkout-updates" className={cn(CARD, "flex flex-col gap-2.5")}>
              <h2 id="checkout-updates" className="text-[15px] font-extrabold tracking-tight text-foreground">
                Updates and privacy
              </h2>
              <div className="flex flex-col gap-2">
                <label className={CHECK_ROW}>
                  <input
                    type="checkbox"
                    checked={saveProfile}
                    onChange={(e) => {
                      setSaveProfile(e.target.checked);
                      writeConsent(e.target.checked);
                    }}
                    className="mt-0.5 size-4 shrink-0 accent-[var(--brand)]"
                    aria-describedby="profile-save-note"
                  />
                  <span className="text-xs leading-relaxed text-muted-foreground">
                    <span className="font-semibold text-foreground">Save these details for next time</span>
                    <span id="profile-save-note" className="block">
                      Name, phone, email and this address. Never M-Pesa PINs.
                    </span>
                  </span>
                </label>

                {/* A collected order has no rider to share a location with. */}
                {!pickup && (
                <label className={CHECK_ROW}>
                  <input
                    type="checkbox"
                    checked={shareLocation}
                    onChange={(e) => setShareLocation(e.target.checked)}
                    className="mt-0.5 size-4 shrink-0 accent-[var(--brand)]"
                  />
                  <span className="text-xs leading-relaxed text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
                      <Navigation className="size-3.5 text-[var(--brand)]" aria-hidden /> Share my live location with the rider
                    </span>
                    <span className="block">Stops when the order is delivered; you can turn it off any time.</span>
                  </span>
                </label>
                )}

                <label className={CHECK_ROW}>
                  <input
                    type="checkbox"
                    checked={smsUpdates}
                    onChange={(e) => setSmsUpdates(e.target.checked)}
                    className="mt-0.5 size-4 shrink-0 accent-[var(--brand)]"
                  />
                  <span className="text-xs leading-relaxed text-muted-foreground">
                    <span className="font-semibold text-foreground">Text me order updates</span>
                    <span className="block">Accepted, on the way, delivered, or if there&apos;s a problem.</span>
                  </span>
                </label>
              </div>
            </section>
          </div>

          {/* Summary: in the flow on a phone, a sticky column with the pay action on a desktop. */}
          <div className="flex min-w-0 flex-col gap-3.5 lg:sticky lg:top-24">
            <section aria-labelledby="checkout-summary" className={cn(CARD, "flex flex-col gap-3")}>
              <h2 id="checkout-summary" className="text-[15px] font-extrabold tracking-tight text-foreground">
                Order summary
              </h2>
              <SendWaterSummary />
              <ul className="space-y-2.5">
                {rows.map((r) => (
                  <li
                    key={`${r.line.businessId}-${r.line.productId}-${r.line.optionId ?? ""}`}
                    className="flex items-start justify-between gap-3 text-sm"
                  >
                    <span className="min-w-0 truncate text-foreground">
                      {r.line.quantity} × {r.product!.name}
                      {r.option && <span className="block text-xs text-muted-foreground">{r.option.label}</span>}
                    </span>
                    <span className="shrink-0 font-semibold text-foreground">
                      {formatKES(r.unitPrice * r.line.quantity)}
                    </span>
                  </li>
                ))}
              </ul>
              <OrderTotalsList
                totals={totals}
                pickup={pickup}
                className="space-y-2.5 border-t border-[#eef3fa] pt-3"
                totalClassName="text-base font-extrabold"
              />


              {stationBlockers.length > 0 && (
                <div className="rounded-md border border-danger/30 bg-danger-soft p-3" role="alert">
                  {stationBlockers.map((b) => (
                    <p key={b.businessId} className="flex items-start gap-2 text-xs leading-relaxed text-foreground">
                      <AlertCircle className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
                      <span>
                        <strong>{b.businessName}:</strong> {b.reason}
                      </span>
                    </p>
                  ))}
                </div>
              )}
              {errors._form && (
                <p className="text-xs font-medium text-danger" role="alert">
                  {errors._form}
                </p>
              )}

              {payState === "idle" && (
                <div className="hidden lg:block">
                  <button type="submit" className={PRIMARY_BUTTON} disabled={stationBlockers.length > 0}>
                    <span>{ctaLabel}</span>
                    <span className="font-extrabold">{formatKES(total)}</span>
                  </button>
                  <p className="mt-2.5 text-center text-xs text-muted-foreground">
                    {method === "mpesa" ? "You'll confirm on your phone" : pickup ? "Pay when you collect" : "Pay when it arrives"}
                  </p>
                </div>
              )}
              {(payState === "working" || payState === "awaiting-provider") && (
                <div className="rounded-md bg-surface-2 p-3">
                  <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
                    <ButtonLoader className="size-4 text-[var(--brand)]" />
                    {payState === "working" ? "Creating your order…" : "Waiting for provider confirmation…"}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    {statusMessage ?? "Do not close this page - confirmation usually lands within a minute."}
                  </p>
                </div>
              )}
              {payState === "stale" && (
                <div className="rounded-md bg-warning-soft p-3">
                  <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
                    <AlertCircle className="size-4 text-warning" aria-hidden /> Still processing
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    {statusMessage} Your orders are saved - use the track link from your order history; it updates
                    the moment payment lands.
                  </p>
                  <Link href="/account/orders" className="mt-3 inline-flex">
                    <Button size="lg" variant="outline" className="rounded-lg">
                      View my orders
                    </Button>
                  </Link>
                </div>
              )}
              {payState === "failed" && (
                <div className="rounded-md border border-danger/30 bg-danger-soft p-3">
                  <p className="flex items-center gap-2 text-sm font-semibold text-danger">
                    <AlertCircle className="size-4" aria-hidden /> Order didn&apos;t go through
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    {statusMessage ?? "Nothing was charged."} Fix any highlighted fields, then try again.
                  </p>
                  <button
                    type="button"
                    className={cn(PRIMARY_BUTTON, "mt-3 justify-center")}
                    onClick={(event) => submitDelivery(event)}
                    disabled={submitting || stationBlockers.length > 0}
                  >
                    {method === "mpesa" ? "Try M-Pesa again" : "Try placing the order again"}
                  </button>
                </div>
              )}
            </section>
          </div>
        </form>
      </div>

      {/* Phone: the total and the pay action stay under the thumb. */}
      {payState === "idle" && (
        <div className="fixed inset-x-0 bottom-0 z-40 flex flex-col gap-2 border-t border-border bg-white px-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-3 lg:hidden">
          <button type="submit" form="checkout-form" disabled={stationBlockers.length > 0} className={PRIMARY_BUTTON}>
            <span>{ctaLabel}</span>
            <span className="font-extrabold">{formatKES(total)}</span>
          </button>
          <p className="text-center text-xs text-muted-foreground">
            {method === "mpesa" ? "You'll confirm on your phone" : pickup ? "Pay when you collect" : "Pay when it arrives"}
          </p>
        </div>
      )}

      {/* Payment overlay: status display only. Nothing here can mark an order paid. */}
      <AnimatePresence>
        {(payState === "working" || payState === "awaiting-provider") && (
          <PaymentOverlay
            pushSent={payState === "awaiting-provider"}
            phone={phone}
            amount={total}
            method={method}
            testMode={testMode}
            statusMessage={statusMessage}
            onSimulateApprove={simulateProviderApproval}
            onRecheck={recheckPayment}
            reduce={reduce}
            transition={transition}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

const CARD = "rounded-xl border border-border bg-white p-4 lg:p-5";

/** The step number in front of a checkout section title. */
function StepNumber({ n }: { n: number }) {
  return (
    <span
      aria-hidden
      className="flex size-6 shrink-0 items-center justify-center rounded-full bg-[var(--brand)] text-xs font-extrabold text-white"
    >
      {n}
    </span>
  );
}
const INPUT = "h-12 rounded-md text-[15px] shadow-none";
const CHECK_ROW = "flex cursor-pointer items-start gap-2.5 rounded-md border border-border bg-surface-2 p-3";
const PRIMARY_BUTTON =
  "flex h-14 w-full items-center justify-between gap-3 rounded-lg bg-[var(--brand)] px-[18px] text-base font-bold text-white shadow-accent transition-colors hover:bg-[var(--cta-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)] disabled:cursor-not-allowed disabled:opacity-60";
const PRIMARY_LINK =
  "flex h-14 w-full items-center justify-center rounded-lg bg-[var(--brand)] px-[18px] text-base font-bold text-white shadow-accent transition-colors hover:bg-[var(--cta-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)]";

/** Phone top bar: back to the cart and a centred title. The shared header takes over from `lg`. */
function CheckoutTopBar() {
  return (
    <div className="sticky top-0 z-30 flex items-center gap-2 border-b border-[#eef3fa] bg-white px-4 py-3 pt-[calc(0.75rem+env(safe-area-inset-top))] lg:hidden">
      <Link
        href="/cart"
        aria-label="Back to cart"
        className="flex size-11 shrink-0 items-center justify-center rounded-md text-foreground transition-colors hover:bg-surface-2"
      >
        <ChevronLeft className="size-5" aria-hidden />
      </Link>
      <h1 className="mr-[52px] flex-1 text-center text-[17px] font-extrabold tracking-tight text-foreground">Checkout</h1>
    </div>
  );
}

function PaymentOption({
  selected,
  onSelect,
  icon,
  title,
  subtitle,
  badge,
  tone,
}: {
  selected: boolean;
  onSelect: () => void;
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  badge?: string;
  tone: "success" | "brand";
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={cn(
        "flex min-h-[64px] w-full items-center gap-3 rounded-lg p-3.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)]",
        selected ? "border-2 border-[var(--brand)] bg-surface-2" : "border border-border bg-white hover:border-[var(--brand)]/40"
      )}
    >
      <span
        className={cn(
          "flex size-10 shrink-0 items-center justify-center rounded-md",
          tone === "success" ? "bg-success-soft text-success" : "bg-brand-soft text-[var(--brand)]"
        )}
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="text-[15px] font-bold text-foreground">{title}</span>
          {badge && (
            <span className="rounded-full bg-success-soft px-2 py-0.5 text-[11px] font-bold uppercase text-success">
              {badge}
            </span>
          )}
        </span>
        <span className="block truncate text-[12.5px] text-muted-foreground">{subtitle}</span>
      </span>
      <span
        className={cn(
          "flex size-[22px] shrink-0 items-center justify-center rounded-full border-2",
          selected ? "border-[var(--brand)]" : "border-muted-foreground/50"
        )}
        aria-hidden
      >
        <span className={cn("size-2.5 rounded-full", selected ? "bg-[var(--brand)]" : "bg-transparent")} />
      </span>
    </button>
  );
}

/**
 * Status display for an in-flight provider payment. Deliberately buttonless
 * (except an honestly-labelled dev-test hook): nothing on this screen can
 * mark an order paid - only a verified provider callback can.
 */
function PaymentOverlay({
  pushSent = false,
  phone,
  amount,
  method,
  testMode,
  statusMessage,
  onSimulateApprove,
  onRecheck,
  reduce,
  transition,
}: {
  /** True once the server has sent the M-Pesa prompt; before that the order is still being placed. */
  pushSent?: boolean;
  phone: string;
  amount: number;
  method: PaymentMethod;
  testMode?: boolean;
  statusMessage?: string | null;
  onSimulateApprove: () => void;
  onRecheck: () => void;
  reduce?: boolean;
  transition?: Transition;
}) {
  const r = reduce ?? false;
  const t = transition ?? { duration: 0.35, ease: [0.16, 1, 0.3, 1] };
  const overlayTransition: Transition = r ? { duration: 0 } : { duration: 0.2 };
  const panelTransition: Transition = r ? { duration: 0 } : t;
  const isMpesa = method === "mpesa";
  const [secondsLeft, setSecondsLeft] = useState(120);
  const [rechecking, setRechecking] = useState(false);

  // The two-minute window starts when the prompt is sent, not while the order is being placed.
  useEffect(() => {
    if (!pushSent) return;
    const id = window.setInterval(() => {
      setSecondsLeft((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [pushSent]);

  const recheck = async () => {
    setRechecking(true);
    try {
      await onRecheck();
    } finally {
      setRechecking(false);
    }
  };

  const progress = Math.max(0, Math.min(100, (secondsLeft / 120) * 100));
  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const ss = String(secondsLeft % 60).padStart(2, "0");

  const waitingOnPhone = isMpesa && pushSent;
  const title = !isMpesa ? "Placing your order" : pushSent ? "Confirm payment on your phone" : "Starting M-Pesa payment";
  const eyebrow = isMpesa ? "M-Pesa" : "Pay on delivery";

  return (
    <motion.div
      className="fixed inset-0 z-[80] flex items-center justify-center p-4"
      initial={r ? { opacity: 1 } : { opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={r ? { opacity: 0 } : { opacity: 0 }}
      transition={overlayTransition}
    >
      <div className="absolute inset-0 bg-ink/70 backdrop-blur-sm" aria-hidden />
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        aria-live="polite"
        className="relative w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-layered"
        initial={r ? { opacity: 1, y: 0, scale: 1 } : { opacity: 0, y: 24, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={r ? { opacity: 0, y: 0, scale: 1 } : { opacity: 0, y: 16 }}
        transition={panelTransition}
      >
        <div className="bg-foreground px-6 py-5 text-white">
          <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.18em] text-white/80">
            {isMpesa ? <Smartphone className="size-4" aria-hidden /> : <Banknote className="size-4" aria-hidden />}
            {eyebrow}
          </p>
          <p className="mt-2 font-display text-xl">{title}</p>
        </div>

        <div className="flex flex-col items-center px-6 py-8 text-center">
          {!waitingOnPhone ? (
            // Placing the order (and, for M-Pesa, asking the provider to send the prompt).
            <div className="flex flex-col items-center gap-3">
              <ButtonLoader className="size-10 text-[var(--brand)]" />
              <p className="text-sm text-muted-foreground">
                {isMpesa
                  ? `Placing your order, then sending an M-Pesa prompt for ${formatKES(amount)} to ${phone}.`
                  : "Sending your order to the station. Nothing is charged now."}
              </p>
              <p className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
                Do not close this window
              </p>
            </div>
          ) : (
            <div className="flex w-full flex-col items-center gap-3">
              <MpesaWait detail={`An M-Pesa prompt for ${formatKES(amount)} was sent to ${phone}.`} />
              <p className="text-sm text-muted-foreground">{statusMessage ?? "Waiting for M-Pesa to confirm…"}</p>

              <div className="mt-5 w-full rounded-2xl border border-border bg-surface-2/60 p-4">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Time remaining
                  </span>
                  <span className="font-mono text-sm tabular-nums text-foreground" aria-live="off">
                    {mm}:{ss}
                  </span>
                </div>
                <div
                  className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-border"
                  role="progressbar"
                  aria-label="Time remaining to confirm payment"
                  aria-valuemin={0}
                  aria-valuemax={120}
                  aria-valuenow={secondsLeft}
                >
                  <div
                    className="h-full rounded-full bg-[var(--brand)] transition-[width] duration-1000 ease-linear"
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                  {secondsLeft > 0
                    ? "Enter your M-Pesa PIN on your phone. Nothing is charged until you approve it."
                    : "We haven't heard back yet. Check the payment status - you won't be charged twice."}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="md"
                  className="mt-3 w-full"
                  onClick={recheck}
                  disabled={rechecking}
                >
                  {rechecking ? <ButtonLoader className="size-4" /> : <RefreshCcw className="size-4" aria-hidden />}
                  {rechecking ? "Checking…" : "Check payment status"}
                </Button>
              </div>
              {testMode && (
                <div className="mt-2 w-full rounded-xl border border-dashed border-warning/60 bg-warning/5 p-4">
                  <p className="text-[11px] font-bold uppercase tracking-widest text-warning">
                    Development mode - no real charge
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Live credentials are not configured. This button fires the server&apos;s test callback; production
                    builds never show it.
                  </p>
                  <Button size="lg" variant="secondary" className="mt-3 w-full" onClick={onSimulateApprove}>
                    <CheckCircle2 className="size-4" aria-hidden /> Simulate provider approval
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}
