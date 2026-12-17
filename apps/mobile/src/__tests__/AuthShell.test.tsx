import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Text } from 'react-native';
import AuthShell from '../components/AuthShell';
import { loginUser, registerUser } from '../services/auth-client';
import { buildAuth, buildTransaction } from './helpers/transactions';

jest.mock('../services/auth-client', () => ({
  registerUser: jest.fn(),
  loginUser: jest.fn(),
}));

jest.mock('../services/settings-client', () => ({
  startSocialLogin: jest.fn(),
}));

const mockedLoginUser = loginUser as jest.Mock;
const mockedRegisterUser = registerUser as jest.Mock;

describe('AuthShell', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    jest.resetAllMocks();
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
    // #1670: the fixture carries `role` like the useAuth fixture and `AuthUser`.
    await AsyncStorage.setItem('mixmatch.auth', JSON.stringify(buildAuth()));

    render(
      <AuthShell>
        <Text>Protected content</Text>
      </AuthShell>,
    );

    await waitFor(() => expect(screen.getByText('Protected content')).toBeTruthy());
  });

  it('switches between sign-in and register copy with the toggle', async () => {
    render(
      <AuthShell>
        <Text>Protected content</Text>
      </AuthShell>,
    );

    await waitFor(() => expect(screen.getByText('Sign In')).toBeTruthy());
    fireEvent.press(screen.getByText("Don't have an account? Register"));
    expect(screen.getByText('Create Account')).toBeTruthy();
  });

  it('signs in with the entered credentials and shows children', async () => {
    mockedLoginUser.mockResolvedValue(buildAuth());

    render(
      <AuthShell>
        <Text>Protected content</Text>
      </AuthShell>,
    );

    await waitFor(() => expect(screen.getByTestId('email-input')).toBeTruthy());
    fireEvent.changeText(screen.getByTestId('email-input'), 'alice@test.com');
    fireEvent.changeText(screen.getByTestId('password-input'), 'password123');
    fireEvent.press(screen.getByTestId('submit-button'));

    await waitFor(() => expect(mockedLoginUser).toHaveBeenCalledWith({ email: 'alice@test.com', password: 'password123' }));
    await waitFor(() => expect(screen.getByText('Protected content')).toBeTruthy());
  });

  it('registers a new account through the same form when toggled', async () => {
    mockedRegisterUser.mockResolvedValue(buildAuth({ accessToken: 'token-new' }));

    render(
      <AuthShell>
        <Text>Protected content</Text>
      </AuthShell>,
    );

    await waitFor(() => expect(screen.getByTestId('email-input')).toBeTruthy());
    fireEvent.press(screen.getByText("Don't have an account? Register"));
    fireEvent.changeText(screen.getByTestId('email-input'), 'new@test.com');
    fireEvent.changeText(screen.getByTestId('password-input'), 'password123');
    fireEvent.press(screen.getByTestId('submit-button'));

    await waitFor(() =>
      expect(mockedRegisterUser).toHaveBeenCalledWith({ email: 'new@test.com', password: 'password123' }),
    );
    await waitFor(() => expect(screen.getByText('Protected content')).toBeTruthy());
  });

  it('shows the error copy when sign-in fails and keeps the form mounted', async () => {
    mockedLoginUser.mockRejectedValue(new Error('Invalid credentials'));

    render(
      <AuthShell>
        <Text>Protected content</Text>
      </AuthShell>,
    );

    await waitFor(() => expect(screen.getByTestId('email-input')).toBeTruthy());
    fireEvent.changeText(screen.getByTestId('email-input'), 'alice@test.com');
    fireEvent.changeText(screen.getByTestId('password-input'), 'password123');
    fireEvent.press(screen.getByTestId('submit-button'));

    await waitFor(() => expect(screen.getByText('Invalid credentials')).toBeTruthy());
    expect(screen.getByTestId('email-input')).toBeTruthy();
    expect(screen.queryByText('Protected content')).toBeNull();
  });

  it('renders the social sign-in entry points alongside the form', async () => {
    render(
      <AuthShell>
        <Text>Protected content</Text>
      </AuthShell>,
    );

    await waitFor(() => expect(screen.getByTestId('google-signin-button')).toBeTruthy());
    expect(screen.getByTestId('apple-signin-button')).toBeTruthy();
  });

  it('does not couple to payment fixtures unrelated to auth', () => {
    // Guards the shared helper: an auth fixture and a transaction fixture are
    // distinct shapes consumed by different suites (#1671).
    expect(buildTransaction()).not.toEqual(buildAuth());
  });
});
