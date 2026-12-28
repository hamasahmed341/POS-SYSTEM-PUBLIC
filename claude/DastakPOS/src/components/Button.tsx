import React from 'react';
import { Pressable, Text } from 'react-native';
import { colors, space } from '../theme';

export default function Button({ title, onPress, danger }: { title: string; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button"
      style={{ backgroundColor: danger ? colors.danger : colors.primary, borderRadius: 12,
        padding: space(1.75), alignItems: 'center', marginTop: space(1.5) }}>
      <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>{title}</Text>
    </Pressable>
  );
}
