import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Text } from 'react-native';
import AuthShell from '../components/AuthShell';
import { AUTH_STORAGE_VERSION, AuthProvider } from '../hooks/useAuth';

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
      <AuthProvider>
        <AuthShell>
          <Text>Protected content</Text>
        </AuthShell>
      </AuthProvider>,
    );

    await waitFor(() => expect(screen.getByTestId('email-input')).toBeTruthy());
    expect(screen.queryByText('Protected content')).toBeNull();
  });

  it('renders children directly once a session is restored', async () => {
    await AsyncStorage.setItem(
      'mixmatch.auth',
      JSON.stringify({
        version: AUTH_STORAGE_VERSION,
        user: {
          id: '1',
          email: 'alice@test.com',
          role: 'USER',
          createdAt: '2025-01-01T00:00:00.000Z',
          updatedAt: '2025-01-01T00:00:00.000Z',
        },
        accessToken: 'token',
      }),
    );

    render(
      <AuthProvider>
        <AuthShell>
          <Text>Protected content</Text>
        </AuthShell>
      </AuthProvider>,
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

  it('rejects invalid input locally with field-level messages', async () => {
    render(
      <AuthShell>
        <Text>Protected content</Text>
      </AuthShell>,
    );

    await screen.findByTestId('email-input');
    fireEvent.press(screen.getByText("Don't have an account? Register"));
    fireEvent.changeText(screen.getByTestId('email-input'), 'not-an-email');
    fireEvent.changeText(screen.getByTestId('password-input'), 'short');
    fireEvent.press(screen.getByTestId('submit-button'));

    expect(await screen.findByTestId('email-error')).toBeTruthy();
    expect(screen.getByTestId('password-error')).toBeTruthy();
    expect(registerMock).not.toHaveBeenCalled();
  });

  it('trims and lowercases the email before calling the auth client', async () => {
    loginMock.mockResolvedValue(AUTH);

    render(
      <AuthShell>
        <Text>Protected content</Text>
      </AuthShell>,
    );

    await screen.findByTestId('email-input');
    fireEvent.changeText(screen.getByTestId('email-input'), '  USER@Example.com  ');
    fireEvent.changeText(screen.getByTestId('password-input'), 'password123');
    fireEvent.press(screen.getByTestId('submit-button'));

    await waitFor(() =>
      expect(loginMock).toHaveBeenCalledWith({ email: 'user@example.com', password: 'password123' }),
    );
  });
});
