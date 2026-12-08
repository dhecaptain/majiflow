import { StyleSheet, Text, View } from "react-native";

import type { Station } from "@/lib/api";
import { colors, radius } from "@/lib/theme";

const TONE = {
  open: { bg: colors.successSoft, fg: colors.success, text: "Open" },
  closed: { bg: colors.surface3, fg: colors.muted, text: "Closed" },
  unknown: { bg: colors.warningSoft, fg: colors.warning, text: "Hours unknown" },
} as const;

export function AvailabilityBadge({ availability }: { availability: Station["availability"] }) {
  const tone = TONE[availability.state];
  return (
    <View style={[styles.badge, { backgroundColor: tone.bg }]}>
      <View style={[styles.dot, { backgroundColor: tone.fg }]} />
      <Text style={[styles.text, { color: tone.fg }]}>{tone.text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { flexDirection: "row", alignItems: "center", gap: 5, borderRadius: radius.pill, paddingHorizontal: 8, height: 22 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  text: { fontSize: 12, fontWeight: "700" },
});
