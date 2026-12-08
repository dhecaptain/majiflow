import { router } from "expo-router";
import { useCallback } from "react";
import { Alert } from "react-native";

import { useCart } from "@/lib/cart";
import type { Order } from "@/lib/orders";
import { planReorder } from "@/lib/reorder-plan";
import { useStations } from "@/lib/stations";

/** "Order again": fill the cart from an old order and open checkout, asking first where needed. */
export function useReorder() {
  const { stations } = useStations();
  const cart = useCart();

  return useCallback(
    (order: Pick<Order, "businessId" | "businessName" | "items">) => {
      const plan = planReorder(order, stations);
      if (!plan.station) {
        Alert.alert("Station unavailable", `${order.businessName} isn't taking orders on MajiFlow right now.`);
        return;
      }
      if (plan.lines.length === 0) {
        Alert.alert("Nothing to add", `None of these items are on ${plan.station.name}'s menu right now.`);
        return;
      }
      const station = plan.station;
      const go = () => {
        cart.replace(station.id, plan.lines);
        router.push("/checkout");
        if (plan.unavailable.length) {
          setTimeout(
            () => Alert.alert("Some items weren't added", `Not available now: ${plan.unavailable.join(", ")}.`),
            400
          );
        }
      };
      if (cart.count > 0) {
        Alert.alert("Replace your cart?", "Your cart will be replaced with the items from this order.", [
          { text: "Cancel", style: "cancel" },
          { text: "Replace", style: "destructive", onPress: go },
        ]);
        return;
      }
      go();
    },
    [stations, cart]
  );
}
