import React, { useCallback, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import Button from '../../components/Button';
import Field from '../../components/Field';
import OptionCard from '../../components/OptionCard';
import { db } from '../../db/client';
import { Category, Item, listCategories, listItems, Size } from '../../db/menu';
import { colors } from '../../theme';
import { subtotalOf } from '../../utils/bill';
import { formatPaisa } from '../../utils/money';
import { useCart } from './cart';

export default function SellScreen({ navigation }: any) {
  const [items, setItems] = useState<Item[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [addons, setAddons] = useState<any[]>([]);
  const [category, setCategory] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [picking, setPicking] = useState<Item | null>(null);
  const [size, setSize] = useState<Size | null>(null);
  const [extras, setExtras] = useState<string[]>([]);
  const [error, setError] = useState('');
  const { lines, add, change } = useCart();

  useFocusEffect(useCallback(() => {
    (async () => {
      setItems(await listItems(db, null));
      setCategories(await listCategories(db));
      setAddons((await db.execute('SELECT * FROM addons WHERE deleted_at IS NULL')).rows);
    })().catch(e => setError(String(e)));
  }, []));

  const offered = (i: Item) => addons.filter(a => !a.category_id || a.category_id === i.categoryId);
  const put = (item: Item, chosen: Size | null, ids: string[]) => {
    const picked = offered(item).filter(a => ids.includes(a.id));
    add({
      key: [item.id, chosen?.name, ...picked.map(a => a.id)].join('|'),
      itemId: item.id,
      name: [item.name, chosen && `(${chosen.name})`, ...picked.map(a => `+ ${a.name}`)].filter(Boolean).join(' '),
      unitPrice: (chosen?.pricePaisa ?? item.pricePaisa) + picked.reduce((s, a) => s + a.price_paisa, 0),
    });
    setPicking(null);
  };
  const tap = (i: Item) => {
    if (!i.sizes.length && !offered(i).length) return put(i, null, []);
    setPicking(i);
    setSize(i.sizes[0] ?? null);
    setExtras([]);
  };

  if (picking) {
    return (
      <ScrollView contentContainerStyle={{ padding: 16 }}>
        <Text style={{ fontSize: 18, color: colors.text, marginBottom: 8 }}>{picking.name}</Text>
        {picking.sizes.map(s => (
          <OptionCard key={s.name} title={s.name} note={formatPaisa(s.pricePaisa)}
            selected={size?.name === s.name} onPress={() => setSize(s)} />
        ))}
        {offered(picking).map(a => (
          <OptionCard key={a.id} title={`+ ${a.name}`} note={formatPaisa(a.price_paisa)} selected={extras.includes(a.id)}
            onPress={() => setExtras(extras.includes(a.id) ? extras.filter(x => x !== a.id) : [...extras, a.id])} />
        ))}
        <Button title="Add to bill" onPress={() => put(picking, size, extras)} />
        <Button danger title="Cancel" onPress={() => setPicking(null)} />
      </ScrollView>
    );
  }

  const shown = items.filter(i => (!category || i.categoryId === category) && i.name.toLowerCase().includes(search.toLowerCase()));
  return (
    <ScrollView contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
      {lines.map(l => (
        <View key={l.key} style={{ marginBottom: 8 }}>
          <Text style={{ color: colors.text }}>{l.qty} x {l.name}: {formatPaisa(l.unitPrice * l.qty)}</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}><Button title="−" onPress={() => change(l.key, -1)} /></View>
            <View style={{ flex: 1 }}><Button title="+" onPress={() => change(l.key, 1)} /></View>
          </View>
        </View>
      ))}
      {!!lines.length && <Button title={`Pay ${formatPaisa(subtotalOf(lines))} + tax`} onPress={() => navigation.navigate('Pay')} />}
      <Field label="Search item" value={search} onChangeText={setSearch} />
      <ScrollView horizontal>
        {[{ id: null, name: 'All' }, ...categories].map(c => (
          <Text key={c.id ?? 'all'} onPress={() => setCategory(c.id)}
            style={{ padding: 10, color: colors.text, backgroundColor: category === c.id ? colors.soft : colors.card, marginRight: 8 }}>
            {c.name}
          </Text>
        ))}
      </ScrollView>
      {!!error && <Text style={{ color: colors.danger }}>{error}</Text>}
      {shown.map(i => <Button key={i.id} title={i.name} onPress={() => tap(i)} />)}
    </ScrollView>
  );
}
