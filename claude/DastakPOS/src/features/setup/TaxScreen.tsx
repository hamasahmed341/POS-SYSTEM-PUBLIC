import React, { useEffect, useState } from 'react';
import { ScrollView, Text } from 'react-native';
import Button from '../../components/Button';
import Field from '../../components/Field';
import { db } from '../../db/client';
import { currentRates, methods, saveRates } from '../../db/tax';
import { colors } from '../../theme';

export default function TaxScreen({ navigation }: any) {
  const [rates, setRates] = useState<Record<string, string> | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    currentRates(db)
      .then(r => setRates(Object.fromEntries(methods.map(m => [m, String((r[m] ?? 0) / 100)]))))
      .catch(e => setError(String(e)));
  }, []);
  const save = async () => {
    try {
      await saveRates(db, rates!);
      navigation.goBack();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <ScrollView contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
      <Text style={{ color: colors.muted, marginBottom: 12 }}>
        Enter the rates your tax consultant confirms. Use 0 if you do not charge tax.
      </Text>
      {rates && methods.map(m => (
        <Field key={m} label={`${m.toUpperCase()} tax %`} value={rates[m]} keyboardType="decimal-pad"
          onChangeText={t => setRates({ ...rates, [m]: t })} />
      ))}
      {!!error && <Text style={{ color: colors.danger }}>{error}</Text>}
      {rates && <Button title="Save rates" onPress={save} />}
    </ScrollView>
  );
}
