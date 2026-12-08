import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import MapView, { type Region } from "react-native-maps";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AvailabilityBadge } from "@/components/availability-badge";
import { PriceMarker, YouMarker } from "@/components/map-markers";
import { DELIVERY_MAP_STYLE } from "@/lib/map-style";
import type { Station } from "@/lib/api";
import {
  deliversTo,
  distanceKm,
  formatDistance,
  reachKm,
  stationDistanceKm,
  formatKES,
  offersCategory,
  startingPrice,
  WATER_CATEGORIES,
  type LatLng,
  type WaterCategoryId,
} from "@/lib/format";
import { useCart } from "@/lib/cart";
import { useSession } from "@/lib/session";
import { useLocation } from "@/lib/location";
import { ACTIVE, fetchOrder, rememberedOrders, rememberOrder, STATUS_TEXT, type RememberedOrder } from "@/lib/orders";
import { useStations } from "@/lib/stations";
import { colors, radius, space, type } from "@/lib/theme";

/** Kenya, roughly: where the map starts before stations load. */
const KENYA: Region = { latitude: -0.6, longitude: 37.6, latitudeDelta: 7, longitudeDelta: 7 };
const CLOSE_ZOOM = { latitudeDelta: 0.06, longitudeDelta: 0.06 };

function matches(station: Station, query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [station.name, station.city, ...station.estates].some((v) => v.toLowerCase().includes(q));
}

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { status, stations, reload, ...rest } = useStations();
  const error = status === "error" && "error" in rest ? (rest.error as string) : null;
  const { fix, place, status: locStatus, locate, openSettings } = useLocation();
  const me: LatLng | null = useMemo(() => (fix ? { latitude: fix.lat, longitude: fix.lng } : null), [fix]);

  const mapRef = useRef<MapView>(null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<WaterCategoryId | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  const cart = useCart();
  const { user } = useSession();
  const [liveOrder, setLiveOrder] = useState<RememberedOrder | null>(null);

  // The latest order placed from this phone that is still moving.
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      (async () => {
        const latest = (await rememberedOrders()).find((o) => ACTIVE.includes(o.status)) ?? null;
        if (!alive) return;
        setLiveOrder(latest);
        if (!latest) return;
        // Its saved status may be old: check once, and drop the banner if it's done.
        const fresh = await fetchOrder(latest.id).catch(() => undefined);
        if (!alive || fresh === undefined) return;
        if (fresh === null) return setLiveOrder(null);
        await rememberOrder(fresh);
        if (alive) setLiveOrder(ACTIVE.includes(fresh.status) ? { ...latest, status: fresh.status } : null);
      })();
      return () => {
        alive = false;
      };
    }, [])
  );

  /** The list starts small so the map has room; tap the handle to see more. */
  const [expanded, setExpanded] = useState(false);
  const sheetHeight = Math.round(height * (selected ? 0.44 : expanded ? 0.6 : 0.36));
  const locating = locStatus === "checking" || locStatus === "locating";

  /**
   * Once we know where the customer is, only stations whose delivery area
   * reaches them are offered, nearest first. Without a location every
   * station shows, and checkout asks for the location before delivery.
   */
  const { visible, nearestOutOfRange } = useMemo(() => {
    const matching = stations.filter((s) => matches(s, query) && (!category || offersCategory(s, category)));
    if (!fix) return { visible: matching, nearestOutOfRange: null as Station | null };
    const byDistance = [...matching].sort((a, b) => stationDistanceKm(a, fix) - stationDistanceKm(b, fix));
    return {
      visible: byDistance.filter((s) => deliversTo(s, fix)),
      nearestOutOfRange: byDistance.find((s) => !deliversTo(s, fix)) ?? null,
    };
  }, [stations, query, category, fix]);

  const selectedStation = visible.find((s) => s.id === selected) ?? null;

  const edgePadding = useMemo(
    () => ({ top: insets.top + 90 + (liveOrder ? 70 : 0), right: 40, bottom: sheetHeight + 30, left: 40 }),
    [insets.top, sheetHeight, liveOrder]
  );

  // Frame the customer and the stations that deliver to them. Without a
  // location yet, wait while we look; after that, frame what's listed.
  useEffect(() => {
    if (selected || locating) return;
    const id = setTimeout(() => {
      if (me && visible.length === 0) {
        mapRef.current?.animateToRegion({ ...me, latitudeDelta: 0.08, longitudeDelta: 0.08 }, 400);
        return;
      }
      const coords = visible.map((s) => ({ latitude: s.lat, longitude: s.lng }));
      if (me) coords.push(me);
      if (coords.length) mapRef.current?.fitToCoordinates(coords, { edgePadding, animated: true });
    }, 250);
    return () => clearTimeout(id);
  }, [visible, me, edgePadding, selected, locating]);

  const focus = useCallback((station: Station) => {
    setSelected(station.id);
    mapRef.current?.animateToRegion({ latitude: station.lat, longitude: station.lng, ...CLOSE_ZOOM }, 400);
  }, []);

  const recentre = useCallback(async () => {
    setSelected(null);
    const next = await locate();
    if (next) mapRef.current?.animateToRegion({ latitude: next.lat, longitude: next.lng, latitudeDelta: 0.08, longitudeDelta: 0.08 }, 400);
  }, [locate]);

  const where = place ? place.estate || place.area || place.street || place.city : null;
  const locationProblem = locStatus === "denied" || locStatus === "blocked" || locStatus === "error";

  return (
    <View style={styles.screen}>
      <MapView
        ref={mapRef}
        style={StyleSheet.absoluteFill}
        initialRegion={KENYA}
        customMapStyle={DELIVERY_MAP_STYLE}
        showsPointsOfInterests={false}
        showsBuildings={false}
        showsIndoors={false}
        showsUserLocation={false}
        showsMyLocationButton={false}
        showsCompass={false}
        pitchEnabled={false}
        toolbarEnabled={false}
        mapPadding={{ top: insets.top + 70, right: 0, bottom: sheetHeight, left: 0 }}
        onPress={() => setSelected(null)}
      >
        {visible.map((s) => (
          <PriceMarker
            key={s.id}
            station={s}
            price={startingPrice(s, category)}
            selected={s.id === selected}
            onPress={() => focus(s)}
          />
        ))}
        {fix && <YouMarker lat={fix.lat} lng={fix.lng} />}
      </MapView>

      {/* Search */}
      <View style={[styles.searchWrap, { top: insets.top + space.sm }]}>
        <View style={[styles.search, { flex: 1 }]}>
          <Ionicons name="search" size={18} color={colors.muted} />
          <TextInput
            value={query}
            onChangeText={(text) => {
              setQuery(text);
              setSelected(null);
            }}
            placeholder={fix ? "Search stations near you" : "Search stations or estates"}
            placeholderTextColor={colors.muted}
            style={styles.searchInput}
            returnKeyType="search"
            autoCorrect={false}
            accessibilityLabel="Search stations"
          />
          {query.length > 0 && (
            <Pressable onPress={() => setQuery("")} hitSlop={10} accessibilityLabel="Clear search">
              <Ionicons name="close-circle" size={18} color={colors.muted} />
            </Pressable>
          )}
        </View>
        <Pressable
          onPress={() => router.push("/account")}
          style={styles.cartButton}
          accessibilityRole="button"
          accessibilityLabel={user ? `Account, ${user.name}` : "Account and sign in"}
        >
          {user ? (
            <View style={styles.accountInitial}>
              <Text style={styles.accountInitialText}>{user.name.trim()[0]?.toUpperCase() ?? "?"}</Text>
            </View>
          ) : (
            <Ionicons name="person" size={22} color={colors.brand} />
          )}
        </Pressable>
        {cart.count > 0 && (
          <Pressable
            onPress={() => router.push("/checkout")}
            style={styles.cartButton}
            accessibilityRole="button"
            accessibilityLabel={`Cart, ${cart.count} items`}
          >
            <Ionicons name="bag-handle" size={22} color={colors.brand} />
            <View style={styles.cartBadge}>
              <Text style={styles.cartBadgeText}>{cart.count}</Text>
            </View>
          </Pressable>
        )}
      </View>

      {liveOrder && (
        <Pressable
          onPress={() => router.push({ pathname: "/order/[id]", params: { id: liveOrder.id } })}
          style={[styles.liveOrder, { top: insets.top + space.sm + 58 }]}
          accessibilityRole="button"
        >
          <View style={styles.liveDot} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[type.bodyStrong, { color: "#fff" }]} numberOfLines={1}>
              {STATUS_TEXT[liveOrder.status].title}
            </Text>
            <Text style={[type.small, { color: "rgba(255,255,255,0.85)" }]} numberOfLines={1}>
              {liveOrder.orderNumber} · {liveOrder.businessName}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#fff" />
        </Pressable>
      )}

      {/* Locate me */}
      <Pressable
        onPress={recentre}
        style={[styles.locate, { bottom: sheetHeight + space.md }]}
        accessibilityRole="button"
        accessibilityLabel="Centre the map on me"
      >
        {locating ? <ActivityIndicator color={colors.brand} /> : <Ionicons name="locate" size={22} color={colors.brand} />}
      </Pressable>

      {/* Sheet */}
      <View style={[styles.sheet, { height: sheetHeight, paddingBottom: insets.bottom }]}>
        <Pressable
          onPress={() => setExpanded((e) => !e)}
          hitSlop={{ top: 10, bottom: 6 }}
          style={styles.handleHit}
          accessibilityRole="button"
          accessibilityLabel={expanded ? "Show more map" : "Show more stations"}
        >
          <View style={styles.handle} />
        </Pressable>

        {selectedStation ? (
          <StationPreview station={selectedStation} me={me} onClose={() => setSelected(null)} />
        ) : (
          <>
            <View style={styles.sheetHeader}>
              <Text style={type.title}>Water to your door</Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                {fix && <Ionicons name="location" size={14} color={colors.brand} />}
                <Text style={type.small} numberOfLines={1}>
                  {fix
                    ? where
                      ? `Stations that deliver to ${where}`
                      : "Stations that deliver to you"
                    : locating
                      ? "Finding you…"
                      : "Turn on location to see stations that deliver to you."}
                </Text>
              </View>
              {locationProblem && !fix && (
                <Pressable
                  onPress={locStatus === "blocked" ? openSettings : recentre}
                  style={styles.locationPrompt}
                  accessibilityRole="button"
                >
                  <Ionicons name="navigate" size={16} color={colors.brand} />
                  <Text style={[type.bodyStrong, { color: colors.brand, flex: 1 }]}>
                    {locStatus === "blocked"
                      ? "Allow location in Settings"
                      : locStatus === "error"
                        ? "Couldn't find you. Try again"
                        : "Use my location"}
                  </Text>
                  <Ionicons name="chevron-forward" size={16} color={colors.brand} />
                </Pressable>
              )}
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chips}
              style={{ flexGrow: 0 }}
            >
              {WATER_CATEGORIES.map((c) => {
                const active = category === c.id;
                return (
                  <Pressable
                    key={c.id}
                    onPress={() => setCategory(active ? null : c.id)}
                    style={[styles.chip, active && styles.chipActive]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>{c.label}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {status === "loading" && stations.length === 0 ? (
              <View style={styles.center}>
                <ActivityIndicator color={colors.brand} />
                <Text style={[type.small, { marginTop: space.sm }]}>Finding stations…</Text>
              </View>
            ) : error && stations.length === 0 ? (
              <View style={styles.center}>
                <Text style={[type.bodyStrong, { textAlign: "center" }]}>{error}</Text>
                <Pressable onPress={reload} style={[styles.button, { marginTop: space.md }]}>
                  <Text style={styles.buttonText}>Try again</Text>
                </Pressable>
              </View>
            ) : (
              <FlatList
                data={visible}
                keyExtractor={(s) => s.id}
                contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.lg }}
                ItemSeparatorComponent={() => <View style={styles.separator} />}
                ListEmptyComponent={
                  fix && !query && !category ? (
                    <View style={styles.center}>
                      <Ionicons name="water-outline" size={28} color={colors.muted} />
                      <Text style={[type.bodyStrong, { marginTop: space.sm }]}>No station delivers here yet</Text>
                      <Text style={[type.small, { marginTop: 4, textAlign: "center" }]}>
                        {nearestOutOfRange
                          ? `The nearest, ${nearestOutOfRange.name}, is ${formatDistance(stationDistanceKm(nearestOutOfRange, fix))} away and delivers within ${reachKm(nearestOutOfRange)} km.`
                          : "We're adding stations across Kenya."}
                      </Text>
                    </View>
                  ) : (
                    <View style={styles.center}>
                      <Text style={type.bodyStrong}>No stations match</Text>
                      <Text style={[type.small, { marginTop: 4, textAlign: "center" }]}>
                        {fix ? "None of the stations near you match. Clear the search or filter." : "Try another estate, or clear the filter."}
                      </Text>
                    </View>
                  )
                }
                renderItem={({ item }) => (
                  <StationRow
                    station={item}
                    me={me}
                    category={category}
                    onPress={() => router.push({ pathname: "/station/[slug]", params: { slug: item.slug } })}
                    onLongPress={() => focus(item)}
                  />
                )}
              />
            )}
          </>
        )}
      </View>
    </View>
  );
}

function StationRow({
  station,
  me,
  category,
  onPress,
  onLongPress,
}: {
  station: Station;
  me: LatLng | null;
  category: WaterCategoryId | null;
  onPress: () => void;
  onLongPress: () => void;
}) {
  const from = startingPrice(station, category);
  const distance = me ? formatDistance(distanceKm(me, { latitude: station.lat, longitude: station.lng })) : null;
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}
      accessibilityRole="button"
      accessibilityHint="Opens the station's menu"
    >
      <View style={[styles.rowIcon, { backgroundColor: colors.brandSoft }]}>
        <Ionicons name="water" size={20} color={colors.brand} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={styles.rowTop}>
          <Text style={[type.bodyStrong, { flexShrink: 1 }]} numberOfLines={1}>
            {station.name}
          </Text>
          <AvailabilityBadge availability={station.availability} />
        </View>
        <Text style={type.small} numberOfLines={1}>
          {[distance, `~${station.avgDeliveryMinutes} min`, station.deliveryFee ? `${formatKES(station.deliveryFee)} delivery` : "Free delivery"]
            .filter(Boolean)
            .join(" · ")}
        </Text>
        {from !== null && (
          <Text style={[type.small, { color: colors.ink, fontWeight: "700" }]}>From {formatKES(from)}</Text>
        )}
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.muted} />
    </Pressable>
  );
}

function StationPreview({ station, me, onClose }: { station: Station; me: LatLng | null; onClose: () => void }) {
  const from = startingPrice(station);
  const distance = me ? formatDistance(distanceKm(me, { latitude: station.lat, longitude: station.lng })) : null;
  return (
    <View style={{ paddingHorizontal: space.lg, gap: space.md }}>
      <View style={styles.rowTop}>
        <Text style={[type.title, { flexShrink: 1 }]} numberOfLines={2}>
          {station.name}
        </Text>
        <Pressable onPress={onClose} hitSlop={12} accessibilityLabel="Back to the list">
          <Ionicons name="close" size={24} color={colors.muted} />
        </Pressable>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm, flexWrap: "wrap" }}>
        <AvailabilityBadge availability={station.availability} />
        <Text style={type.small}>{station.availability.label}</Text>
      </View>
      <Text style={type.small}>
        {[
          station.reviewCount > 0 ? `★ ${station.rating.toFixed(1)} (${station.reviewCount})` : null,
          distance,
          `~${station.avgDeliveryMinutes} min`,
          station.deliveryFee ? `${formatKES(station.deliveryFee)} delivery` : "Free delivery",
        ]
          .filter(Boolean)
          .join(" · ")}
      </Text>
      <Text style={type.small} numberOfLines={2}>
        Delivers to {station.estates.join(", ")}
      </Text>
      <Pressable
        onPress={() => router.push({ pathname: "/station/[slug]", params: { slug: station.slug } })}
        style={styles.button}
        accessibilityRole="button"
      >
        <Text style={styles.buttonText}>See menu{from !== null ? ` · from ${formatKES(from)}` : ""}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.surface3 },
  searchWrap: { position: "absolute", left: space.lg, right: space.lg, flexDirection: "row", gap: space.sm },
  cartButton: {
    width: 50,
    height: 50,
    borderRadius: 25,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
    shadowColor: colors.ink,
    shadowOpacity: 0.12,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  cartBadge: {
    position: "absolute",
    top: 4,
    right: 4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: colors.brand,
    alignItems: "center",
    justifyContent: "center",
  },
  cartBadgeText: { color: "#fff", fontSize: 11, fontWeight: "800" },
  accountInitial: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.brand, alignItems: "center", justifyContent: "center" },
  accountInitialText: { color: "#fff", fontSize: 15, fontWeight: "800" },
  liveOrder: {
    position: "absolute",
    left: space.lg,
    right: space.lg,
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderRadius: radius.lg,
    backgroundColor: colors.ink,
    shadowColor: colors.ink,
    shadowOpacity: 0.2,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 5,
  },
  liveDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.aqua },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    height: 50,
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    shadowColor: colors.ink,
    shadowOpacity: 0.12,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  searchInput: { flex: 1, fontSize: 16, color: colors.ink, paddingVertical: 0 },
  locate: {
    position: "absolute",
    right: space.lg,
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
    shadowColor: colors.ink,
    shadowOpacity: 0.15,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  sheet: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    shadowColor: colors.ink,
    shadowOpacity: 0.12,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: -4 },
    elevation: 12,
  },
  handleHit: { alignSelf: "stretch", alignItems: "center", paddingTop: space.sm, paddingBottom: space.md },
  handle: { width: 44, height: 5, borderRadius: 3, backgroundColor: colors.border },
  sheetHeader: { paddingHorizontal: space.lg, gap: 2 },
  chips: { gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.md },
  chip: {
    height: 36,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    justifyContent: "center",
    backgroundColor: colors.surface,
  },
  chipActive: { backgroundColor: colors.brand, borderColor: colors.brand },
  chipText: { fontSize: 14, fontWeight: "700", color: colors.ink },
  chipTextActive: { color: "#fff" },
  center: { alignItems: "center", justifyContent: "center", padding: space.xl },
  locationPrompt: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    marginTop: space.sm,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.brandSoft,
  },
  row: { flexDirection: "row", alignItems: "center", gap: space.md, paddingVertical: space.md },
  rowIcon: { width: 40, height: 40, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  rowTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm },
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginLeft: 52 },
  button: {
    height: 52,
    borderRadius: radius.md,
    backgroundColor: colors.brand,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: space.xl,
  },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "800" },
});
