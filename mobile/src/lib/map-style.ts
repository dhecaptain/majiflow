import type { MapStyleElement } from "react-native-maps";

/**
 * Google Maps style (Android) for a delivery map: shops, businesses and
 * transit icons are hidden so town, estate and road names stand out, and
 * water and parks take the brand's soft blues and greens. iOS (Apple Maps)
 * ignores this; it uses `showsPointsOfInterests={false}` instead.
 */
export const DELIVERY_MAP_STYLE: MapStyleElement[] = [
  { featureType: "poi", stylers: [{ visibility: "off" }] },
  { featureType: "poi.park", stylers: [{ visibility: "on" }] },
  { featureType: "poi.park", elementType: "labels", stylers: [{ visibility: "off" }] },
  { featureType: "poi.park", elementType: "geometry", stylers: [{ color: "#dff3e4" }] },
  { featureType: "transit", stylers: [{ visibility: "off" }] },
  { featureType: "road", elementType: "labels.icon", stylers: [{ visibility: "off" }] },
  { featureType: "road.arterial", elementType: "labels.text.fill", stylers: [{ color: "#5a7391" }] },
  { featureType: "road.local", elementType: "labels.text.fill", stylers: [{ color: "#7a8ea6" }] },
  { featureType: "administrative.locality", elementType: "labels.text.fill", stylers: [{ color: "#0b2545" }] },
  { featureType: "administrative.locality", elementType: "labels.text.stroke", stylers: [{ color: "#ffffff" }, { weight: 4 }] },
  { featureType: "administrative.neighborhood", elementType: "labels.text.fill", stylers: [{ color: "#3d5875" }] },
  { featureType: "administrative.neighborhood", elementType: "labels.text.stroke", stylers: [{ color: "#ffffff" }, { weight: 3 }] },
  { featureType: "water", elementType: "geometry", stylers: [{ color: "#bfe3f2" }] },
  { featureType: "water", elementType: "labels.text.fill", stylers: [{ color: "#0097a8" }] },
];
