import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { useAuth } from '../hooks/useAuth';
import { buildAuth } from './helpers/transactions';

const AUTH = buildAuth();
const SESSION_KEY = 'mixmatch.auth';

describe('useAuth', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it('starts loading with no authenticated user, then resolves to null', async () => {
    const { result } = renderHook(() => useAuth());

    // #1670: assert the loading state itself before it settles.
    expect(result.current.isLoading).toBe(true);
    expect(result.current.user).toBeNull();
    expect(result.current.accessToken).toBeNull();

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.user).toBeNull();
    expect(result.current.accessToken).toBeNull();
  });

  it('restores a previously stored session', async () => {
    await AsyncStorage.setItem(SESSION_KEY, JSON.stringify(AUTH));

    const { result } = renderHook(() => useAuth());

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.user?.email).toBe('alice@test.com');
    expect(result.current.user?.role).toBe('USER');
    expect(result.current.accessToken).toBe('token-abc');
  });

  it('two mounted hooks resolve the same stored session consistently', async () => {
    await AsyncStorage.setItem(SESSION_KEY, JSON.stringify(AUTH));

    const first = renderHook(() => useAuth());
    const second = renderHook(() => useAuth());

    await waitFor(() => expect(first.result.current.isLoading).toBe(false));
    await waitFor(() => expect(second.result.current.isLoading).toBe(false));
    expect(first.result.current.accessToken).toBe(second.result.current.accessToken);
    expect(first.result.current.user?.email).toBe(second.result.current.user?.email);
  });

  it('discards a corrupted stored session and clears the stored value', async () => {
    await AsyncStorage.setItem(SESSION_KEY, '{not-json');

    const { result } = renderHook(() => useAuth());

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.user).toBeNull();
    expect(result.current.accessToken).toBeNull();
    // #1670: the corrupt payload must not linger in storage.
    await waitFor(async () => {
      await expect(AsyncStorage.getItem(SESSION_KEY)).resolves.toBeNull();
    });
  });

  it('treats a rejected session read as signed out', async () => {
    const readSpy = jest.spyOn(AsyncStorage, 'getItem').mockRejectedValueOnce(new Error('storage failed'));

    const { result } = renderHook(() => useAuth());

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.user).toBeNull();
    readSpy.mockRestore();
  });

  it('setAuth persists and exposes the auth state even when the write fails', async () => {
    const writeSpy = jest.spyOn(AsyncStorage, 'setItem').mockRejectedValueOnce(new Error('disk full'));

    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    act(() => result.current.setAuth(AUTH));

    // In-memory state is authoritative even if persistence fails (#1670).
    expect(result.current.user?.email).toBe('alice@test.com');
    expect(result.current.accessToken).toBe('token-abc');

    writeSpy.mockRestore();
    await waitFor(async () => {
      const stored = await AsyncStorage.getItem(SESSION_KEY);
      expect(stored).toBeNull();
    });
  });

  it('logout clears the auth state and storage', async () => {
    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    act(() => result.current.setAuth(AUTH));
    expect(result.current.user).not.toBeNull();

    act(() => result.current.logout());

    expect(result.current.user).toBeNull();
    expect(result.current.accessToken).toBeNull();
    await waitFor(async () => {
      const stored = await AsyncStorage.getItem(SESSION_KEY);
      expect(stored).toBeNull();
    });
  });
});
