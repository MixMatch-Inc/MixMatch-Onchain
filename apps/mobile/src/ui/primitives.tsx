import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type StyleProp, type TextInputProps, type TextStyle, type ViewStyle } from 'react-native';
import type { Palette } from '../palette';
import { useTheme } from '../theme-context';

/**
 * Shared Button, Input and Screen primitives (#1678). Every screen composes
 * these instead of re-declaring colours, disabled styles and accessibility
 * props, so the drift between AuthShell, QrScanner, SendPaymentForm and
 * PaymentsScreen disappears as call sites adopt them.
 */
export function Button({
  label,
  onPress,
  disabled = false,
  testID,
  variant = 'primary',
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
  variant?: 'primary' | 'secondary';
}) {
  const { colors } = useTheme();
  const styles = makeStyles(colors);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      style={[
        styles.button,
        variant === 'secondary' && styles.buttonSecondary,
        disabled && styles.buttonDisabled,
      ]}
    >
      <Text style={[styles.buttonText, variant === 'secondary' && styles.buttonTextSecondary]}>{label}</Text>
    </Pressable>
  );
}

export function Input({ label, error, style, ...rest }: TextInputProps & { label?: string; error?: string | null }) {
  const { colors } = useTheme();
  const styles = makeStyles(colors);

  return (
    <View style={styles.inputWrap}>
      {label ? <Text style={styles.inputLabel}>{label}</Text> : null}
      <TextInput
        placeholderTextColor={colors.placeholder}
        {...rest}
        style={[styles.input, style as StyleProp<TextStyle>]}
      />
      {error ? (
        <Text style={styles.inputError} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

export function Screen({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  const styles = makeStyles(colors);

  return <View style={[styles.screen, style]}>{children}</View>;
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: c.background, paddingHorizontal: 16 },
    button: {
      backgroundColor: c.primary,
      borderRadius: 8,
      paddingVertical: 14,
      paddingHorizontal: 20,
      alignItems: 'center',
    },
    buttonSecondary: {
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.border,
    },
    buttonDisabled: { opacity: 0.5 },
    buttonText: { color: c.primaryText, fontSize: 16, fontWeight: '600' },
    buttonTextSecondary: { color: c.text },
    inputWrap: { marginBottom: 12 },
    inputLabel: { fontSize: 14, color: c.textMuted, marginBottom: 4 },
    input: {
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 8,
      padding: 12,
      fontSize: 16,
      color: c.text,
    },
    inputError: { color: c.error, fontSize: 12, marginTop: 4 },
  });
