import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Text } from 'react-native';
import AuthShell from '../components/AuthShell';
import { loginUser, registerUser } from '../services/auth-client';

jest.mock('../services/auth-client', () => ({
  loginUser: jest.fn(),
  registerUser: jest.fn(),
}));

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
    jest.clearAllMocks();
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
