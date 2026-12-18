import AsyncStorage from '@react-native-async-storage/async-storage';
import type { AuthTokenResponse, AuthUser } from '@mixmatch/shared';
import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { z } from 'zod';

const SECURE_KEY = 'mixmatch.auth';
const LEGACY_KEY = 'mixmatch.auth.legacy';

export const AUTH_STORAGE_VERSION = 1;

const storedUserSchema = z.object({
  id: z.string(),
  email: z.string(),
  role: z.enum(['USER', 'ADMIN', 'ARBITER']),
  displayName: z.string().optional(),
  avatarUrl: z.string().nullable().optional(),
  bio: z.string().nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
  emailVerifiedAt: z.string().nullable().optional(),
});

const storedAuthSchema = z.object({
  version: z.literal(AUTH_STORAGE_VERSION),
  user: storedUserSchema,
  accessToken: z.string().min(1),
});

type StoredAuth = z.infer<typeof storedAuthSchema>;

export interface AuthContextValue {
  user: AuthUser | null;
  accessToken: string | null;
  isLoading: boolean;
  setAuth: (auth: AuthTokenResponse) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function decodeBase64Url(input: string): string | null {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const cleaned = input.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
  let bits = 0;
  let value = 0;
  let output = '';
  for (const character of cleaned) {
    const index = alphabet.indexOf(character);
    if (index === -1) return null;
    value = (value << 6) | index;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      output += String.fromCharCode((value >> bits) & 0xff);
    }
  }
  return output;
}

export function getTokenExpiry(token: string): number | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const payload = decodeBase64Url(parts[1]);
  if (!payload) return null;
  try {
    const parsed = JSON.parse(payload) as { exp?: unknown };
    return typeof parsed.exp === 'number' ? parsed.exp : null;
  } catch {
    return null;
  }
}

function isTokenExpired(token: string, now: number = Date.now()): boolean {
  const expiry = getTokenExpiry(token);
  if (expiry === null) return false;
  return expiry * 1000 <= now;
}

function parseStoredAuth(raw: string): StoredAuth | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    const result = storedAuthSchema.safeParse(parsed);
    if (!result.success) return null;
    if (isTokenExpired(result.data.accessToken)) return null;
    return result.data;
  } catch {
    return null;
  }
}

async function clearStoredSession(): Promise<void> {
  await Promise.allSettled([
    SecureStore.deleteItemAsync(SECURE_KEY),
    AsyncStorage.removeItem(LEGACY_KEY),
  ]);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      let stored: StoredAuth | null = null;
      let shouldClear = false;

      try {
        const raw = await SecureStore.getItemAsync(SECURE_KEY);
        if (raw) {
          stored = parseStoredAuth(raw);
          if (!stored) shouldClear = true;
        }
      } catch {
        stored = null;
      }

      try {
        const legacyRaw = await AsyncStorage.getItem(LEGACY_KEY);
        if (legacyRaw) {
          if (!stored && !shouldClear) {
            const legacy = parseStoredAuth(legacyRaw);
            if (legacy) stored = legacy;
          }
          await AsyncStorage.removeItem(LEGACY_KEY).catch(() => undefined);
        }
      } catch {
        // Legacy storage is best-effort; secure storage stays authoritative.
      }

      if (cancelled) return;

      if (stored) {
        setUser(stored.user);
        setAccessToken(stored.accessToken);
        await SecureStore.setItemAsync(SECURE_KEY, JSON.stringify(stored)).catch(() => undefined);
      } else if (shouldClear) {
        await clearStoredSession();
      }

      if (!cancelled) setIsLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const setAuth = useCallback((auth: AuthTokenResponse) => {
    setUser(auth.user);
    setAccessToken(auth.accessToken);
    const stored: StoredAuth = {
      version: AUTH_STORAGE_VERSION,
      user: auth.user,
      accessToken: auth.accessToken,
    };
    void SecureStore.setItemAsync(SECURE_KEY, JSON.stringify(stored)).catch(() => undefined);
  }, []);

  const logout = useCallback(async () => {
    await SecureStore.deleteItemAsync(SECURE_KEY);
    await AsyncStorage.removeItem(LEGACY_KEY);
    setUser(null);
    setAccessToken(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ user, accessToken, isLoading, setAuth, logout }),
    [user, accessToken, isLoading, setAuth, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
