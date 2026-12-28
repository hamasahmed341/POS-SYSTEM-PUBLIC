import React, { useCallback, useState } from 'react';
import { FlatList, Pressable, ScrollView, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import Button from '../../components/Button';
import Field from '../../components/Field';
import { db } from '../../db/client';
import { addCategory, Category, removeCategory, renameCategory, Item, listCategories, listItems } from '../../db/menu';
import { colors } from '../../theme';
import { formatPaisa } from '../../utils/money';

export default function MenuScreen({ navigation }: any) {
  const [categories, setCategories] = useState<Category[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setCategories(await listCategories(db));
      setItems(await listItems(db, selected));
    } catch (e) {
      setError(String(e));
    }
  }, [selected]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const change = async (work: () => Promise<void>) => {
    try {
      await work();
      setName('');
      setError('');
      await load();
    } catch (e) {
      setError(String(e));
    }
  };

  const add = () => name.trim() && change(() => addCategory(db, name));

  return (
    <View style={{ flex: 1, padding: 16 }}>
      <Field label="New category" value={name} onChangeText={setName} onSubmitEditing={add} />
      <Button title="Add category" onPress={add} />
      {selected && (
        <>
          <Button title="Rename selected to the text above" onPress={() => name.trim() && change(() => renameCategory(db, selected, name))} />
          <Button danger title="Remove selected category (items stay)" onPress={() => change(async () => {
            await removeCategory(db, selected);
            setSelected(null);
          })} />
        </>
      )}
      <View>
        <ScrollView horizontal style={{ marginVertical: 12 }}>
          {[{ id: null, name: 'All' }, ...categories].map(c => (
            <Pressable key={c.id ?? 'all'} onPress={() => setSelected(c.id)}
              style={{ padding: 10, marginRight: 8, borderRadius: 20,
                backgroundColor: selected === c.id ? colors.soft : colors.card }}>
              <Text style={{ color: colors.text }}>{c.name}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>
      {!!error && <Text style={{ color: colors.danger }}>{error}</Text>}
      <FlatList
        data={items}
        keyExtractor={i => i.id}
        ListEmptyComponent={<Text style={{ color: colors.muted }}>No items yet.</Text>}
        renderItem={({ item }) => (
          <Pressable onPress={() => navigation.navigate('Item', { item, categories })}
            style={{ backgroundColor: colors.card, padding: 14, borderRadius: 10, marginBottom: 8 }}>
            <Text style={{ color: colors.text, fontWeight: '700' }}>{item.name}</Text>
            <Text style={{ color: colors.muted }}>
              {item.sizes.length
                ? item.sizes.map(s => `${s.name} ${formatPaisa(s.pricePaisa)}`).join(' · ')
                : formatPaisa(item.pricePaisa)}
            </Text>
          </Pressable>
        )}
      />
      <Button title="Add item" onPress={() => navigation.navigate('Item', { categories, categoryId: selected })} />
    </View>
  );
}
