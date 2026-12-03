import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';

export type Bar = { key: string; label: string; value: number; display: string };

/** Horizontal bars as plain Views sized by share of the largest value; no chart library. */
export function BarList({ bars }: { bars: Bar[] }) {
  const theme = useTheme();

  const max = Math.max(...bars.map((b) => b.value), 1);

  return (
    <View>
      {bars.map((bar) => (
        <View key={bar.key} style={styles.row} accessible accessibilityLabel={`${bar.label} ${bar.display}`}>
          <View style={styles.labels}>
            <Text>{bar.label}</Text>
            <Text>{bar.display}</Text>
          </View>
          <View style={[styles.track, { backgroundColor: theme.colors.surfaceVariant }]}>
            <View style={[styles.fill, { width: `${(bar.value / max) * 100}%`, backgroundColor: theme.colors.primary }]} />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { marginBottom: 10 },
  labels: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
});
