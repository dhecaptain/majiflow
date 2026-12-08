import { DefaultTheme, Stack, ThemeProvider } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { CartProvider } from "@/lib/cart";
import { LocationProvider } from "@/lib/location";
import { SessionProvider } from "@/lib/session";
import { StationsProvider } from "@/lib/stations";
import { colors } from "@/lib/theme";

const theme = {
  ...DefaultTheme,
  colors: { ...DefaultTheme.colors, primary: colors.brand, background: colors.surface2, text: colors.ink, border: colors.border },
};

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider value={theme}>
          <SessionProvider>
          <StationsProvider>
            <LocationProvider>
            <CartProvider>
              <StatusBar style="dark" />
              <Stack screenOptions={{ headerShown: false }}>
                <Stack.Screen name="index" />
                <Stack.Screen name="station/[slug]" />
                <Stack.Screen name="checkout" />
                <Stack.Screen name="order/[id]" options={{ gestureEnabled: true }} />
                <Stack.Screen name="account" />
                <Stack.Screen name="sign-in" options={{ presentation: "modal" }} />
              </Stack>
            </CartProvider>
            </LocationProvider>
          </StationsProvider>
          </SessionProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
