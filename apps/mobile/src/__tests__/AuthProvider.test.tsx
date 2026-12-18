import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Text, TouchableOpacity } from 'react-native';
import { AuthProvider, useAuth } from '../hooks/useAuth';

const AUTH = {
  user: {
    id: '1',
    email: 'alice@test.com',
    role: 'USER' as const,
    createdAt: '2025-01-01T00:00:00.000Z',
    updatedAt: '2025-01-01T00:00:00.000Z',
  },
  accessToken: 'token-abc',
};

function UserLabel({ testID }: { testID: string }) {
  const { user } = useAuth();
  return <Text testID={testID}>{user?.email ?? 'signed-out'}</Text>;
}

function LoginButton() {
  const { setAuth } = useAuth();
  return (
    <TouchableOpacity testID="login-button" onPress={() => setAuth(AUTH)}>
      <Text>Log in</Text>
    </TouchableOpacity>
  );
}

function LogoutButton() {
  const { logout } = useAuth();
  return (
    <TouchableOpacity testID="logout-button" onPress={() => void logout()}>
      <Text>Log out</Text>
    </TouchableOpacity>
  );
}

describe('AuthProvider', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it('shares a single auth state between all consumers', async () => {
    render(
      <AuthProvider>
        <UserLabel testID="user-a" />
        <UserLabel testID="user-b" />
        <LoginButton />
        <LogoutButton />
      </AuthProvider>,
    );

    await waitFor(() => expect(screen.getByTestId('user-a').props.children).toBe('signed-out'));
    expect(screen.getByTestId('user-b').props.children).toBe('signed-out');

    fireEvent.press(screen.getByTestId('login-button'));
    await waitFor(() => expect(screen.getByTestId('user-a').props.children).toBe('alice@test.com'));
    expect(screen.getByTestId('user-b').props.children).toBe('alice@test.com');

    await act(async () => {
      fireEvent.press(screen.getByTestId('logout-button'));
    });
    await waitFor(() => expect(screen.getByTestId('user-a').props.children).toBe('signed-out'));
    expect(screen.getByTestId('user-b').props.children).toBe('signed-out');
    await waitFor(async () => {
      expect(await AsyncStorage.getItem('mixmatch.auth')).toBeNull();
    });
  });
});
