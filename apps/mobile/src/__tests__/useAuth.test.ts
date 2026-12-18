import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { useAuth } from '../hooks/useAuth';
import { ApiError, request } from '../services/api-client';
import { getCurrentUser } from '../services/auth-client';

jest.mock('../services/auth-client', () => ({
  getCurrentUser: jest.fn(),
}));

const getCurrentUserMock = getCurrentUser as jest.MockedFunction<typeof getCurrentUser>;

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

describe('useAuth', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    getCurrentUserMock.mockRejectedValue(new Error('offline'));
    await AsyncStorage.clear();
  });

  it('starts with no authenticated user while loading, then resolves to null', async () => {
    const { result } = renderHook(() => useAuth());

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.user).toBeNull();
    expect(result.current.accessToken).toBeNull();
  });

  it('restores a previously stored session', async () => {
    await AsyncStorage.setItem('mixmatch.auth', JSON.stringify(AUTH));

    const { result } = renderHook(() => useAuth());

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.user?.email).toBe('alice@test.com');
    expect(result.current.accessToken).toBe('token-abc');
  });

  it('discards a corrupted stored session', async () => {
    await AsyncStorage.setItem('mixmatch.auth', '{not-json');

    const { result } = renderHook(() => useAuth());

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.user).toBeNull();
  });

  it('setAuth persists and exposes the auth state', async () => {
    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    act(() => result.current.setAuth(AUTH));

    expect(result.current.user?.email).toBe('alice@test.com');
    expect(result.current.accessToken).toBe('token-abc');
    await waitFor(async () => {
      const stored = await AsyncStorage.getItem('mixmatch.auth');
      expect(stored).toBe(JSON.stringify(AUTH));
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
      const stored = await AsyncStorage.getItem('mixmatch.auth');
      expect(stored).toBeNull();
    });
  });

  it('validates the stored session with /auth/me and refreshes the user', async () => {
    await AsyncStorage.setItem('mixmatch.auth', JSON.stringify(AUTH));
    getCurrentUserMock.mockResolvedValue({ user: { ...AUTH.user, role: 'ADMIN' } });

    const { result } = renderHook(() => useAuth());

    await waitFor(() => expect(result.current.user?.role).toBe('ADMIN'));
    await waitFor(async () => {
      const stored = JSON.parse((await AsyncStorage.getItem('mixmatch.auth')) ?? 'null');
      expect(stored?.user?.role).toBe('ADMIN');
    });
    expect(getCurrentUserMock).toHaveBeenCalledWith('token-abc');
  });

  it('clears a revoked session when startup validation returns 401', async () => {
    await AsyncStorage.setItem('mixmatch.auth', JSON.stringify(AUTH));
    getCurrentUserMock.mockRejectedValue(new ApiError('Invalid or expired token', { status: 401 }));

    const { result } = renderHook(() => useAuth());

    await waitFor(() => expect(result.current.user).toBeNull());
    await waitFor(async () => {
      expect(await AsyncStorage.getItem('mixmatch.auth')).toBeNull();
    });
  });

  it('logs out when any API request returns 401', async () => {
    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    act(() => result.current.setAuth(AUTH));
    expect(result.current.user).not.toBeNull();

    globalThis.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: () => Promise.resolve({ message: 'Invalid or expired token' }),
    }) as unknown as typeof fetch;

    await act(async () => {
      await expect(request('/payments/account')).rejects.toMatchObject({ status: 401 });
    });

    expect(result.current.user).toBeNull();
    expect(result.current.accessToken).toBeNull();
  });
});
