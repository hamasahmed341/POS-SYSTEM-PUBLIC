import React, { useEffect, useState } from 'react';
import { ScrollView, Text } from 'react-native';
import Button from '../../components/Button';
import Field from '../../components/Field';
import { db } from '../../db/client';
import { getSetting, setSetting } from '../../db/settings';
import { colors } from '../../theme';

const fields = [['name', 'Business name'], ['address', 'Address'], ['phone', 'Phone'],
  ['ntn', 'NTN / STRN (optional)'], ['footer', 'Receipt footer']] as const;

export default function ProfileScreen({ navigation }: any) {
  const [form, setForm] = useState<Record<string, string> | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    getSetting(db, 'profile').then(v => setForm(v ? JSON.parse(v) : {}))
      .catch(e => setError(String(e)));
  }, []);

  const save = async () => {
    if (!form?.name?.trim()) return setError('Enter the business name.');
    try {
      await setSetting(db, 'profile', JSON.stringify(form));
      navigation.goBack();
    } catch (e) {
      setError(String(e));
    }
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
      {form && fields.map(([key, label]) => (
        <Field key={key} label={label} value={form[key] ?? ''}
          onChangeText={t => setForm({ ...form, [key]: t })} />
      ))}
      {!!error && <Text style={{ color: colors.danger }}>{error}</Text>}
      {form && <Button title="Save" onPress={save} />}
    </ScrollView>
  );
}
