import Constants from 'expo-constants';
import * as Application from 'expo-application';
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useEffect, useState } from 'react';

export interface DiagnosticsScreenProps {
  apiBaseUrl: string;
  stellarNetwork: string;
  /** Last known SSE stream state reported by the payments screen. */
  lastStreamState?: 'connected' | 'disconnected' | 'unknown';
  onClose?: () => void;
}

/** Strips token query params so a diagnostics block never leaks credentials (#1683). */
export function redactUrl(url: string): string {
  return url.replace(/([?&])(token|jwt|session)=[^&]+/gi, '$1$2=[redacted]');
}

/**
 * Analytics-free support diagnostics (#1683): app version, build number,
 * runtime/native version, OS/device, API host and Stellar network, plus the
 * last stream state. The whole block is copyable so users can paste it into a
 * bug report; no identifiers beyond the platform are included.
 */
export default function DiagnosticsScreen({
  apiBaseUrl,
  stellarNetwork,
  lastStreamState = 'unknown',
  onClose,
}: DiagnosticsScreenProps) {
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'unavailable'>('idle');

  const rows: Array<[string, string]> = [
    ['App version', Application.nativeApplicationVersion ?? 'unknown'],
    ['Build number', Application.nativeBuildVersion ?? Constants.expoConfig?.ios?.buildNumber?.toString() ?? 'unknown'],
    ['Runtime version', String(Constants.expoConfig?.runtimeVersion ?? 'appVersion')],
    ['Platform', `${Platform.OS} ${Platform.Version}`],
    ['API host', redactUrl(apiBaseUrl)],
    ['Stellar network', stellarNetwork],
    ['Last stream state', lastStreamState],
  ];

  const block = rows.map(([label, value]) => `${label}: ${value}`).join('\n');

  useEffect(() => {
    if (copyState === 'idle') return;
    const timer = setTimeout(() => setCopyState('idle'), 2000);
    return () => clearTimeout(timer);
  }, [copyState]);

  const copyDiagnostics = async () => {
    try {
      const clipboard = require('expo-clipboard');
      await clipboard.setStringAsync(block);
      setCopyState('copied');
    } catch {
      setCopyState('unavailable');
    }
  };

  return (
    <View style={styles.container}>
      <Text accessibilityRole="header" style={styles.heading}>Support diagnostics</Text>
      <Text selectable testID="diagnostics-block" style={styles.block}>
        {block}
      </Text>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel="Copy diagnostics"
        style={styles.button}
        onPress={() => void copyDiagnostics()}
        testID="copy-diagnostics-button"
      >
        <Text style={styles.buttonText}>
          {copyState === 'copied' ? 'Copied' : copyState === 'unavailable' ? 'Clipboard unavailable' : 'Copy diagnostics'}
        </Text>
      </TouchableOpacity>
      {onClose ? (
        <TouchableOpacity accessibilityRole="button" style={styles.link} onPress={onClose} testID="close-diagnostics-button">
          <Text style={styles.linkText}>Close</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { padding: 24, gap: 12 },
  heading: { fontSize: 20, fontWeight: '700' },
  block: { fontFamily: 'monospace', fontSize: 13, color: '#374151', lineHeight: 20 },
  button: { backgroundColor: '#1e3a8a', borderRadius: 8, paddingVertical: 12, alignItems: 'center', marginTop: 8 },
  buttonText: { color: '#fff', fontWeight: '600' },
  link: { paddingVertical: 8, alignItems: 'center' },
  linkText: { color: '#0b5fd1' },
});
