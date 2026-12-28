import React from 'react';
import { useNavigation } from '@react-navigation/native';
import Button from '../../components/Button';
import { Image, ScrollView, Text } from 'react-native';
import { useApp } from '../../app/store';
import OptionCard from '../../components/OptionCard';
import { colors, space } from '../../theme';
import { businessTypes } from '../../utils/business';

export default function HomeScreen() {
  const { businessType, choose, error } = useApp();
  const nav = useNavigation<any>();
  return (
    <ScrollView
      style={{ backgroundColor: colors.bg }}
      contentContainerStyle={{ padding: space(2), width: '100%', maxWidth: 640, alignSelf: 'center' }}>
      <Image
        source={require('../../assets/logo.png')}
        style={{ width: '100%', height: 90, marginBottom: space(2) }}
        resizeMode="contain"
      />
      <Text style={{ color: colors.text, marginBottom: space(2) }}>Choose your business type</Text>
      {businessTypes.map(b => (
        <OptionCard
          key={b.id}
          title={b.label}
          note={b.trackStock ? 'Stock is tracked by default' : 'Sells directly, no stock by default'}
          selected={businessType === b.id}
          onPress={() => choose(b.id)}
        />
      ))}
      {businessType && (
        <>
          <Button title="New sale" onPress={() => nav.navigate('Sell')} />
          <Button title="Business profile" onPress={() => nav.navigate('Profile')} />
          <Button title="Menu / Products" onPress={() => nav.navigate('Menu')} />
          <Button title="Add-ons" onPress={() => nav.navigate('Addons')} />
          <Button title="Import menu (CSV)" onPress={() => nav.navigate('Import')} />
          <Button title="Tax rates" onPress={() => nav.navigate('Tax')} />
        </>
      )}
      {error && <Text style={{ color: colors.danger }}>{error}</Text>}
    </ScrollView>
  );
}
