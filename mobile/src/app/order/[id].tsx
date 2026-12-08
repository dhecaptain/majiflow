import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { formatKES } from "@/lib/format";
import { useReorder } from "@/lib/reorder";
import { ACTIVE, fetchOrder, rememberOrder, STATUS_TEXT, type Order, type OrderStatus } from "@/lib/orders";
import { colors, radius, space, type } from "@/lib/theme";

const POLL_MS = 10_000;

/** The happy path, in order. Rejected and cancelled orders leave it. */
const STEPS: { status: OrderStatus; label: string }[] = [
  { status: "pending", label: "Placed" },
  { status: "accepted", label: "Accepted" },
  { status: "preparing", label: "Preparing" },
  { status: "out_for_delivery", label: "On the way" },
  { status: "delivered", label: "Delivered" },
];

function stepIndex(status: OrderStatus) {
  if (status === "rider_assigned") return 3; // shown as part of "on the way"
  return STEPS.findIndex((s) => s.status === status);
}

export default function OrderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const [order, setOrder] = useState<Order | null>(null);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const reorder = useReorder();

  const load = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const next = await fetchOrder(id, signal);
        if (!next) {
          setMissing(true);
          return;
        }
        setOrder(next);
        setError(null);
        void rememberOrder(next);
      } catch (e) {
        if ((e as Error).name !== "AbortError") setError("Couldn't refresh. Pull down to try again.");
      }
    },
    [id]
  );

  const active = order ? ACTIVE.includes(order.status) : true;

  // Fetch now, then every few seconds while the order is still moving.
  useEffect(() => {
    const ac = new AbortController();
    const first = setTimeout(() => void load(ac.signal), 0);
    const timer = active ? setInterval(() => void load(ac.signal), POLL_MS) : undefined;
    return () => {
      clearTimeout(first);
      if (timer) clearInterval(timer);
      ac.abort();
    };
  }, [load, active]);

  const header = (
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
      <Text style={type.heading}>{order ? order.orderNumber : "Your order"}</Text>
      <View style={{ width: 40 }} />
    </View>
  );

  if (!order) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top }]}>
        {header}
        <View style={styles.center}>
          {missing ? (
            <>
              <Text style={type.heading}>Order not found</Text>
              <Text style={[type.small, { marginTop: 4 }]}>It may have been removed.</Text>
            </>
          ) : error ? (
            <Text style={type.small}>{error}</Text>
          ) : (
            <ActivityIndicator color={colors.brand} />
          )}
        </View>
      </View>
    );
  }

  const closed = order.status === "rejected" || order.status === "cancelled";
  const current = stepIndex(order.status);
  const text = STATUS_TEXT[order.status];
  const pickup = order.fulfilment === "pickup";

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      {header}
      <ScrollView
        contentContainerStyle={{ padding: space.lg, paddingBottom: insets.bottom + space.xxl, gap: space.lg }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
            tintColor={colors.brand}
          />
        }
      >
        <View style={[styles.hero, closed && { backgroundColor: colors.dangerSoft }]}>
          <Text style={[type.title, closed && { color: colors.danger }]}>
            {pickup && order.status === "out_for_delivery" ? "Ready to collect" : text.title}
          </Text>
          <Text style={[type.small, { color: colors.ink, marginTop: 4 }]}>
            {order.closedReason && closed ? order.closedReason : text.detail}
          </Text>
          {order.eta && active && <Text style={[type.bodyStrong, { marginTop: space.sm }]}>Arriving in {order.eta.replace(/^≈\s*/, "about ")}</Text>}
          {order.rider?.name && active && (
            <Text style={[type.small, { color: colors.ink, marginTop: 4 }]}>Rider: {order.rider.name}</Text>
          )}
        </View>

        {!closed && (
          <View style={styles.card} accessibilityLabel={`Progress: ${text.title}`}>
            {STEPS.map((s, i) => {
              const done = i <= current;
              const now = i === current;
              return (
                <View key={s.status} style={styles.step}>
                  <View style={styles.stepRail}>
                    <View style={[styles.dot, done && styles.dotDone, now && styles.dotNow]}>
                      {done && !now && <Ionicons name="checkmark" size={12} color="#fff" />}
                    </View>
                    {i < STEPS.length - 1 && <View style={[styles.rail, i < current && styles.railDone]} />}
                  </View>
                  <Text style={[type.body, { color: done ? colors.ink : colors.muted, fontWeight: now ? "800" : "600" }]}>
                    {pickup && s.status === "out_for_delivery" ? "Ready to collect" : pickup && s.status === "delivered" ? "Collected" : s.label}
                  </Text>
                </View>
              );
            })}
            {active && <Text style={[type.tiny, { marginTop: space.sm }]}>Updates every few seconds. Pull down to refresh.</Text>}
          </View>
        )}

        <View style={styles.card}>
          <Text style={type.heading}>{order.businessName}</Text>
          {order.items.map((item, i) => (
            <View key={`${item.productId}-${i}`} style={styles.row}>
              <Text style={[type.body, { flex: 1 }]}>
                {item.quantity} × {item.name}
                {item.optionLabel ? ` (${item.optionLabel})` : ""}
              </Text>
              <Text style={type.body}>{formatKES(item.unitPrice * item.quantity)}</Text>
            </View>
          ))}
          <View style={styles.divider} />
          {!pickup && (
            <View style={styles.row}>
              <Text style={type.small}>Delivery</Text>
              <Text style={type.small}>{order.deliveryFee ? formatKES(order.deliveryFee) : "Free"}</Text>
            </View>
          )}
          {order.deposit ? (
            <View style={styles.row}>
              <Text style={type.small}>Refundable deposit</Text>
              <Text style={type.small}>{formatKES(order.deposit)}</Text>
            </View>
          ) : null}
          <View style={styles.row}>
            <Text style={type.heading}>Total</Text>
            <Text style={type.heading}>{formatKES(order.total)}</Text>
          </View>
          <Text style={[type.small, { marginTop: space.sm }]}>
            {order.payment === "cod" ? "Pay when it arrives: cash or M-Pesa to the rider." : "Paid with M-Pesa."}
          </Text>
        </View>

        <View style={styles.card}>
          <Text style={type.heading}>{pickup ? "Pick up at" : "Delivering to"}</Text>
          <Text style={[type.body, { marginTop: 4 }]}>
            {[order.address.estate, order.address.city].filter(Boolean).join(", ")}
          </Text>
        </View>

        {!active && order.items.length > 0 && (
          <Pressable onPress={() => reorder(order)} style={styles.primary} accessibilityRole="button">
            <Ionicons name="refresh" size={18} color="#fff" />
            <Text style={styles.primaryText}>Order again</Text>
          </Pressable>
        )}

        <Pressable onPress={() => router.replace("/")} style={styles.secondary} accessibilityRole="button">
          <Text style={[type.bodyStrong, { color: colors.brand }]}>Back to stations</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.surface2 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: space.xl },
  header: {
    height: 52,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: space.sm,
  },
  headerBack: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  hero: { borderRadius: radius.lg, padding: space.lg, backgroundColor: colors.brandSoft },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: space.lg },
  step: { flexDirection: "row", alignItems: "flex-start", gap: space.md, minHeight: 40 },
  stepRail: { alignItems: "center", width: 20 },
  dot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  dotDone: { backgroundColor: colors.brand, borderColor: colors.brand },
  dotNow: { backgroundColor: colors.surface, borderColor: colors.brand, borderWidth: 6 },
  rail: { width: 2, flex: 1, minHeight: 18, backgroundColor: colors.border },
  railDone: { backgroundColor: colors.brand },
  row: { flexDirection: "row", justifyContent: "space-between", gap: space.md, marginTop: space.sm },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginTop: space.md },
  primary: {
    height: 52,
    borderRadius: radius.md,
    backgroundColor: colors.brand,
    flexDirection: "row",
    gap: space.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryText: { color: "#fff", fontSize: 16, fontWeight: "800" },
  secondary: {
    height: 52,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
});
