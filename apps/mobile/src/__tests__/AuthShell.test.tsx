import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Text } from 'react-native';
import AuthShell from '../components/AuthShell';
import { ApiError, request } from '../services/api-client';
import { getCurrentUser, loginUser, registerUser } from '../services/auth-client';

jest.mock('../services/auth-client', () => ({
  getCurrentUser: jest.fn(),
  loginUser: jest.fn(),
  registerUser: jest.fn(),
}));

const getCurrentUserMock = getCurrentUser as jest.MockedFunction<typeof getCurrentUser>;
const loginMock = loginUser as jest.MockedFunction<typeof loginUser>;
const registerMock = registerUser as jest.MockedFunction<typeof registerUser>;

const AUTH = {
  user: {
    id: '1',
    email: 'user@example.com',
    role: 'USER' as const,
    createdAt: '2025-01-01T00:00:00.000Z',
    updatedAt: '2025-01-01T00:00:00.000Z',
  },
  accessToken: 'token',
};

describe('AuthShell', () => {
  beforeEach(async () => {
    loginMock.mockReset();
    registerMock.mockReset();
    getCurrentUserMock.mockReset();
    getCurrentUserMock.mockRejectedValue(new Error('offline'));
    await AsyncStorage.clear();
  });

  it('renders the sign-in form when no session is stored', async () => {
    render(
      <AuthShell>
        <Text>Protected content</Text>
      </AuthShell>,
    );

    await waitFor(() => expect(screen.getByTestId('email-input')).toBeTruthy());
    expect(screen.queryByText('Protected content')).toBeNull();
  });

  it('renders children directly once a session is restored', async () => {
    await AsyncStorage.setItem(
      'mixmatch.auth',
      JSON.stringify({
        user: { id: '1', email: 'alice@test.com', createdAt: '2025-01-01T00:00:00.000Z', updatedAt: '2025-01-01T00:00:00.000Z' },
        accessToken: 'token',
      }),
    );

    render(
      <AuthShell>
        <Text>Protected content</Text>
      </AuthShell>,
    );

    await waitFor(() => expect(screen.getByText('Protected content')).toBeTruthy());
  });

  it('clears a stale error when toggling between sign in and register', async () => {
    loginMock.mockRejectedValue(new Error('Invalid credentials'));

    render(
      <AuthShell>
        <Text>Protected content</Text>
      </AuthShell>,
    );

    await screen.findByTestId('email-input');
    fireEvent.changeText(screen.getByTestId('email-input'), 'user@example.com');
    fireEvent.changeText(screen.getByTestId('password-input'), 'wrong-password');
    fireEvent.press(screen.getByTestId('submit-button'));

    expect(await screen.findByText('Invalid credentials')).toBeTruthy();

    fireEvent.press(screen.getByText("Don't have an account? Register"));

    expect(screen.queryByText('Invalid credentials')).toBeNull();
    expect(screen.getByText('Create Account')).toBeTruthy();
  });

  it('disables the inputs while a submit is in flight', async () => {
    let resolveLogin!: (value: typeof AUTH) => void;
    loginMock.mockReturnValue(
      new Promise((resolve) => {
        resolveLogin = resolve;
      }),
    );

    render(
      <AuthShell>
        <Text>Protected content</Text>
      </AuthShell>,
    );

    await screen.findByTestId('email-input');
    fireEvent.changeText(screen.getByTestId('email-input'), 'user@example.com');
    fireEvent.changeText(screen.getByTestId('password-input'), 'password123');
    fireEvent.press(screen.getByTestId('submit-button'));

    await waitFor(() => expect(screen.getByText('Please wait...')).toBeTruthy());
    expect(screen.getByTestId('email-input').props.editable).toBe(false);
    expect(screen.getByTestId('password-input').props.editable).toBe(false);

    await act(async () => {
      resolveLogin(AUTH);
    });
  });

  it('clears stored credentials after login and logout', async () => {
    loginMock.mockResolvedValue(AUTH);

    render(
      <AuthShell>
        <Text>Protected content</Text>
      </AuthShell>,
    );

    await screen.findByTestId('email-input');
    fireEvent.changeText(screen.getByTestId('email-input'), 'user@example.com');
    fireEvent.changeText(screen.getByTestId('password-input'), 'password123');
    fireEvent.press(screen.getByTestId('submit-button'));

    expect(await screen.findByText('Protected content')).toBeTruthy();

    globalThis.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: () => Promise.resolve({ message: 'Invalid or expired token' }),
    }) as unknown as typeof fetch;

    await act(async () => {
      await expect(request('/payments/account')).rejects.toBeInstanceOf(ApiError);
    });

    await waitFor(() => expect(screen.getByTestId('email-input')).toBeTruthy());
    expect(screen.getByTestId('email-input').props.value).toBe('');
    expect(screen.getByTestId('password-input').props.value).toBe('');
  });
});
