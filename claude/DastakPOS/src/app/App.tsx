import React, { useEffect } from 'react';
import { StatusBar, Text, View } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import ItemScreen from '../features/menu/ItemScreen';
import MenuScreen from '../features/menu/MenuScreen';
import ProfileScreen from '../features/setup/ProfileScreen';
import AddonsScreen from '../features/menu/AddonsScreen';
import ImportScreen from '../features/menu/ImportScreen';
import TaxScreen from '../features/setup/TaxScreen';
import PayScreen from '../features/sales/PayScreen';
import SellScreen from '../features/sales/SellScreen';
import HomeScreen from '../features/home/HomeScreen';
import { colors } from '../theme';
import { useApp } from './store';

const Stack = createNativeStackNavigator();

export default function App() {
  const { ready, error, load } = useApp();
  useEffect(() => {
    load();
  }, [load]);

  if (!ready) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 }}>
        <Text style={{ color: error ? colors.danger : colors.muted }}>
          {error ? error : 'Starting…'}
        </Text>
      </View>
    );
  }
  return (
    <SafeAreaProvider>
      <StatusBar barStyle="dark-content" />
      <NavigationContainer>
        <Stack.Navigator screenOptions={{ headerTintColor: colors.primary }}>
          <Stack.Screen name="Home" component={HomeScreen} options={{ title: 'DastakPOS' }} />
          <Stack.Screen name="Profile" component={ProfileScreen} options={{ title: 'Business profile' }} />
          <Stack.Screen name="Menu" component={MenuScreen} />
          <Stack.Screen name="Item" component={ItemScreen} />
          <Stack.Screen name="Addons" component={AddonsScreen} options={{ title: 'Add-ons' }} />
          <Stack.Screen name="Import" component={ImportScreen} options={{ title: 'Import menu' }} />
          <Stack.Screen name="Tax" component={TaxScreen} options={{ title: 'Tax rates' }} />
          <Stack.Screen name="Sell" component={SellScreen} options={{ title: 'New sale' }} />
          <Stack.Screen name="Pay" component={PayScreen} options={{ title: 'Payment' }} />
        </Stack.Navigator>
      </NavigationContainer>
    </SafeAreaProvider>
  );
}
