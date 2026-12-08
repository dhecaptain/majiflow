import { Ionicons } from "@expo/vector-icons";
import { StyleSheet, Text, View } from "react-native";
import { Marker } from "react-native-maps";

import type { Station } from "@/lib/api";
import { formatKES } from "@/lib/format";
import { colors, radius } from "@/lib/theme";

/**
 * A station on the map as a price tag: its starting price (for the chosen
 * category) in brand blue when open, grey when closed. The selected one
 * turns navy and shows the station's name.
 */
export function PriceMarker({
  station,
  price,
  selected,
  onPress,
}: {
  station: Station;
  price: number | null;
  selected: boolean;
  onPress: () => void;
}) {
  const open = station.availability.state === "open";
  const bg = selected ? colors.ink : open ? colors.brand : colors.pinClosed;
  return (
    <Marker
      identifier={station.id}
      coordinate={{ latitude: station.lat, longitude: station.lng }}
      anchor={{ x: 0.5, y: 1 }}
      zIndex={selected ? 10 : open ? 2 : 1}
      onPress={(e) => {
        e.stopPropagation();
        onPress();
      }}
      accessibilityLabel={`${station.name}${price !== null ? `, from ${formatKES(price)}` : ""}${open ? "" : ", closed"}`}
    >
      <View style={styles.wrap} collapsable={false}>
        <View style={[styles.tag, { backgroundColor: bg }]}>
          <Ionicons name="water" size={12} color="#fff" />
          <Text style={styles.price} numberOfLines={1}>
            {selected ? station.name : price !== null ? formatKES(price) : "Menu"}
          </Text>
        </View>
        <View style={[styles.tail, { borderTopColor: bg }]} />
      </View>
    </Marker>
  );
}

/** The customer: a blue dot with a "You" label, easy to find at any zoom. */
export function YouMarker({ lat, lng }: { lat: number; lng: number }) {
  return (
    <Marker coordinate={{ latitude: lat, longitude: lng }} anchor={{ x: 0.5, y: 0.3 }} zIndex={20} accessibilityLabel="You are here">
      <View style={styles.youWrap} collapsable={false}>
        <View style={styles.halo}>
          <View style={styles.dot} />
        </View>
        <View style={styles.youLabel}>
          <Text style={styles.youText}>You</Text>
        </View>
      </View>
    </Marker>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: "center" },
  tag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    maxWidth: 180,
    paddingHorizontal: 9,
    height: 28,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: "#fff",
  },
  price: { color: "#fff", fontSize: 13, fontWeight: "800" },
  tail: {
    width: 0,
    height: 0,
    borderLeftWidth: 6,
    borderRightWidth: 6,
    borderTopWidth: 7,
    borderLeftColor: "transparent",
    borderRightColor: "transparent",
    marginTop: -1,
  },
  youWrap: { alignItems: "center", width: 64, height: 56, justifyContent: "flex-start" },
  halo: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "rgba(0,87,230,0.18)",
    alignItems: "center",
    justifyContent: "center",
  },
  dot: { width: 16, height: 16, borderRadius: 8, backgroundColor: colors.brand, borderWidth: 3, borderColor: "#fff" },
  youLabel: {
    marginTop: 2,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.pill,
    backgroundColor: colors.ink,
  },
  youText: { color: "#fff", fontSize: 11, fontWeight: "800" },
});
