
import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import DashboardScreen from '../../features/dashboard/DashboardScreen';
import ProductListScreen from '../../features/catalog/ProductListScreen';
import ProductFormScreen from '../../features/catalog/ProductFormScreen';
import CategoryManagementScreen from '../../features/catalog/CategoryManagementScreen';
import InventoryManagementScreen from '../../features/inventory/InventoryManagementScreen';
import NewSaleScreen from '../../features/sales/NewSaleScreen';
import SalesHistoryScreen from '../../features/sales/SalesHistoryScreen';
import ReportsScreen from '../../features/reports/ReportsScreen';
import BusinessProfileScreen from '../../features/settings/BusinessProfileScreen';
import BackupRestoreScreen from '../../features/settings/BackupRestoreScreen';
import type { RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();

const RootNavigator = () => {
  return (
    <NavigationContainer>
      <Stack.Navigator
        initialRouteName="Dashboard"
        screenOptions={{
          headerShown: false,
        }}
      >
        <Stack.Screen
          name="Dashboard"
          component={DashboardScreen}
        />

        <Stack.Screen
          name="NewSale"
          component={NewSaleScreen}
        />

        <Stack.Screen
          name="Sales"
          component={SalesHistoryScreen}
        />

        <Stack.Screen
          name="Reports"
          component={ReportsScreen}
        />

        <Stack.Screen
          name="Products"
          component={ProductListScreen}
        />

        <Stack.Screen
          name="ProductForm"
          component={ProductFormScreen}
        />

        <Stack.Screen
          name="Categories"
          component={CategoryManagementScreen}
        />

        <Stack.Screen
          name="Inventory"
          component={InventoryManagementScreen}
        />

        <Stack.Screen
          name="BusinessProfile"
          component={BusinessProfileScreen}
        />

        <Stack.Screen
          name="BackupRestore"
          component={BackupRestoreScreen}
        />
      </Stack.Navigator>
    </NavigationContainer>
  );
};

export default RootNavigator;
