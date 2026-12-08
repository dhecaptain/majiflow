import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { formatKES } from "@/lib/format";
import {
  ACTIVE,
  fetchAccountOrders,
  rememberedOrders,
  STATUS_TEXT,
  type Order,
  type OrderStatus,
} from "@/lib/orders";
import { useReorder } from "@/lib/reorder";
import { useSession } from "@/lib/session";
import { colors, radius, space, type } from "@/lib/theme";

/** One row in the list: what an account order and a remembered order share. */
interface Row {
  id: string;
  orderNumber: string;
  businessName: string;
  total: number;
  placedAt: string;
  status: OrderStatus;
}

const DATE = new Intl.DateTimeFormat("en-KE", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export default function AccountScreen() {
  const insets = useSafeAreaInsets();
  const { status, user, signOut, expire } = useSession();
  const signedIn = status === "signedIn" && user;

  const [orders, setOrders] = useState<Row[] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  /** The latest delivered order, offered as "Order again". */
  const [again, setAgain] = useState<Order | null>(null);
  const reorder = useReorder();

  const load = useCallback(async () => {
    const local = await rememberedOrders();
    if (!signedIn) {
      setOrders(local);
      setAgain(null);
      setNote(null);
      return;
    }
    const result = await fetchAccountOrders();
    if (result.ok) {
      setOrders(result.orders);
      setAgain(result.orders.find((o) => o.status === "delivered" && o.items.length > 0) ?? null);
      setNote(null);
      return;
    }
    if (result.status === 401) {
      await expire();
      return;
    }
    // Offline or the server is down: show what this phone remembers.
    setOrders(local);
    setNote("Couldn't reach your account. Showing orders placed on this phone.");
  }, [signedIn, expire]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  function confirmSignOut() {
    Alert.alert("Sign out?", "Orders stay in your account. You can still order as a guest.", [
      { text: "Cancel", style: "cancel" },
      { text: "Sign out", style: "destructive", onPress: () => signOut() },
    ]);
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface2 }}>
      <View style={[styles.header, { paddingTop: insets.top }]}>
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
          hitSlop={10}
          style={styles.headerBack}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <Ionicons name="chevron-back" size={24} color={colors.ink} />
        </Pressable>
        <Text style={type.heading}>Account</Text>
        <View style={styles.headerBack} />
      </View>

      <ScrollView
        contentContainerStyle={{ padding: space.lg, paddingBottom: insets.bottom + space.xl, gap: space.lg }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.brand} />}
      >
        {status === "loading" ? (
          <ActivityIndicator color={colors.brand} style={{ marginTop: space.xl }} />
        ) : signedIn ? (
          <View style={[styles.card, styles.profile]}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{initials(user.name)}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={type.heading}>{user.name}</Text>
              {user.phone && <Text style={type.small}>{user.phone}</Text>}
            </View>
          </View>
        ) : (
          <View style={styles.card}>
            <Text style={type.heading}>Sign in to MajiFlow</Text>
            <Text style={[type.small, { marginTop: 4, lineHeight: 19 }]}>
              Keep your orders on any phone and check out faster. Orders you placed here with the same number move into your account.
            </Text>
            <Pressable onPress={() => router.push("/sign-in")} style={styles.button} accessibilityRole="button">
              <Text style={styles.buttonText}>Sign in with phone</Text>
            </Pressable>
          </View>
        )}

        {again && (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Order again</Text>
            <Text style={type.heading}>{again.businessName}</Text>
            <Text style={[type.small, { marginTop: 2 }]} numberOfLines={2}>
              {again.items.map((i) => `${i.quantity} × ${i.name}`).join(", ")}
            </Text>
            <Pressable onPress={() => reorder(again)} style={styles.button} accessibilityRole="button">
              <Text style={styles.buttonText}>Order again</Text>
            </Pressable>
          </View>
        )}

        <View>
          <Text style={styles.sectionTitle}>{signedIn ? "Your orders" : "Orders on this phone"}</Text>
          {note && <Text style={[type.small, { marginBottom: space.sm }]}>{note}</Text>}
          {orders === null ? (
            <ActivityIndicator color={colors.brand} />
          ) : orders.length === 0 ? (
            <View style={[styles.card, { alignItems: "center", paddingVertical: space.xl }]}>
              <Ionicons name="water-outline" size={28} color={colors.muted} />
              <Text style={[type.small, { marginTop: space.sm }]}>No orders yet.</Text>
            </View>
          ) : (
            <View style={[styles.card, { paddingVertical: 0 }]}>
              {orders.map((o, i) => (
                <Pressable
                  key={o.id}
                  onPress={() => router.push({ pathname: "/order/[id]", params: { id: o.id } })}
                  style={[styles.orderRow, i > 0 && styles.divider]}
                  accessibilityRole="button"
                >
                  <View style={{ flex: 1 }}>
                    <Text style={type.bodyStrong} numberOfLines={1}>
                      {o.businessName}
                    </Text>
                    <Text style={type.small}>
                      {o.orderNumber} · {DATE.format(new Date(o.placedAt))}
                    </Text>
                  </View>
                  <View style={{ alignItems: "flex-end", gap: 4 }}>
                    <Text style={type.bodyStrong}>{formatKES(o.total)}</Text>
                    <StatusChip status={o.status} />
                  </View>
                </Pressable>
              ))}
            </View>
          )}
        </View>

        {signedIn && (
          <Pressable onPress={confirmSignOut} style={styles.signOut} accessibilityRole="button">
            <Ionicons name="log-out-outline" size={18} color={colors.danger} />
            <Text style={[type.bodyStrong, { color: colors.danger }]}>Sign out</Text>
          </Pressable>
        )}
      </ScrollView>
    </View>
  );
}

function StatusChip({ status }: { status: OrderStatus }) {
  const active = ACTIVE.includes(status);
  const bad = status === "rejected" || status === "cancelled";
  const tone = active
    ? { bg: colors.brandSoft, fg: colors.brand }
    : bad
      ? { bg: colors.dangerSoft, fg: colors.danger }
      : { bg: colors.successSoft, fg: colors.success };
  return (
    <View style={[styles.chip, { backgroundColor: tone.bg }]}>
      <Text style={[styles.chipText, { color: tone.fg }]}>{STATUS_TEXT[status]?.title ?? status}</Text>
    </View>
  );
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() || "?";
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: space.sm,
    paddingBottom: space.xs,
  },
  headerBack: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: space.lg },
  profile: { flexDirection: "row", alignItems: "center", gap: space.md },
  avatar: { width: 52, height: 52, borderRadius: 26, backgroundColor: colors.brand, alignItems: "center", justifyContent: "center" },
  avatarText: { color: "#fff", fontSize: 18, fontWeight: "800" },
  button: {
    height: 50,
    borderRadius: radius.pill,
    backgroundColor: colors.brand,
    alignItems: "center",
    justifyContent: "center",
    marginTop: space.lg,
  },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "800" },
  sectionTitle: { ...type.tiny, textTransform: "uppercase", letterSpacing: 0.6, marginBottom: space.sm },
  orderRow: { flexDirection: "row", alignItems: "center", gap: space.md, paddingVertical: space.md },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  chip: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.pill },
  chipText: { fontSize: 11, fontWeight: "800" },
  signOut: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space.sm,
    height: 50,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
});
