jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

// Auth sessions live in secure storage; the mock mirrors them into the
// AsyncStorage mock so tests can seed and assert sessions under the same key (#1670).
jest.mock('expo-secure-store', () => {
  const AsyncStorage = require('@react-native-async-storage/async-storage');
  return {
    getItemAsync: (key: string) => AsyncStorage.getItem(key),
    setItemAsync: (key: string, value: string) => AsyncStorage.setItem(key, value),
    deleteItemAsync: (key: string) => AsyncStorage.removeItem(key),
  };
});

// Camera mock so QR-scanner surfaces can render outside a device (#1664).
jest.mock('expo-camera', () => ({
  CameraView: () => null,
  useCameraPermissions: () => [{ granted: false, canAskAgain: true }, jest.fn()],
}));
