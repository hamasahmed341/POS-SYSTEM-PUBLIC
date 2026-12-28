import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, Text } from 'react-native';
import Button from '../../components/Button';
import Field from '../../components/Field';
import OptionCard from '../../components/OptionCard';
import { db } from '../../db/client';
import { Category, listCategories, newId } from '../../db/menu';
import { colors } from '../../theme';
import { formatPaisa, toPaisa } from '../../utils/money';

export default function AddonsScreen() {
  const [list, setList] = useState<any[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [category, setCategory] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setCategories(await listCategories(db));
    setList((await db.execute('SELECT * FROM addons WHERE deleted_at IS NULL ORDER BY name')).rows);
  }, []);
  useEffect(() => { load().catch(e => setError(String(e))); }, [load]);

  const run = async (work: () => Promise<unknown>) => {
    try {
      await work();
      setError('');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  const add = () => run(async () => {
    if (!name.trim()) throw new Error('Enter the add-on name.');
    await db.execute('INSERT INTO addons (id, name, price_paisa, category_id) VALUES (?, ?, ?, ?)',
      [newId(), name.trim(), toPaisa(price), category]);
    setName('');
    setPrice('');
  });

  return (
    <ScrollView contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
      <Field label="Add-on name" value={name} onChangeText={setName} placeholder="Extra cheese" />
      <Field label="Price (Rs)" value={price} onChangeText={setPrice} keyboardType="decimal-pad" />
      {[{ id: null, name: 'All categories' }, ...categories].map(c => (
        <OptionCard key={c.id ?? 'all'} title={c.name} note="Offer on" selected={category === c.id}
          onPress={() => setCategory(c.id)} />
      ))}
      <Button title="Save add-on" onPress={add} />
      {!!error && <Text style={{ color: colors.danger }}>{error}</Text>}
      {list.map(a => (
        <Button key={a.id} danger title={`Remove ${a.name} (${formatPaisa(a.price_paisa)})`}
          onPress={() => run(() => db.execute('UPDATE addons SET deleted_at = ? WHERE id = ?', [Date.now(), a.id]))} />
      ))}
    </ScrollView>
  );
}
