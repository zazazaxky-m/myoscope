import { useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ApiError, api, configureApi } from "./api";
import type { Role, TokenResponse, User } from "./types";

// Session model for the web app:
// - the access token (15 min) lives only in memory, never in localStorage;
// - the refresh token is an HttpOnly, SameSite=Strict cookie scoped to /api/v1/auth, which
//   JavaScript cannot read; a page load restores the session with POST /refresh;
// - refreshes are serialised across tabs with the Web Locks API, because the server revokes the
//   whole session when an already-rotated refresh token is presented twice.

/** Why a session ended, so the sign-in page can say so (and not send the next user to the old page). */
export type SessionEnd = "logout" | "expired" | "password_changed";

export type AuthState =
  | { status: "loading"; user: null }
  | { status: "anonymous"; user: null; ended?: SessionEnd }
  | { status: "authenticated"; user: User };

interface AuthContextValue {
  state: AuthState;
  login: (email: string, password: string) => Promise<User>;
  logout: (reason?: SessionEnd) => Promise<void>;
  /** Replace the cached user after a profile update. */
  setUser: (user: User) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const AUTH = "/api/v1/auth";
const LOCK = "myoscope-refresh";
/** Waits between refresh attempts after a transient failure (ms). */
export const REFRESH_RETRIES = [1000, 3000, 8000];

async function withRefreshLock<T>(fn: () => Promise<T>): Promise<T> {
  if (typeof navigator !== "undefined" && navigator.locks?.request) {
    return navigator.locks.request(LOCK, fn) as Promise<T>;
  }
  return fn();
}

export function homePathFor(role: Role): string {
  return role === "patient" ? "/pasien" : role === "doctor" ? "/dokter" : "/admin";
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<AuthState>({ status: "loading", user: null });
  const token = useRef<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const inflight = useRef<Promise<boolean> | null>(null);
  const refreshRef = useRef<() => Promise<boolean>>(async () => false);
  const signedIn = useRef(false);

  const applySession = useCallback((res: TokenResponse) => {
    token.current = res.access_token;
    signedIn.current = true;
    setState({ status: "authenticated", user: res.user });
    window.clearTimeout(timer.current);
    // Refresh one minute before the access token expires.
    const ms = Math.max(30, res.expires_in - 60) * 1000;
    timer.current = window.setTimeout(() => {
      void refreshRef.current();
    }, ms);
  }, []);

  const clearSession = useCallback(
    (ended?: SessionEnd) => {
      token.current = null;
      signedIn.current = false;
      window.clearTimeout(timer.current);
      setState({ status: "anonymous", user: null, ended });
      queryClient.clear();
    },
    [queryClient],
  );

  const refresh = useCallback((): Promise<boolean> => {
    if (inflight.current) return inflight.current;
    inflight.current = withRefreshLock(async () => {
      // Rate limiting (429), a restarting server (5xx) or a network blip must not sign anyone out:
      // retry with backoff. Only a rejected token (401/400/403) ends the session.
      for (let attempt = 0; ; attempt++) {
        try {
          const res = await api<TokenResponse>(`${AUTH}/refresh`, { method: "POST", auth: false });
          applySession(res);
          return true;
        } catch (e) {
          const transient = e instanceof ApiError && (e.status === 0 || e.status === 429 || e.status >= 500);
          if (transient && attempt < REFRESH_RETRIES.length) {
            await new Promise((r) => window.setTimeout(r, REFRESH_RETRIES[attempt]));
            continue;
          }
          // A failed refresh on page load just means "not signed in"; later it means the session ended.
          clearSession(signedIn.current ? "expired" : undefined);
          return false;
        }
      }
    }).finally(() => {
      inflight.current = null;
    });
    return inflight.current;
  }, [applySession, clearSession]);

  useEffect(() => {
    refreshRef.current = refresh;
    configureApi({ getToken: () => token.current, refresh });
    void refresh();
    return () => window.clearTimeout(timer.current);
  }, [refresh]);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await withRefreshLock(() =>
        api<TokenResponse>(`${AUTH}/login`, {
          json: { email, password, refresh_token_transport: "cookie" },
          auth: false,
        }),
      );
      queryClient.clear();
      applySession(res);
      return res.user;
    },
    [applySession, queryClient],
  );

  const logout = useCallback(
    async (reason: SessionEnd = "logout") => {
      try {
        await api<void>(`${AUTH}/logout`, { method: "POST", auth: false });
      } catch {
        // The local session ends regardless; the cookie expires on its own.
      } finally {
        clearSession(reason);
      }
    },
    [clearSession],
  );

  const setUser = useCallback((user: User) => setState({ status: "authenticated", user }), []);

  const value = useMemo(() => ({ state, login, logout, setUser }), [state, login, logout, setUser]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

/** The signed-in user; only for components rendered behind RequireRole. */
export function useUser(): User {
  const { state } = useAuth();
  if (state.status !== "authenticated") throw new Error("useUser needs an authenticated session");
  return state.user;
}
