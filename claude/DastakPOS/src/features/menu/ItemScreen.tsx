import React, { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, Switch, Text, View } from 'react-native';
import { useApp } from '../../app/store';
import Button from '../../components/Button';
import Field from '../../components/Field';
import { db } from '../../db/client';
import { Category, Item, listItems, newId, parseSizes, removeItem, saveItem } from '../../db/menu';
import { colors } from '../../theme';
import { tracksStock } from '../../utils/business';
import { toPaisa } from '../../utils/money';
import { formatParts, parseParts } from '../../utils/deals';

const rupees = (p: number) => (p / 100).toFixed(2);

export default function ItemScreen({ navigation, route }: any) {
  const { item, categories } = route.params as { item?: Item; categories: Category[] };
  const type = useApp(s => s.businessType)!;
  const [name, setName] = useState(item?.name ?? '');
  const [price, setPrice] = useState(item ? rupees(item.pricePaisa) : '');
  const [sizes, setSizes] = useState(item?.sizes.map(s => `${s.name} = ${rupees(s.pricePaisa)}`).join('\n') ?? '');
  const [pct, setPct] = useState(item?.pctCode ?? '');
  const [categoryId, setCategoryId] = useState<string | null>(item?.categoryId ?? route.params.categoryId ?? null);
  const [stock, setStock] = useState<boolean | null>(item?.trackStock ?? null);
  const [error, setError] = useState('');
  const [deal, setDeal] = useState('');
  useEffect(() => {
    if (item?.parts?.length) {
      listItems(db, null).then(all => setDeal(formatParts(item.parts!, all))).catch(e => setError(String(e)));
    }
  }, [item]);
  const loaded = !item?.parts?.length || deal !== '';
  const busy = useRef(false);

  const run = async (work: () => Promise<void>) => {
    if (busy.current) return;
    busy.current = true;
    try {
      await work();
      navigation.goBack();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      busy.current = false;
    }
  };

  const save = () => run(async () => {
    if (!name.trim()) throw new Error('Enter the item name.');
    const list = parseSizes(sizes);
    const all = await listItems(db, null);
    await saveItem(db, {
      id: item?.id ?? newId(), categoryId, name, sizes: list, pctCode: pct, trackStock: stock,
      parts: parseParts(deal, all.filter(i => i.id !== item?.id)),
      pricePaisa: list.length ? list[0].pricePaisa : toPaisa(price),
    });
  });

  return (
    <ScrollView contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
      <Field label="Item name" value={name} onChangeText={setName} />
      <Field label="Price (Rs), if no sizes" value={price} onChangeText={setPrice} keyboardType="decimal-pad" />
      <Field label="Sizes (optional), one per line" placeholder={'Small = 300\nLarge = 550'}
        value={sizes} onChangeText={setSizes} multiline />
      <Field label="Deal contents (optional), one per line" placeholder={'2 x Zinger Burger\n1 x Fries'}
        value={deal} onChangeText={setDeal} multiline />
      <Field label="PCT code (for tax invoices, optional)" value={pct} onChangeText={setPct} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {categories.map(c => (
          <Pressable key={c.id} onPress={() => setCategoryId(categoryId === c.id ? null : c.id)}
            style={{ padding: 10, margin: 4, borderRadius: 20,
              backgroundColor: categoryId === c.id ? colors.soft : colors.card }}>
            <Text style={{ color: colors.text }}>{c.name}</Text>
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 12 }}>
        <Text style={{ color: colors.text }}>Track stock</Text>
        <Switch value={tracksStock(type, stock)} onValueChange={setStock} />
      </View>
      {!!error && <Text style={{ color: colors.danger }}>{error}</Text>}
      {loaded && <Button title="Save item" onPress={save} />}
      {item && <Button danger title="Remove item" onPress={() => run(() => removeItem(db, item.id))} />}
    </ScrollView>
  );
}
