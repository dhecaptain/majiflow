import { Ionicons } from "@expo/vector-icons";
import * as Location from "expo-location";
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
import { useCart } from "@/lib/cart";
import { formatKES } from "@/lib/format";
import {
  newAttemptId,
  placeOrder,
  rememberOrder,
  saveDetails,
  savedDetails,
  type SavedDetails,
} from "@/lib/orders";
import type { Fulfilment } from "@/lib/pricing";
import { useStations } from "@/lib/stations";
import { colors, radius, space, type } from "@/lib/theme";

const EMPTY: SavedDetails = { name: "", phone: "", estate: "", street: "", building: "", floor: "", notes: "" };

/** A Kenyan mobile the rider can call: 07…/01…, +254…/254…, or the bare 9 digits. */
const KENYAN_PHONE = /^(?:\+?254|0)?(?:7|1)\d{8}$/;
/** The server's name rule: letters (any script), apostrophes, dots, hyphens, spaces. */
const NAME = /^[\p{L}\p{M}'’.\- ]{2,80}$/u;
const cleanPhone = (v: string) => v.replace(/[\s()\-.]/g, "");

type Pin = { lat: number; lng: number; accuracy?: number; at: string };

/** Server field errors that mean the cart no longer matches the menu. */
const STALE_FIELDS = ["items", "subtotal", "deliveryFee", "deposit", "total"];

export default function CheckoutScreen() {
  const insets = useSafeAreaInsets();
  const cart = useCart();
  const { reload: reloadStations } = useStations();
  const station = cart.station;

  const [details, setDetails] = useState<SavedDetails>(EMPTY);
  const [fulfilment, setFulfilment] = useState<Fulfilment>("delivery");
  const [pin, setPin] = useState<Pin | null>(null);
  const [pinning, setPinning] = useState(false);
  const [smsUpdates, setSmsUpdates] = useState(true);
  const [remember, setRemember] = useState(true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [placing, setPlacing] = useState(false);
  const attemptId = useRef(newAttemptId());
  const scroll = useRef<ScrollViewInstance>(null);

  useEffect(() => {
    savedDetails().then((saved) => saved && setDetails({ ...EMPTY, ...saved }));
  }, []);

  const set = (key: keyof SavedDetails) => (value: string) => {
    setDetails((d) => ({ ...d, [key]: value }));
    setErrors((e) => (e[key] ? { ...e, [key]: "" } : e));
  };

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
    setPinning(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        setErrors((e) => ({ ...e, estate: "Location is off. Type your estate instead." }));
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      setPin({
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracy: pos.coords.accuracy ?? undefined,
        at: new Date(pos.timestamp).toISOString(),
      });
      setErrors((e) => ({ ...e, estate: "" }));
    } catch {
      setErrors((e) => ({ ...e, estate: "Couldn't get your location. Type your estate instead." }));
    } finally {
      setPinning(false);
    }
  };

  const validate = () => {
    const next: Record<string, string> = {};
    if (!NAME.test(details.name.trim())) next.name = "Enter your full name.";
    if (!KENYAN_PHONE.test(cleanPhone(details.phone))) next.phone = "Use a Kenyan number, e.g. 0712 345 678.";
    if (fulfilment === "delivery" && !details.estate.trim() && !pin)
      next.estate = "Tell us your estate or area, or use your location.";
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
    setPlacing(true);
    const result = await placeOrder({
      attemptId: attemptId.current,
      station: { id: station.id, name: station.name },
      lines: cart.lines,
      totals,
      fulfilment,
      details: { ...details, phone: cleanPhone(details.phone) },
      pin: fulfilment === "delivery" ? pin : null,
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
        setFormError(f.businessId ?? f.payment ?? result.error);
      }
      scroll.current?.scrollTo({ y: 0, animated: true });
      return;
    }

    await rememberOrder(result.order);
    if (remember) await saveDetails({ ...details, phone: cleanPhone(details.phone) });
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
              <Pressable onPress={usePin} style={styles.pinButton} accessibilityRole="button">
                {pinning ? (
                  <ActivityIndicator color={colors.brand} />
                ) : (
                  <Ionicons name={pin ? "checkmark-circle" : "locate"} size={20} color={pin ? colors.success : colors.brand} />
                )}
                <Text style={[type.bodyStrong, { color: pin ? colors.success : colors.brand, flex: 1 }]}>
                  {pin ? "Your location is pinned for the rider" : "Use my current location"}
                </Text>
                {pin && <Text style={[type.small, { color: colors.brand }]}>Update</Text>}
              </Pressable>
              <Field label={pin ? "Estate / area" : "Estate / area *"} value={details.estate} onChangeText={set("estate")} placeholder="e.g. Nyali, South B" error={errors.estate} />
              <Field label="Street / road" value={details.street} onChangeText={set("street")} placeholder="e.g. Links Road" />
              <View style={{ flexDirection: "row", gap: space.md }}>
                <View style={{ flex: 1 }}>
                  <Field label="Building" value={details.building} onChangeText={set("building")} placeholder="e.g. Singa Court" />
                </View>
                <View style={{ flex: 1 }}>
                  <Field label="Floor / unit" value={details.floor} onChangeText={set("floor")} placeholder="e.g. 3rd, B12" />
                </View>
              </View>
              <Field
                label="Directions for the rider"
                value={details.notes}
                onChangeText={set("notes")}
                placeholder="Gate colour, landmark, call on arrival…"
                multiline
              />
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
            !open && { backgroundColor: colors.pinClosed },
          ]}
          accessibilityRole="button"
          accessibilityState={{ busy: placing, disabled: placing }}
        >
          {placing ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <>
              <Text style={[styles.buttonText, { flex: 1 }]}>{open ? "Place order" : "Station closed"}</Text>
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
