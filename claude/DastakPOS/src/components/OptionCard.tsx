import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { colors, space } from '../theme';

type Props = { title: string; note: string; selected: boolean; onPress: () => void };

export default function OptionCard({ title, note, selected, onPress }: Props) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={[styles.card, selected && styles.selected]}>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.note}>{note}</Text>
    </Pressable>
  );
}
const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderColor: colors.border, borderWidth: 2,
    borderRadius: 14, padding: space(2), marginBottom: space(1.5) },
  selected: { borderColor: colors.accent, backgroundColor: colors.soft },
  title: { fontSize: 17, fontWeight: '700', color: colors.text },
  note: { marginTop: 4, color: colors.muted },
});
