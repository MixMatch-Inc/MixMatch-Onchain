import AsyncStorage from '@react-native-async-storage/async-storage';
import type { AuthTokenResponse, AuthUser } from '@mixmatch/shared';
import * as SecureStore from 'expo-secure-store';
import { useCallback, useEffect, useState } from 'react';
import { registerAuthRefresh } from '../services/api-client';
import { refreshAccessToken } from '../services/auth-client';
import { logger } from '../services/logger';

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

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      let stored: StoredAuth | null = null;
      try {
        const raw = await SecureStore.getItemAsync(SECURE_KEY);
        if (raw) stored = JSON.parse(raw) as StoredAuth;
      } catch (err) {
        // #1674: previously this failure vanished without a trace.
        logger.warn('session read failed', { error: err instanceof Error ? err.name : 'unknown' });
        stored = null;
      }
      const legacy = await AsyncStorage.getItem(LEGACY_KEY);
      if (legacy) {
        try {
          stored = stored ?? (JSON.parse(legacy) as StoredAuth);
        } catch (err) {
          logger.warn('legacy session discarded', { error: err instanceof Error ? err.name : 'unknown' });
          stored = null;
        }
        await AsyncStorage.removeItem(LEGACY_KEY);
      }
      if (cancelled) return;
      if (stored?.user && stored.accessToken) {
        setUser(stored.user);
        setAccessToken(stored.accessToken);
        await SecureStore.setItemAsync(SECURE_KEY, JSON.stringify(stored)).catch((err) => {
          logger.warn('session persist failed', { error: err instanceof Error ? err.name : 'unknown' });
        });
      }
      setIsLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const setAuth = useCallback((auth: AuthTokenResponse) => {
    void SecureStore.setItemAsync(SECURE_KEY, JSON.stringify(auth)).catch((err) => {
      logger.warn('session persist failed', { error: err instanceof Error ? err.name : 'unknown' });
    });
    setUser(auth.user);
    setAccessToken(auth.accessToken);
  }, []);

  const logout = useCallback(() => {
    void SecureStore.deleteItemAsync(SECURE_KEY).catch((err) => {
      logger.warn('session delete failed', { error: err instanceof Error ? err.name : 'unknown' });
    });
    void AsyncStorage.removeItem(LEGACY_KEY);
    setUser(null);
    setAccessToken(null);
  }, []);

  /** Refresh flow (#1675): rotate once, single-flight, and end the session if rotation fails. */
  const refresh = useCallback(async (): Promise<string | null> => {
    try {
      const next = await refreshAccessToken();
      setAuth(next);
      return next.accessToken;
    } catch (err) {
      logger.warn('session refresh failed, signing out', { error: err instanceof Error ? err.name : 'unknown' });
      logout();
      return null;
    }
  }, [setAuth, logout]);

  useEffect(() => {
    registerAuthRefresh(refresh);
    return () => registerAuthRefresh(null);
  }, [refresh]);

  return { user, accessToken, isLoading, setAuth, refresh, logout };
}
