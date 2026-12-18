import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { createElement } from 'react';
import type { ReactNode } from 'react';
import { AUTH_STORAGE_VERSION, AuthProvider, useAuth } from '../hooks/useAuth';

const AUTH: {
  user: { id: string; email: string; role: 'USER' | 'ADMIN'; createdAt: string; updatedAt: string };
  accessToken: string;
} = {
  user: {
    id: '1',
    email: 'alice@test.com',
    role: 'USER',
    createdAt: '2025-01-01T00:00:00.000Z',
    updatedAt: '2025-01-01T00:00:00.000Z',
  },
  accessToken: 'token-abc',
};

const STORED = {
  version: AUTH_STORAGE_VERSION,
  ...AUTH,
};

const EXPIRED_JWT = 'eyJhbGciOiJub25lIn0.eyJleHAiOjF9.sig';

const wrapper = ({ children }: { children: ReactNode }) => createElement(AuthProvider, null, children);

describe('useAuth', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    getCurrentUserMock.mockRejectedValue(new Error('offline'));
    await AsyncStorage.clear();
  });

  it('starts with no authenticated user while loading, then resolves to null', async () => {
    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.user).toBeNull();
    expect(result.current.accessToken).toBeNull();
  });

  it('restores a previously stored versioned session', async () => {
    await AsyncStorage.setItem('mixmatch.auth', JSON.stringify(STORED));

    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.user?.email).toBe('alice@test.com');
    expect(result.current.accessToken).toBe('token-abc');
  });

  it('discards a corrupted stored session and clears storage', async () => {
    await AsyncStorage.setItem('mixmatch.auth', '{not-json');

    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.user).toBeNull();
    await waitFor(async () => {
      expect(await AsyncStorage.getItem('mixmatch.auth')).toBeNull();
    });
  });

  it('discards an old-version stored session and clears storage', async () => {
    await AsyncStorage.setItem('mixmatch.auth', JSON.stringify({ ...STORED, version: 0 }));

    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.user).toBeNull();
    await waitFor(async () => {
      expect(await AsyncStorage.getItem('mixmatch.auth')).toBeNull();
    });
  });

  it('discards an expired JWT session and clears storage', async () => {
    await AsyncStorage.setItem(
      'mixmatch.auth',
      JSON.stringify({ ...STORED, accessToken: EXPIRED_JWT }),
    );

    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.user).toBeNull();
    await waitFor(async () => {
      expect(await AsyncStorage.getItem('mixmatch.auth')).toBeNull();
    });
  });

  it('setAuth persists a versioned session and exposes the auth state', async () => {
    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    act(() => result.current.setAuth(AUTH));

    expect(result.current.user?.email).toBe('alice@test.com');
    expect(result.current.accessToken).toBe('token-abc');
    await waitFor(async () => {
      const stored = await AsyncStorage.getItem('mixmatch.auth');
      expect(stored).toBe(JSON.stringify(STORED));
    });
  });

  it('keeps the in-memory token authoritative while persistence is delayed', async () => {
    const setItemMock = AsyncStorage.setItem as jest.Mock;
    let releasePersistence!: () => void;
    setItemMock.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          releasePersistence = resolve;
        }),
    );

    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    act(() => result.current.setAuth(AUTH));

    expect(result.current.accessToken).toBe('token-abc');
    expect(result.current.user?.email).toBe('alice@test.com');

    releasePersistence();
  });

  it('logout clears the auth state and storage', async () => {
    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    act(() => result.current.setAuth(AUTH));
    expect(result.current.user).not.toBeNull();

    await act(async () => {
      await result.current.logout();
    });

    expect(result.current.user).toBeNull();
    expect(result.current.accessToken).toBeNull();
    await waitFor(async () => {
      expect(await AsyncStorage.getItem('mixmatch.auth')).toBeNull();
    });
  });

  it('handles a rejected session read without throwing', async () => {
    (AsyncStorage.getItem as jest.Mock).mockRejectedValueOnce(new Error('read failed'));

    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.user).toBeNull();
    expect(result.current.accessToken).toBeNull();
  });

  it('does not clear state when storage removal fails on logout', async () => {
    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    act(() => result.current.setAuth(AUTH));

    (AsyncStorage.removeItem as jest.Mock).mockRejectedValueOnce(new Error('remove failed'));

    await act(async () => {
      await expect(result.current.logout()).rejects.toThrow('remove failed');
    });

    expect(result.current.user?.email).toBe('alice@test.com');
    expect(result.current.accessToken).toBe('token-abc');
  });
});
