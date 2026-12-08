import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";

import { fetchStations, type Station } from "@/lib/api";

type StationsState =
  | { status: "loading"; stations: Station[] }
  | { status: "ready"; stations: Station[] }
  | { status: "error"; stations: Station[]; error: string };

type StationsValue = StationsState & { reload: () => void; bySlug: (slug: string) => Station | undefined };

const StationsContext = createContext<StationsValue | null>(null);

/** Loads the station catalog once for the whole app; screens read it from here. */
export function StationsProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<StationsState>({ status: "loading", stations: [] });
  const controller = useRef<AbortController | null>(null);

  /** Fetch the catalog; state changes only when the request settles. */
  const fetchInto = useCallback(() => {
    controller.current?.abort();
    const ac = new AbortController();
    controller.current = ac;
    fetchStations(ac.signal)
      .then((stations) => setState({ status: "ready", stations }))
      .catch((error: Error) => {
        if (error.name === "AbortError") return;
        setState((s) => ({ status: "error", stations: s.stations, error: error.message }));
      });
  }, []);

  // The first load starts in the "loading" state already.
  useEffect(() => {
    fetchInto();
    return () => controller.current?.abort();
  }, [fetchInto]);

  const load = useCallback(() => {
    setState((s) => ({ status: "loading", stations: s.stations }));
    fetchInto();
  }, [fetchInto]);

  const bySlug = useCallback((slug: string) => state.stations.find((s) => s.slug === slug), [state.stations]);

  return <StationsContext.Provider value={{ ...state, reload: load, bySlug }}>{children}</StationsContext.Provider>;
}

export function useStations() {
  const value = useContext(StationsContext);
  if (!value) throw new Error("useStations must be used inside StationsProvider");
  return value;
}
