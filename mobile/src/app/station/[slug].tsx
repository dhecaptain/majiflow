import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AvailabilityBadge } from "@/components/availability-badge";
import { Stepper } from "@/components/stepper";
import type { Product, Station } from "@/lib/api";
import { useCart } from "@/lib/cart";
import { deliversTo, formatDistance, formatKES, productInCategory, reachKm, stationDistanceKm, WATER_CATEGORIES } from "@/lib/format";
import { useLocation } from "@/lib/location";
import { useStations } from "@/lib/stations";
import { colors, radius, space, type } from "@/lib/theme";

export default function StationScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const insets = useSafeAreaInsets();
  const { bySlug, status } = useStations();
  const cart = useCart();
  const { fix } = useLocation();
  const station = bySlug(slug);
  const [choosing, setChoosing] = useState<Product | null>(null);

  const sections = useMemo(() => {
    if (!station) return [];
    return WATER_CATEGORIES.map((c) => ({
      ...c,
      products: station.products.filter((p) => productInCategory(p, c.id)),
    })).filter((s) => s.products.length > 0);
  }, [station]);

  /** Add one, first asking before another station's cart is replaced. */
  const addOne = useCallback(
    (target: Station, productId: string, optionId: string | null) => {
      if (cart.canAdd(target.id)) {
        cart.add(target.id, productId, optionId);
        return;
      }
      Alert.alert(
        "Start a new cart?",
        `Your cart has items from ${cart.station?.name ?? "another station"}. An order comes from one station, so adding this clears them.`,
        [
          { text: "Keep my cart", style: "cancel" },
          { text: "Start new cart", style: "destructive", onPress: () => cart.add(target.id, productId, optionId) },
        ]
      );
    },
    [cart]
  );

  const back = (
    <Pressable
      onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
      style={[styles.back, { top: insets.top + space.sm }]}
      accessibilityRole="button"
      accessibilityLabel="Back"
      hitSlop={8}
    >
      <Ionicons name="chevron-back" size={22} color={colors.ink} />
    </Pressable>
  );

  if (!station) {
    return (
      <View style={[styles.screen, styles.center]}>
        {back}
        {status === "loading" ? (
          <ActivityIndicator color={colors.brand} />
        ) : (
          <>
            <Text style={type.heading}>Station not found</Text>
            <Text style={[type.small, { marginTop: 4 }]}>It may have stopped taking orders.</Text>
          </>
        )}
      </View>
    );
  }

  // Out of reach when we know where the customer is and the delivery area doesn't cover it.
  const outOfReach = fix !== null && !deliversTo(station, fix);
  const open = station.availability.state === "open";
  const orderable = open && !outOfReach;
  const cartHere = cart.stationId === station.id && cart.count > 0;
  const totals = cart.totalsFor("delivery");

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={{ paddingBottom: 120 + insets.bottom }}>
        <View style={styles.cover}>
          {station.coverUrl ? (
            <Image source={{ uri: station.coverUrl }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} />
          ) : (
            <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.brandSoft }]} />
          )}
        </View>

        <View style={styles.header}>
          <Text style={type.title}>{station.name}</Text>
          {station.tagline ? <Text style={[type.small, { marginTop: 2 }]}>{station.tagline}</Text> : null}

          <View style={styles.metaRow}>
            <AvailabilityBadge availability={station.availability} />
            <Text style={type.small}>{station.availability.label}</Text>
          </View>
          <Text style={[type.small, { marginTop: space.sm }]}>
            {[
              station.reviewCount > 0 ? `★ ${station.rating.toFixed(1)} (${station.reviewCount})` : null,
              `~${station.avgDeliveryMinutes} min`,
              station.deliveryFee ? `${formatKES(station.deliveryFee)} delivery` : "Free delivery",
            ]
              .filter(Boolean)
              .join(" · ")}
          </Text>
          {station.deliveryFee > 0 && station.freeDeliveryAbove > 0 && (
            <Text style={[type.small, { color: colors.success, fontWeight: "700" }]}>
              Free delivery over {formatKES(station.freeDeliveryAbove)}
            </Text>
          )}
          <Text style={[type.small, { marginTop: space.sm }]}>Delivers to {station.estates.join(", ")}</Text>
          {outOfReach && fix && (
            <View style={[styles.notice, { backgroundColor: colors.dangerSoft }]}>
              <Text style={[type.small, { color: colors.ink }]}>
                <Text style={{ fontWeight: "800" }}>Doesn&apos;t deliver to you. </Text>
                {station.name} is {formatDistance(stationDistanceKm(station, fix))} away and delivers within {reachKm(station)} km. You can look at the menu, but order from a station near you.
              </Text>
            </View>
          )}
          {!open && !outOfReach && (
            <View style={styles.notice}>
              <Text style={[type.small, { color: colors.ink }]}>
                {station.availability.state === "closed"
                  ? "Closed right now. You can look at the menu; ordering opens during its hours."
                  : "This station hasn't published its hours, so it can't take orders yet."}
              </Text>
            </View>
          )}
        </View>

        {sections.map((section) => (
          <View key={section.id} style={styles.section}>
            <Text style={[type.heading, { marginBottom: space.sm }]}>{section.label}</Text>
            <View style={styles.card}>
              {section.products.map((p, i) => {
                const inCart =
                  cart.stationId === station.id
                    ? p.options.length
                      ? p.options.reduce((sum, o) => sum + cart.quantityOf(p.id, o.id), 0)
                      : cart.quantityOf(p.id, null)
                    : 0;
                return (
                  <ProductRow
                    key={p.id}
                    product={p}
                    last={i === section.products.length - 1}
                    orderable={orderable}
                    inCart={inCart}
                    onAdd={() => (p.options.length ? setChoosing(p) : addOne(station, p.id, null))}
                    onChange={(q) => cart.setQuantity(p.id, null, q)}
                  />
                );
              })}
            </View>
          </View>
        ))}
      </ScrollView>

      {back}

      {cartHere && (
        <View style={[styles.bar, { paddingBottom: insets.bottom + space.md }]}>
          <Pressable
            onPress={() => router.push("/checkout")}
            style={({ pressed }) => [styles.button, styles.cartButton, pressed && { backgroundColor: colors.brandDeep }]}
            accessibilityRole="button"
          >
            <View style={styles.countPill}>
              <Text style={styles.countText}>{cart.count}</Text>
            </View>
            <Text style={[styles.buttonText, { flex: 1 }]}>View cart</Text>
            <Text style={styles.buttonText}>{formatKES(totals.subtotal + totals.deposit)}</Text>
          </Pressable>
        </View>
      )}

      <OptionSheet
        product={choosing}
        quantityOf={(optionId) => (cart.stationId === station.id && choosing ? cart.quantityOf(choosing.id, optionId) : 0)}
        onAdd={(optionId) => choosing && addOne(station, choosing.id, optionId)}
        onChange={(optionId, q) => choosing && cart.setQuantity(choosing.id, optionId, q)}
        onClose={() => setChoosing(null)}
      />
    </View>
  );
}

function ProductRow({
  product,
  last,
  orderable,
  inCart,
  onAdd,
  onChange,
}: {
  product: Product;
  last: boolean;
  orderable: boolean;
  inCart: number;
  onAdd: () => void;
  onChange: (q: number) => void;
}) {
  const hasOptions = product.options.length > 0;
  return (
    <View style={[styles.product, !last && styles.productDivider, !product.inStock && { opacity: 0.5 }]}>
      {product.imageUrl ? (
        <Image source={{ uri: product.imageUrl }} style={styles.productImage} contentFit="cover" />
      ) : (
        <View style={[styles.productImage, { backgroundColor: colors.brandSoft }]} />
      )}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={type.bodyStrong} numberOfLines={2}>
          {product.name}
        </Text>
        {product.description ? (
          <Text style={type.small} numberOfLines={2}>
            {product.description}
          </Text>
        ) : null}
        <View style={styles.priceRow}>
          <Text style={[type.bodyStrong, { color: colors.brand }]}>{formatKES(product.price)}</Text>
          {product.oldPrice && product.oldPrice > product.price ? (
            <Text style={[type.small, { textDecorationLine: "line-through" }]}>{formatKES(product.oldPrice)}</Text>
          ) : null}
          {!product.inStock && <Text style={[type.small, { color: colors.danger, fontWeight: "700" }]}>Sold out</Text>}
        </View>
        {orderable && product.inStock && (
          <View style={styles.actions}>
            {inCart > 0 && !hasOptions ? (
              <Stepper value={inCart} onChange={onChange} label={product.name} />
            ) : (
              <Pressable onPress={onAdd} style={styles.addButton} accessibilityRole="button" accessibilityLabel={`Add ${product.name}`}>
                <Ionicons name="add" size={18} color="#fff" />
                <Text style={styles.addText}>{hasOptions ? (inCart > 0 ? `${inCart} in cart` : "Choose") : "Add"}</Text>
              </Pressable>
            )}
          </View>
        )}
      </View>
    </View>
  );
}

/** Choices for one product, e.g. swap an empty can or buy a new one. */
function OptionSheet({
  product,
  quantityOf,
  onAdd,
  onChange,
  onClose,
}: {
  product: Product | null;
  quantityOf: (optionId: string) => number;
  onAdd: (optionId: string) => void;
  onChange: (optionId: string, q: number) => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={product !== null} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.scrim} onPress={onClose} accessibilityLabel="Close" />
      {product && (
        <View style={[styles.sheet, { paddingBottom: insets.bottom + space.lg }]}>
          <View style={styles.handle} />
          <Text style={type.heading}>{product.name}</Text>
          <Text style={[type.small, { marginBottom: space.md }]}>Choose how you want it.</Text>
          {product.options.map((o) => {
            const q = quantityOf(o.id);
            const price = product.price + o.priceDelta;
            return (
              <View key={o.id} style={styles.optionRow}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={type.bodyStrong}>{o.label}</Text>
                  <Text style={type.small}>
                    {formatKES(price)}
                    {o.deposit ? ` + ${formatKES(o.deposit)} refundable deposit` : ""}
                  </Text>
                </View>
                {q > 0 ? (
                  <Stepper value={q} onChange={(n) => onChange(o.id, n)} label={o.label} />
                ) : (
                  <Pressable onPress={() => onAdd(o.id)} style={styles.addButton} accessibilityRole="button" accessibilityLabel={`Add ${o.label}`}>
                    <Ionicons name="add" size={18} color="#fff" />
                    <Text style={styles.addText}>Add</Text>
                  </Pressable>
                )}
              </View>
            );
          })}
          <Pressable onPress={onClose} style={[styles.button, { marginTop: space.lg }]} accessibilityRole="button">
            <Text style={styles.buttonText}>Done</Text>
          </Pressable>
        </View>
      )}
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.surface2 },
  center: { alignItems: "center", justifyContent: "center" },
  back: {
    position: "absolute",
    left: space.lg,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: colors.ink,
    shadowOpacity: 0.15,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  cover: { height: 200, backgroundColor: colors.brandSoft },
  header: {
    backgroundColor: colors.surface,
    padding: space.lg,
    borderBottomLeftRadius: radius.xl,
    borderBottomRightRadius: radius.xl,
  },
  metaRow: { flexDirection: "row", alignItems: "center", gap: space.sm, marginTop: space.md, flexWrap: "wrap" },
  notice: { marginTop: space.md, padding: space.md, borderRadius: radius.md, backgroundColor: colors.warningSoft },
  section: { paddingHorizontal: space.lg, marginTop: space.xl },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border },
  product: { flexDirection: "row", gap: space.md, padding: space.md },
  productDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  productImage: { width: 64, height: 64, borderRadius: radius.md },
  priceRow: { flexDirection: "row", alignItems: "baseline", gap: 6, marginTop: 4, flexWrap: "wrap" },
  actions: { flexDirection: "row", justifyContent: "flex-end", marginTop: space.sm },
  addButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    height: 38,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    backgroundColor: colors.brand,
  },
  addText: { color: "#fff", fontSize: 14, fontWeight: "800" },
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
  cartButton: { flexDirection: "row", paddingHorizontal: space.lg, gap: space.md },
  countPill: {
    minWidth: 28,
    height: 28,
    borderRadius: radius.sm,
    backgroundColor: "rgba(255,255,255,0.22)",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 6,
  },
  countText: { color: "#fff", fontWeight: "800", fontSize: 14 },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "800" },
  scrim: { flex: 1, backgroundColor: "rgba(10,31,56,0.45)" },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: space.lg,
  },
  handle: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    marginTop: space.sm,
    marginBottom: space.lg,
  },
  optionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    paddingVertical: space.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
});
