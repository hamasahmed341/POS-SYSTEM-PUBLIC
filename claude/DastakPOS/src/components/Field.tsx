import React from 'react';
import { Text, TextInput, TextInputProps, View } from 'react-native';
import { colors, space } from '../theme';

export default function Field({ label, ...props }: TextInputProps & { label: string }) {
  return (
    <View style={{ marginBottom: space(1.5) }}>
      <Text style={{ color: colors.muted, marginBottom: 4 }}>{label}</Text>
      <TextInput {...props} placeholderTextColor={colors.muted}
        style={{ backgroundColor: colors.card, color: colors.text, borderWidth: 1,
          borderColor: colors.border, borderRadius: 10, padding: space(1.5), textAlignVertical: 'top' }} />
    </View>
  );
}
