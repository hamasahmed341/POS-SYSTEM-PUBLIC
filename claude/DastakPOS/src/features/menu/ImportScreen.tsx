import React, { useRef, useState } from 'react';
import { ScrollView, Text } from 'react-native';
import Button from '../../components/Button';
import Field from '../../components/Field';
import { db } from '../../db/client';
import { importCsv } from '../../db/importCsv';
import { colors } from '../../theme';

export default function ImportScreen() {
  const [text, setText] = useState('');
  const [message, setMessage] = useState('');
  const busy = useRef(false);
  const run = async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const r = await importCsv(db, text);
      setMessage(`Added ${r.added} items, skipped ${r.skipped} rows already in the menu.`);
      setText('');
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e));
    } finally {
      busy.current = false;
    }
  };
  return (
    <ScrollView contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
      <Field label="Paste rows: category,name,price,size" value={text} onChangeText={setText}
        multiline autoCorrect={false} placeholder={'Pizza,Fajita,500,Small\nPizza,Fajita,900,Large\nDrinks,Cola,100'} />
      <Button title="Import" onPress={run} />
      <Text style={{ color: colors.text, marginTop: 12 }}>{message}</Text>
    </ScrollView>
  );
}
