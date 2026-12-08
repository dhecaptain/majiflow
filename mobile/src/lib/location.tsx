import * as Location from "expo-location";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Linking } from "react-native";

import { API_URL } from "@/lib/api";

/**
 * Where the customer is, shared by the map, station pages and checkout. The
 * app asks for location once on first launch (like any delivery app); a
 * customer who says no can turn it on later from the map or checkout.
 */
export interface Fix {
  lat: number;
  lng: number;
  accuracy?: number;
  at: string;
}

/** Address parts for a point, from the backend's reverse geocoder. */
export interface Place {
  street?: string;
  estate?: string;
  city?: string;
  building?: string;
  area?: string;
}

export type LocationStatus = "checking" | "locating" | "ready" | "denied" | "blocked" | "error" | "idle";

interface LocationValue {
  fix: Fix | null;
  place: Place | null;
  status: LocationStatus;
  /** Ask (if needed) and find the customer. Resolves to the new fix, or null. */
  locate: () => Promise<Fix | null>;
  /** Permission was refused for good: only the phone's settings can change it. */
  openSettings: () => void;
}

const LocationContext = createContext<LocationValue | null>(null);

export async function reverseGeocode(fix: Pick<Fix, "lat" | "lng" | "accuracy">): Promise<Place | null> {
  try {
    const params = new URLSearchParams({ lat: String(fix.lat), lng: String(fix.lng) });
    if (fix.accuracy) params.set("accuracy", String(Math.round(fix.accuracy)));
    const res = await fetch(`${API_URL}/api/geocode?${params}`, { headers: { Accept: "application/json" } });
    if (!res.ok) return null;
    const json = (await res.json()) as { result?: Place | null };
    return json.result ?? null;
  } catch {
    return null;
  }
}

export function LocationProvider({ children }: { children: ReactNode }) {
  const [fix, setFix] = useState<Fix | null>(null);
  const [place, setPlace] = useState<Place | null>(null);
  const [status, setStatus] = useState<LocationStatus>("checking");
  const busy = useRef<Promise<Fix | null> | null>(null);

  const locate = useCallback(() => {
    if (busy.current) return busy.current;
    const run = (async (): Promise<Fix | null> => {
      try {
        let permission = await Location.getForegroundPermissionsAsync();
        if (!permission.granted && permission.canAskAgain) {
          permission = await Location.requestForegroundPermissionsAsync();
        }
        if (!permission.granted) {
          setStatus(permission.canAskAgain ? "denied" : "blocked");
          return null;
        }
        setStatus("locating");
        const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
        const next: Fix = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy ?? undefined,
          at: new Date(pos.timestamp).toISOString(),
        };
        setFix(next);
        setStatus("ready");
        reverseGeocode(next).then((p) => setPlace(p));
        return next;
      } catch {
        setStatus("error");
        return null;
      } finally {
        busy.current = null;
      }
    })();
    busy.current = run;
    return run;
  }, []);

  // First launch: find the customer straight away.
  useEffect(() => {
    void locate();
  }, [locate]);

  const openSettings = useCallback(() => void Linking.openSettings(), []);

  return (
    <LocationContext.Provider value={{ fix, place, status, locate, openSettings }}>{children}</LocationContext.Provider>
  );
}

export function useLocation() {
  const value = useContext(LocationContext);
  if (!value) throw new Error("useLocation must be used inside LocationProvider");
  return value;
}
