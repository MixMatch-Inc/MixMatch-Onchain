import { StyleSheet, Text } from 'react-native';

/**
 * Groups a Stellar address into 4-character chunks and emphasises the first
 * and last characters, so a substituted paste is visually obvious (#1676).
 */
export default function GroupedAddress({ value }: { value: string }) {
  const groups = (value.match(/.{1,4}/g) ?? []).join(' ');
  const middle = groups.length > 2 ? groups.slice(1, groups.length - 1) : '';

  return (
    <Text style={styles.grouped} accessibilityLabel={`Recipient address ${value}`} testID="grouped-address">
      <Text style={styles.emphasis}>{value.slice(0, 1)}</Text>
      {middle}
      <Text style={styles.emphasis}>{value.slice(-1)}</Text>
    </Text>
  );
}

const styles = StyleSheet.create({
  grouped: {
    fontFamily: 'monospace',
    fontSize: 14,
    lineHeight: 18,
    letterSpacing: 0.3,
    color: '#111111',
  },
  emphasis: {
    fontWeight: '800',
    fontSize: 15,
  },
});
