import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useMemo } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AvailabilityBadge } from "@/components/availability-badge";
import { stationWebUrl, type Product } from "@/lib/api";
import { formatKES, productInCategory, WATER_CATEGORIES } from "@/lib/format";
import { useStations } from "@/lib/stations";
import { colors, radius, space, type } from "@/lib/theme";

export default function StationScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const insets = useSafeAreaInsets();
  const { bySlug, status } = useStations();
  const station = bySlug(slug);

  const sections = useMemo(() => {
    if (!station) return [];
    return WATER_CATEGORIES.map((c) => ({
      ...c,
      products: station.products.filter((p) => productInCategory(p, c.id)),
    })).filter((s) => s.products.length > 0);
  }, [station]);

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

  const closed = station.availability.state !== "open";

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
          {closed && (
            <View style={styles.notice}>
              <Text style={[type.small, { color: colors.ink }]}>
                Closed right now. You can look at the menu; ordering opens during its hours.
              </Text>
            </View>
          )}
        </View>

        {sections.map((section) => (
          <View key={section.id} style={styles.section}>
            <Text style={[type.heading, { marginBottom: space.sm }]}>{section.label}</Text>
            <View style={styles.card}>
              {section.products.map((p, i) => (
                <ProductRow key={p.id} product={p} last={i === section.products.length - 1} />
              ))}
            </View>
          </View>
        ))}
      </ScrollView>

      {back}

      <View style={[styles.bar, { paddingBottom: insets.bottom + space.md }]}>
        <Pressable
          onPress={() => WebBrowser.openBrowserAsync(stationWebUrl(station.slug))}
          style={({ pressed }) => [styles.button, pressed && { backgroundColor: colors.brandDeep }]}
          accessibilityRole="button"
          accessibilityHint="Opens this station on the MajiFlow website to place your order"
        >
          <Text style={styles.buttonText}>Order from this station</Text>
        </Pressable>
        <Text style={[type.tiny, { textAlign: "center", marginTop: 6 }]}>Checkout opens on the MajiFlow website. Pay when it arrives.</Text>
      </View>
    </View>
  );
}

function ProductRow({ product, last }: { product: Product; last: boolean }) {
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
        <View style={{ flexDirection: "row", alignItems: "baseline", gap: 6, marginTop: 4 }}>
          <Text style={[type.bodyStrong, { color: colors.brand }]}>{formatKES(product.price)}</Text>
          {product.oldPrice && product.oldPrice > product.price ? (
            <Text style={[type.small, { textDecorationLine: "line-through" }]}>{formatKES(product.oldPrice)}</Text>
          ) : null}
          {!product.inStock && <Text style={[type.small, { color: colors.danger, fontWeight: "700" }]}>Sold out</Text>}
        </View>
      </View>
    </View>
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
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "800" },
});
