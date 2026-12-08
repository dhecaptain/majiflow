import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { colors, radius } from "@/lib/theme";

/** − n + control. Going below one removes the item, so the minus becomes a bin. */
export function Stepper({
  value,
  onChange,
  max = 50,
  label,
}: {
  value: number;
  onChange: (next: number) => void;
  max?: number;
  label: string;
}) {
  return (
    <View style={styles.wrap} accessibilityLabel={`${label}: ${value}`}>
      <Pressable
        onPress={() => onChange(value - 1)}
        style={styles.btn}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={value <= 1 ? `Remove ${label}` : `One less ${label}`}
      >
        <Ionicons name={value <= 1 ? "trash-outline" : "remove"} size={18} color={colors.brand} />
      </Pressable>
      <Text style={styles.value}>{value}</Text>
      <Pressable
        onPress={() => onChange(value + 1)}
        disabled={value >= max}
        style={[styles.btn, value >= max && { opacity: 0.4 }]}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={`One more ${label}`}
      >
        <Ionicons name="add" size={18} color={colors.brand} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: "row",
    alignItems: "center",
    height: 38,
    borderRadius: radius.pill,
    backgroundColor: colors.brandSoft,
  },
  btn: { width: 38, height: 38, alignItems: "center", justifyContent: "center" },
  value: { minWidth: 22, textAlign: "center", fontSize: 15, fontWeight: "800", color: colors.ink },
});
