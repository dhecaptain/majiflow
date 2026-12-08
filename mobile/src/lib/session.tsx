import * as SecureStore from "expo-secure-store";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import { API_URL } from "@/lib/api";

/**
 * The signed-in customer.
 *
 * Customers sign in with their phone number and a code sent by SMS, as on the
 * website. The server hands the app a session token, kept in the phone's
 * secure storage (Keychain / Keystore) and sent as a bearer header. Signing
 * in is optional: guests can still order, and their orders move into the
 * account when they sign in with the same number.
 */

export interface User {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  role: "customer" | "business_owner" | "operations";
}

const TOKEN_KEY = "mf.session.token";
const USER_KEY = "mf.session.user";

/** The current token, readable outside React for the order and account calls. */
let currentToken: string | null = null;

/** Headers that sign a request in, or none for a guest. */
export function authHeaders(): Record<string, string> {
  return currentToken ? { Authorization: `Bearer ${currentToken}` } : {};
}

export type CodeRequest =
  | { ok: true; isNew: boolean; resendAfterSeconds: number; devCode?: string }
  | { ok: false; error: string };

export type Result = { ok: true } | { ok: false; error: string };

type SessionValue = {
  status: "loading" | "signedOut" | "signedIn";
  user: User | null;
  requestCode: (phone: string) => Promise<CodeRequest>;
  verifyCode: (input: { phone: string; code: string; name?: string }) => Promise<Result>;
  signOut: () => Promise<void>;
  /** Call when the server answers 401: the session ended elsewhere. */
  expire: () => Promise<void>;
};

const SessionContext = createContext<SessionValue | null>(null);

async function post(path: string, body: unknown) {
  try {
    const res = await fetch(`${API_URL}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", ...authHeaders() },
      body: JSON.stringify(body),
    });
    const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    return { res, json };
  } catch {
    return { res: null, json: null };
  }
}

const OFFLINE = "You seem to be offline. Check your connection and try again.";

async function persist(token: string | null, user: User | null) {
  currentToken = token;
  try {
    if (token && user) {
      await SecureStore.setItemAsync(TOKEN_KEY, token);
      await SecureStore.setItemAsync(USER_KEY, JSON.stringify(user));
    } else {
      await SecureStore.deleteItemAsync(TOKEN_KEY);
      await SecureStore.deleteItemAsync(USER_KEY);
    }
  } catch {
    // Secure storage unavailable: the session lasts until the app closes.
  }
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<SessionValue["status"]>("loading");
  const [user, setUser] = useState<User | null>(null);

  const apply = useCallback(async (token: string | null, next: User | null) => {
    await persist(token, next);
    setUser(next);
    setStatus(next ? "signedIn" : "signedOut");
  }, []);

  // On launch: use the saved session straight away, then ask the server
  // whether it is still good (this also keeps an active session alive).
  useEffect(() => {
    let alive = true;
    (async () => {
      const token = await SecureStore.getItemAsync(TOKEN_KEY).catch(() => null);
      const saved = await SecureStore.getItemAsync(USER_KEY).catch(() => null);
      if (!alive) return;
      if (!token || !saved) return apply(null, null);
      currentToken = token;
      setUser(JSON.parse(saved) as User);
      setStatus("signedIn");
      try {
        const res = await fetch(`${API_URL}/api/auth/session`, { headers: { Accept: "application/json", ...authHeaders() } });
        const json = (await res.json()) as { user: User | null };
        if (!alive || !res.ok) return;
        await apply(json.user?.role === "customer" ? token : null, json.user?.role === "customer" ? json.user : null);
      } catch {
        // Offline: keep the saved session; the next call will tell.
      }
    })();
    return () => {
      alive = false;
    };
  }, [apply]);

  const requestCode = useCallback(async (phone: string): Promise<CodeRequest> => {
    const { res, json } = await post("/api/auth/otp/request", { phone });
    if (!res) return { ok: false, error: OFFLINE };
    if (!res.ok || !json) {
      const field = (json?.fields as Record<string, string> | undefined)?.phone;
      return { ok: false, error: field ?? (json?.error as string) ?? "We couldn't send the code. Try again shortly." };
    }
    return {
      ok: true,
      isNew: json.status === "new",
      resendAfterSeconds: Number(json.resendAfterSeconds) || 60,
      ...(typeof json.devCode === "string" ? { devCode: json.devCode } : {}),
    };
  }, []);

  const verifyCode = useCallback(
    async ({ phone, code, name }: { phone: string; code: string; name?: string }): Promise<Result> => {
      const { res, json } = await post("/api/auth/otp/verify", { phone, code, name, client: "app" });
      if (!res) return { ok: false, error: OFFLINE };
      const token = json?.token;
      const next = json?.user as User | undefined;
      if (!res.ok || typeof token !== "string" || !next) {
        return { ok: false, error: (json?.error as string) ?? "We couldn't sign you in. Try again." };
      }
      await apply(token, next);
      return { ok: true };
    },
    [apply]
  );

  const signOut = useCallback(async () => {
    // Ends the session on the server too, so the token is useless if copied.
    await post("/api/auth/logout", {});
    await apply(null, null);
  }, [apply]);

  const expire = useCallback(() => apply(null, null), [apply]);

  const value = useMemo(
    () => ({ status, user, requestCode, verifyCode, signOut, expire }),
    [status, user, requestCode, verifyCode, signOut, expire]
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useSession must be used inside SessionProvider");
  return value;
}
