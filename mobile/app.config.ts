import type { ConfigContext, ExpoConfig } from "expo/config";

/**
 * Build-time settings layered on top of app.json.
 *
 * Android draws the map with Google Maps, which needs an API key in builds
 * made outside Expo Go. The key comes from the environment
 * (GOOGLE_MAPS_ANDROID_API_KEY, stored as an EAS environment variable) so it
 * never lands in git. iOS uses Apple Maps and needs no key.
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  const mapsKey = process.env.GOOGLE_MAPS_ANDROID_API_KEY?.trim();

  if (!mapsKey && process.env.EAS_BUILD_PLATFORM === "android") {
    console.warn(
      "GOOGLE_MAPS_ANDROID_API_KEY is not set: the map will be blank in this Android build. See mobile/README.md."
    );
  }

  return {
    ...config,
    name: config.name ?? "MajiFlow",
    slug: config.slug ?? "majiflow",
    plugins: [
      ...(config.plugins ?? []),
      ["react-native-maps", mapsKey ? { androidGoogleMapsApiKey: mapsKey } : {}],
    ],
  };
};
