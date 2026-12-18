import AsyncStorage from '@react-native-async-storage/async-storage';
import type { AuthTokenResponse, AuthUser } from '@mixmatch/shared';
import * as SecureStore from 'expo-secure-store';
import { useCallback, useEffect, useState } from 'react';
import { ApiError, registerUnauthorizedHandler } from '../services/api-client';
import { getCurrentUser } from '../services/auth-client';

const SECURE_KEY = 'mixmatch.auth';
const LEGACY_KEY = 'mixmatch.auth.legacy';

interface StoredAuth {
  user: AuthUser;
  accessToken: string;
}

export function useAuth() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const clearSession = useCallback(() => {
    void SecureStore.deleteItemAsync(SECURE_KEY).catch(() => undefined);
    void AsyncStorage.removeItem(LEGACY_KEY).catch(() => undefined);
    setUser(null);
    setAccessToken(null);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      let stored: StoredAuth | null = null;
      try {
        const raw = await SecureStore.getItemAsync(SECURE_KEY);
        if (raw) stored = JSON.parse(raw) as StoredAuth;
      } catch {
        stored = null;
      }
      try {
        const legacy = await AsyncStorage.getItem(LEGACY_KEY);
        if (legacy) {
          try {
            const parsed = JSON.parse(legacy) as StoredAuth;
            stored = stored ?? parsed;
          } catch {
            // Ignore a corrupt legacy entry; secure storage remains authoritative.
          }
          await AsyncStorage.removeItem(LEGACY_KEY).catch(() => undefined);
        }
      } catch {
        // Ignore legacy storage read failures.
      }
      if (cancelled) return;
      if (stored?.user && stored.accessToken) {
        setUser(stored.user);
        setAccessToken(stored.accessToken);
        setIsLoading(false);

        // Validate the restored session against /auth/me (#1564).
        try {
          const { user: currentUser } = await getCurrentUser(stored.accessToken);
          if (cancelled) return;
          setUser(currentUser);
          await SecureStore.setItemAsync(
            SECURE_KEY,
            JSON.stringify({ user: currentUser, accessToken: stored.accessToken }),
          ).catch(() => undefined);
        } catch (err) {
          if (cancelled) return;
          if (err instanceof ApiError && err.status === 401) {
            clearSession();
          }
        }
        return;
      }
      setIsLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [clearSession]);

  useEffect(() => {
    return registerUnauthorizedHandler(() => {
      clearSession();
    });
  }, [clearSession]);

  const setAuth = useCallback((auth: AuthTokenResponse) => {
    void SecureStore.setItemAsync(SECURE_KEY, JSON.stringify(auth)).catch(() => undefined);
    setUser(auth.user);
    setAccessToken(auth.accessToken);
  }, []);

  return { user, accessToken, isLoading, setAuth, logout: clearSession };
}
