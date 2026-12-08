import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  type ScrollViewInstance,
  type TextInputProps,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Stepper } from "@/components/stepper";
import { fetchAddresses, isPinned, saveAddress, type PinnedAddress } from "@/lib/addresses";
import { useCart } from "@/lib/cart";
import { deliversTo, distanceKm, formatDistance, formatKES, reachKm, stationDistanceKm } from "@/lib/format";
import { useLocation } from "@/lib/location";
import {
  newAttemptId,
  placeOrder,
  rememberOrder,
  saveDetails,
  savedDetails,
  type SavedDetails,
} from "@/lib/orders";
import type { Fulfilment } from "@/lib/pricing";
import { useSession } from "@/lib/session";
import { useStations } from "@/lib/stations";
import { colors, radius, space, type } from "@/lib/theme";

const EMPTY: SavedDetails = { name: "", phone: "", estate: "", street: "", building: "", floor: "", notes: "" };

/** A Kenyan mobile the rider can call: 07…/01…, +254…/254…, or the bare 9 digits. */
const KENYAN_PHONE = /^(?:\+?254|0)?(?:7|1)\d{8}$/;
/** The server's name rule: letters (any script), apostrophes, dots, hyphens, spaces. */
const NAME = /^[\p{L}\p{M}'’.\- ]{2,80}$/u;
const cleanPhone = (v: string) => v.replace(/[\s()\-.]/g, "");

/** Address fields filled from the destination (current location or a saved address) until typed in. */
const FROM_LOCATION = ["estate", "street", "building", "floor", "notes"] as const;
type LocatedField = (typeof FROM_LOCATION)[number];

/** Standing this close to a saved address means delivering there: its floor and directions apply. */
const AT_SAVED_ADDRESS_KM = 0.15;
const SAVE_LABELS = ["Home", "Work", "Other"] as const;

/** Server field errors that mean the cart no longer matches the menu. */
const STALE_FIELDS = ["items", "subtotal", "deliveryFee", "deposit", "total"];

export default function CheckoutScreen() {
  const insets = useSafeAreaInsets();
  const cart = useCart();
  const { reload: reloadStations } = useStations();
  const station = cart.station;

  const [details, setDetails] = useState<SavedDetails>(EMPTY);
  const [fulfilment, setFulfilment] = useState<Fulfilment>("delivery");
  const { fix: pin, place, status: locStatus, locate, openSettings } = useLocation();
  const pinning = locStatus === "checking" || locStatus === "locating";
  /** Fields typed in this checkout; the rest follow the customer's location. */
  const [typed, setTyped] = useState<Partial<Record<LocatedField, true>>>({});
  const [smsUpdates, setSmsUpdates] = useState(true);
  const [remember, setRemember] = useState(true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [placing, setPlacing] = useState(false);
  const attemptId = useRef(newAttemptId());
  const scroll = useRef<ScrollViewInstance>(null);

  const { user } = useSession();

  /** The account's addresses that have a map pin (signed in only). */
  const [addresses, setAddresses] = useState<PinnedAddress[]>([]);
  /** null: decide for me (a saved address I'm standing at, else here); "here": my location; else an address id. */
  const [chosenId, setChosenId] = useState<string | null>(null);
  /** null: default (save when the account has no address yet). */
  const [saveChoice, setSaveChoice] = useState<boolean | null>(null);
  const [saveLabel, setSaveLabel] = useState<string>("Home");

  useEffect(() => {
    if (!user) return;
    const ac = new AbortController();
    fetchAddresses(ac.signal)
      .then((r) => r.ok && setAddresses(r.addresses.filter(isPinned)))
      .catch(() => undefined);
    return () => ac.abort();
  }, [user]);

  const visibleAddresses = user ? addresses : [];
  const nearby = pin
    ? visibleAddresses
        .map((a) => ({ a, km: distanceKm({ latitude: a.lat, longitude: a.lng }, { latitude: pin.lat, longitude: pin.lng }) }))
        .filter((x) => x.km <= AT_SAVED_ADDRESS_KM)
        .sort((x, y) => x.km - y.km)[0]?.a
    : undefined;
  const chosen: PinnedAddress | null =
    chosenId === null ? (nearby ?? null) : chosenId === "here" ? null : (visibleAddresses.find((a) => a.id === chosenId) ?? null);
  /** Where the rider goes, and what the delivery-area check measures. */
  const destination = chosen
    ? { lat: chosen.lat, lng: chosen.lng, accuracy: chosen.accuracy, at: chosen.locationAt ?? new Date().toISOString() }
    : pin;
  const saveToAccount = Boolean(user) && !chosen && (saveChoice ?? visibleAddresses.length === 0);

  const choose = (id: string) => {
    setChosenId(id);
    // The new destination fills the address fields again.
    setTyped({});
    setErrors((e) => ({ ...e, pin: "", estate: "" }));
  };

  useEffect(() => {
    savedDetails().then((saved) =>
      // Saved details win; a signed-in customer's name and number fill the gaps.
      setDetails((d) => {
        const next = saved ? { ...EMPTY, ...saved } : d;
        return {
          ...next,
          name: next.name || user?.name || "",
          phone: next.phone || user?.phone || "",
        };
      })
    );
  }, [user]);

  const set = (key: keyof SavedDetails) => (value: string) => {
    setDetails((d) => ({ ...d, [key]: value }));
    if ((FROM_LOCATION as readonly string[]).includes(key)) setTyped((t) => ({ ...t, [key]: true }));
    setErrors((e) => (e[key] ? { ...e, [key]: "" } : e));
  };

  /**
   * The destination's address beats one saved on this phone from an earlier
   * order, until the customer types in the field themselves.
   */
  const fromPlace: Record<LocatedField, string | undefined> = chosen
    ? { estate: chosen.estate, street: chosen.street, building: chosen.building, floor: chosen.floor, notes: chosen.notes }
    : { estate: place?.estate || place?.area, street: place?.street, building: place?.building, floor: undefined, notes: undefined };
  const effective: SavedDetails = { ...details };
  for (const key of FROM_LOCATION) {
    if (!typed[key] && fromPlace[key]) effective[key] = fromPlace[key]!;
  }

  if (!station || cart.lines.length === 0) {
    return (
      <View style={[styles.screen, styles.center, { paddingTop: insets.top }]}>
        <Header />
        <Ionicons name="bag-outline" size={40} color={colors.muted} />
        <Text style={[type.heading, { marginTop: space.md }]}>Your cart is empty</Text>
        <Text style={[type.small, { marginTop: 4, textAlign: "center" }]}>
          {cart.staleCount > 0 ? "Items you added are no longer on the menu." : "Add water from a station to order."}
        </Text>
        <Pressable onPress={() => router.replace("/")} style={[styles.button, { marginTop: space.xl, alignSelf: "stretch", marginHorizontal: space.xl }]}>
          <Text style={styles.buttonText}>Find a station</Text>
        </Pressable>
      </View>
    );
  }

  const totals = cart.totalsFor(fulfilment);
  const open = station.availability.state === "open";

  const usePin = async () => {
    setErrors((e) => ({ ...e, pin: "" }));
    if (locStatus === "blocked") return openSettings();
    const next = await locate();
    if (!next) setErrors((e) => ({ ...e, pin: "We couldn't get your location. Check that location is on and try again." }));
  };

  // A pinned point outside the station's delivery area: refuse here, as the server would.
  const outOfReach = fulfilment === "delivery" && destination !== null && !deliversTo(station, destination);

  const validate = () => {
    const next: Record<string, string> = {};
    if (!NAME.test(details.name.trim())) next.name = "Enter your full name.";
    if (!KENYAN_PHONE.test(cleanPhone(details.phone))) next.phone = "Use a Kenyan number, e.g. 0712 345 678.";
    // The rider needs a point to find, and the server needs it to check the delivery area.
    if (fulfilment === "delivery" && !destination) next.pin = "Turn on your location so the rider can find you.";
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const submit = async () => {
    setFormError(null);
    if (!open) {
      setFormError("This station is closed right now, so it can't take your order.");
      return;
    }
    if (!validate()) {
      scroll.current?.scrollTo({ y: 0, animated: true });
      return;
    }
    if (outOfReach && destination) {
      setFormError(
        `${station.name} doesn't deliver to ${chosen ? `your saved address (${chosen.label})` : "your location"}: it's ${formatDistance(stationDistanceKm(station, destination))} away and delivers within ${reachKm(station)} km. Choose a station near you, or pick up instead.`
      );
      scroll.current?.scrollTo({ y: 0, animated: true });
      return;
    }
    setPlacing(true);
    const result = await placeOrder({
      attemptId: attemptId.current,
      station: { id: station.id, name: station.name },
      lines: cart.lines,
      totals,
      fulfilment,
      details: { ...effective, phone: cleanPhone(details.phone) },
      city: chosen ? chosen.city : place?.city,
      pin: fulfilment === "delivery" ? destination : null,
      smsUpdates,
    });
    setPlacing(false);

    if (!result.ok) {
      const f = result.fields;
      setErrors({
        name: f.customerName ?? "",
        phone: f.customerPhone ?? f.phone ?? "",
        estate: f.estate ?? f.address ?? "",
      });
      const stale = STALE_FIELDS.find((k) => f[k]);
      if (stale) {
        reloadStations();
        setFormError(`${f[stale]} We've refreshed the menu; check your cart and try again.`);
      } else {
        setFormError(f.deliveryArea ?? f.businessId ?? f.payment ?? result.error);
      }
      scroll.current?.scrollTo({ y: 0, animated: true });
      return;
    }

    await rememberOrder(result.order);
    if (fulfilment === "delivery" && saveToAccount && pin) {
      // Best effort: the order is placed either way.
      await saveAddress({
        label: saveLabel,
        estate: effective.estate.trim(),
        street: effective.street.trim() || undefined,
        building: effective.building.trim() || undefined,
        floor: effective.floor.trim() || undefined,
        city: place?.city,
        notes: effective.notes.trim() || undefined,
        phone: cleanPhone(details.phone),
        lat: pin.lat,
        lng: pin.lng,
        accuracy: pin.accuracy,
        locationAt: pin.at,
      });
    }
    if (remember) await saveDetails({ ...effective, phone: cleanPhone(details.phone) });
    cart.clear();
    attemptId.current = newAttemptId();
    router.replace({ pathname: "/order/[id]", params: { id: result.order.id } });
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <Header />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView
          ref={scroll}
          contentContainerStyle={{ padding: space.lg, paddingBottom: 140 + insets.bottom, gap: space.lg }}
          keyboardShouldPersistTaps="handled"
        >
          {formError && (
            <View style={styles.errorBanner} accessibilityRole="alert">
              <Ionicons name="alert-circle" size={18} color={colors.danger} />
              <Text style={[type.small, { color: colors.danger, flex: 1, fontWeight: "700" }]}>{formError}</Text>
            </View>
          )}

          {/* Order */}
          <View style={styles.card}>
            <Text style={type.heading}>{station.name}</Text>
            {cart.staleCount > 0 && (
              <Text style={[type.small, { color: colors.warning, marginTop: 4 }]}>
                {cart.staleCount === 1 ? "One item was" : `${cart.staleCount} items were`} removed: no longer on the menu.
              </Text>
            )}
            {cart.lines.map((l) => (
              <View key={l.key} style={styles.line}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={type.bodyStrong} numberOfLines={2}>
                    {l.product.name}
                  </Text>
                  {l.optionLabel && <Text style={type.small}>{l.optionLabel}</Text>}
                  <Text style={type.small}>
                    {formatKES(l.unitPrice * l.quantity)}
                    {l.deposit ? ` + ${formatKES(l.deposit * l.quantity)} deposit` : ""}
                  </Text>
                </View>
                <Stepper
                  value={l.quantity}
                  onChange={(q) => cart.setQuantity(l.productId, l.optionId, q)}
                  label={l.product.name}
                />
              </View>
            ))}
          </View>

          {/* Delivery or pickup */}
          <View style={styles.segment} accessibilityRole="radiogroup">
            {(["delivery", "pickup"] as const).map((f) => {
              const active = fulfilment === f;
              return (
                <Pressable
                  key={f}
                  onPress={() => setFulfilment(f)}
                  style={[styles.segmentItem, active && styles.segmentActive]}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: active }}
                >
                  <Text style={[styles.segmentText, active && { color: colors.ink }]}>
                    {f === "delivery" ? "Delivery" : "Pick up"}
                  </Text>
                  <Text style={[type.tiny, { fontWeight: "600" }]}>
                    {f === "delivery"
                      ? totals.deliveryFee === 0 && fulfilment === "delivery"
                        ? "Free"
                        : formatKES(station.deliveryFee)
                      : "No fee"}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {fulfilment === "delivery" ? (
            <View style={styles.card}>
              <Text style={type.heading}>Where to?</Text>
              {visibleAddresses.length > 0 && (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} style={{ marginHorizontal: -space.lg }}>
                  {[{ id: "here", label: "Current location", icon: "navigate" as const }, ...visibleAddresses.map((a) => ({ id: a.id, label: a.label, icon: labelIcon(a.label) }))].map((c) => {
                    const on = c.id === "here" ? !chosen : chosen?.id === c.id;
                    return (
                      <Pressable
                        key={c.id}
                        onPress={() => choose(c.id)}
                        style={[styles.chip, on && styles.chipOn]}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: on }}
                      >
                        <Ionicons name={c.icon} size={14} color={on ? "#fff" : colors.brand} />
                        <Text style={[styles.chipText, on && { color: "#fff" }]} numberOfLines={1}>
                          {c.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              )}
              {chosen ? (
                <View style={[styles.pinButton, outOfReach && { backgroundColor: colors.dangerSoft }]}>
                  <Ionicons name={outOfReach ? "alert-circle" : labelIcon(chosen.label)} size={20} color={outOfReach ? colors.danger : colors.success} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[type.bodyStrong, { color: outOfReach ? colors.danger : colors.success }]}>
                      {outOfReach ? "Outside this station's delivery area" : `Delivering to ${chosen.label}`}
                    </Text>
                    <Text style={type.small} numberOfLines={1}>
                      {[chosen.street, chosen.estate, chosen.city].filter(Boolean).join(", ")}
                    </Text>
                  </View>
                </View>
              ) : (
              <Pressable
                onPress={usePin}
                style={[styles.pinButton, errors.pin ? { borderColor: colors.danger, borderWidth: 1 } : null, outOfReach && { backgroundColor: colors.dangerSoft }]}
                accessibilityRole="button"
              >
                {pinning ? (
                  <ActivityIndicator color={colors.brand} />
                ) : (
                  <Ionicons
                    name={pin ? (outOfReach ? "alert-circle" : "location") : "locate"}
                    size={20}
                    color={pin ? (outOfReach ? colors.danger : colors.success) : colors.brand}
                  />
                )}
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[type.bodyStrong, { color: pin ? (outOfReach ? colors.danger : colors.success) : colors.brand }]}>
                    {pinning
                      ? "Finding you…"
                      : pin
                        ? outOfReach
                          ? "Outside this station's delivery area"
                          : "Delivering to your current location"
                        : locStatus === "blocked"
                          ? "Allow location in Settings"
                          : "Use my current location"}
                  </Text>
                  {pin && place && (
                    <Text style={type.small} numberOfLines={1}>
                      {[place.street, place.estate || place.area, place.city].filter(Boolean).join(", ")}
                    </Text>
                  )}
                </View>
                {pin && !pinning && <Text style={[type.small, { color: colors.brand, fontWeight: "700" }]}>Update</Text>}
              </Pressable>
              )}
              {errors.pin ? <Text style={[type.small, { color: colors.danger, marginTop: 4 }]}>{errors.pin}</Text> : null}
              <Field label="Estate / area" value={effective.estate} onChangeText={set("estate")} placeholder="e.g. Nyali, South B" error={errors.estate} />
              <Field label="Street / road" value={effective.street} onChangeText={set("street")} placeholder="e.g. Links Road" />
              <View style={{ flexDirection: "row", gap: space.md }}>
                <View style={{ flex: 1 }}>
                  <Field label="Building" value={effective.building} onChangeText={set("building")} placeholder="e.g. Singa Court" />
                </View>
                <View style={{ flex: 1 }}>
                  <Field label="Floor / unit" value={effective.floor} onChangeText={set("floor")} placeholder="e.g. 3rd, B12" />
                </View>
              </View>
              <Field
                label="Directions for the rider"
                value={effective.notes}
                onChangeText={set("notes")}
                placeholder="Gate colour, landmark, call on arrival…"
                multiline
              />
              {user && !chosen && (
                <>
                  <ToggleRow
                    label="Save to my account"
                    detail="Pick this address next time, on any phone."
                    value={saveToAccount}
                    onChange={setSaveChoice}
                  />
                  {saveToAccount && (
                    <View style={[styles.chips, { paddingHorizontal: 0 }]}>
                      {SAVE_LABELS.map((l) => (
                        <Pressable
                          key={l}
                          onPress={() => setSaveLabel(l)}
                          style={[styles.chip, saveLabel === l && styles.chipOn]}
                          accessibilityRole="radio"
                          accessibilityState={{ selected: saveLabel === l }}
                        >
                          <Ionicons name={labelIcon(l)} size={14} color={saveLabel === l ? "#fff" : colors.brand} />
                          <Text style={[styles.chipText, saveLabel === l && { color: "#fff" }]}>{l}</Text>
                        </Pressable>
                      ))}
                    </View>
                  )}
                </>
              )}
            </View>
          ) : (
            <View style={styles.card}>
              <Text style={type.heading}>Pick up at the station</Text>
              <Text style={[type.small, { marginTop: 4 }]}>
                {station.name}, {station.city}. Show your order number at the counter.
              </Text>
            </View>
          )}

          <View style={styles.card}>
            <Text style={type.heading}>Your details</Text>
            <Field label="Full name *" value={details.name} onChangeText={set("name")} placeholder="e.g. Amina Otieno" autoComplete="name" error={errors.name} />
            <Field
              label="Phone *"
              value={details.phone}
              onChangeText={set("phone")}
              placeholder="07XX XXX XXX"
              keyboardType="phone-pad"
              autoComplete="tel"
              error={errors.phone}
            />
            <ToggleRow label="Text me order updates" detail="Accepted, on the way, delivered." value={smsUpdates} onChange={setSmsUpdates} />
            <ToggleRow label="Save my details on this phone" detail="Name, phone and address, for next time." value={remember} onChange={setRemember} />
          </View>

          <View style={styles.card}>
            <Text style={type.heading}>Payment</Text>
            <View style={styles.payRow}>
              <Ionicons name="cash-outline" size={22} color={colors.brand} />
              <View style={{ flex: 1 }}>
                <Text style={type.bodyStrong}>Pay when it arrives</Text>
                <Text style={type.small}>Cash or M-Pesa to the rider{fulfilment === "pickup" ? " or at the counter" : ""}.</Text>
              </View>
              <Ionicons name="checkmark-circle" size={22} color={colors.brand} />
            </View>
          </View>

          <View style={styles.card}>
            <Row label="Items" value={formatKES(totals.subtotal)} />
            {fulfilment === "delivery" && (
              <Row label="Delivery" value={totals.deliveryFee === 0 ? "Free" : formatKES(totals.deliveryFee)} />
            )}
            {totals.deposit > 0 && <Row label="Refundable deposit" value={formatKES(totals.deposit)} />}
            <View style={styles.totalRow}>
              <Text style={type.heading}>Total</Text>
              <Text style={type.heading}>{formatKES(totals.total)}</Text>
            </View>
            {fulfilment === "delivery" && station.freeDeliveryAbove > 0 && totals.deliveryFee > 0 && (
              <Text style={[type.small, { color: colors.success, marginTop: 4 }]}>
                Add {formatKES(station.freeDeliveryAbove - totals.subtotal)} more for free delivery.
              </Text>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <View style={[styles.bar, { paddingBottom: insets.bottom + space.md }]}>
        <Pressable
          onPress={submit}
          disabled={placing}
          style={({ pressed }) => [
            styles.button,
            styles.placeButton,
            (pressed || placing) && { backgroundColor: colors.brandDeep },
            (!open || outOfReach) && { backgroundColor: colors.pinClosed },
          ]}
          accessibilityRole="button"
          accessibilityState={{ busy: placing, disabled: placing }}
        >
          {placing ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <>
              <Text style={[styles.buttonText, { flex: 1 }]}>{!open ? "Station closed" : outOfReach ? "Outside delivery area" : "Place order"}</Text>
              <Text style={styles.buttonText}>{formatKES(totals.total)}</Text>
            </>
          )}
        </Pressable>
      </View>
    </View>
  );
}

function Header() {
  return (
    <View style={styles.header}>
      <Pressable
        onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
        hitSlop={10}
        style={styles.headerBack}
        accessibilityRole="button"
        accessibilityLabel="Back"
      >
        <Ionicons name="chevron-back" size={24} color={colors.ink} />
      </Pressable>
      <Text style={type.heading}>Checkout</Text>
      <View style={{ width: 40 }} />
    </View>
  );
}

function Field({ label, error, style, ...props }: TextInputProps & { label: string; error?: string }) {
  return (
    <View style={{ marginTop: space.md }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        placeholderTextColor={colors.muted}
        style={[styles.input, props.multiline && { height: 84, textAlignVertical: "top", paddingTop: 12 }, error ? { borderColor: colors.danger } : null, style]}
        accessibilityLabel={label.replace(" *", "")}
        {...props}
      />
      {error ? <Text style={[type.small, { color: colors.danger, marginTop: 4 }]}>{error}</Text> : null}
    </View>
  );
}

function labelIcon(label: string): "home" | "briefcase" | "bookmark" {
  const l = label.trim().toLowerCase();
  return l === "home" ? "home" : l === "work" || l === "office" ? "briefcase" : "bookmark";
}

function ToggleRow({ label, detail, value, onChange }: { label: string; detail: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={styles.toggleRow}>
      <View style={{ flex: 1 }}>
        <Text style={type.bodyStrong}>{label}</Text>
        <Text style={type.small}>{detail}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ true: colors.brand, false: colors.border }}
        thumbColor="#fff"
        accessibilityLabel={label}
      />
    </View>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={type.small}>{label}</Text>
      <Text style={[type.body, { fontWeight: "700" }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.surface2 },
  center: { alignItems: "center", justifyContent: "center" },
  header: {
    position: "relative",
    height: 52,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: space.sm,
    backgroundColor: colors.surface2,
    alignSelf: "stretch",
  },
  headerBack: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: space.lg },
  errorBanner: {
    flexDirection: "row",
    gap: space.sm,
    alignItems: "flex-start",
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.dangerSoft,
  },
  line: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    paddingTop: space.md,
    marginTop: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  segment: { flexDirection: "row", padding: 4, borderRadius: radius.md, backgroundColor: colors.surface3 },
  segmentItem: { flex: 1, alignItems: "center", paddingVertical: 10, borderRadius: radius.sm },
  segmentActive: {
    backgroundColor: colors.surface,
    shadowColor: colors.ink,
    shadowOpacity: 0.08,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  segmentText: { fontSize: 15, fontWeight: "800", color: colors.muted },
  pinButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    marginTop: space.md,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.brandSoft,
  },
  label: { fontSize: 13, fontWeight: "700", color: colors.ink, marginBottom: 6 },
  input: {
    height: 50,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    fontSize: 16,
    color: colors.ink,
    backgroundColor: colors.surface,
  },
  chips: { flexDirection: "row", gap: space.sm, paddingHorizontal: space.lg, marginTop: space.md },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 34,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    maxWidth: 180,
  },
  chipOn: { backgroundColor: colors.brand, borderColor: colors.brand },
  chipText: { fontSize: 13, fontWeight: "700", color: colors.brand },
  toggleRow: { flexDirection: "row", alignItems: "center", gap: space.md, marginTop: space.lg },
  payRow: { flexDirection: "row", alignItems: "center", gap: space.md, marginTop: space.md },
  row: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 4 },
  totalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: space.sm,
    paddingTop: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  bar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  button: { height: 54, borderRadius: radius.md, backgroundColor: colors.brand, alignItems: "center", justifyContent: "center" },
  placeButton: { flexDirection: "row", paddingHorizontal: space.lg },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "800" },
});
