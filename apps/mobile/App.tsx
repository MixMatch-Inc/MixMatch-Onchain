import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import AuthShell from './src/components/AuthShell';
import OnboardingGate from './src/components/OnboardingScreen';
import PaymentsScreen from './src/components/PaymentsScreen';
import { AuthProvider, useAuth } from './src/hooks/useAuth';
import { listenForNotifications, registerForPushNotifications } from './src/services/notifications';

function AppContent() {
  const { accessToken } = useAuth();

  useEffect(() => {
    if (!accessToken) return;
    void registerForPushNotifications(accessToken);
    return listenForNotifications();
  }, [accessToken]);

  return (
    <AuthShell>
      <OnboardingGate>
        <PaymentsScreen />
        <StatusBar style="auto" />
      </OnboardingGate>
    </AuthShell>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}
