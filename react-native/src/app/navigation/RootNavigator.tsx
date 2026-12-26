import React from 'react';
import {
  NavigationContainer,
} from '@react-navigation/native';
import {
  createNativeStackNavigator,
} from '@react-navigation/native-stack';
import {
  createBottomTabNavigator,
} from '@react-navigation/bottom-tabs';
import {
  Text,
  StyleSheet,
} from 'react-native';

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
import SettingsTabScreen from '../../features/settings/SettingsTabScreen';

import type {
  RootStackParamList,
  MainTabParamList,
} from './types';

import theme from '../../theme';

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<MainTabParamList>();

const tabIcons: Record<keyof MainTabParamList, string> = {
  Dashboard: '⌂',
  Sales: '▤',
  Products: '▦',
  Inventory: '▥',
  Settings: '⚙',
};

const MainTabs = () => {
  return (
    <Tab.Navigator
      initialRouteName="Dashboard"
      screenOptions={({ route }) => ({
        headerShown: false,

        tabBarActiveTintColor: theme.colors.primary,
        tabBarInactiveTintColor: theme.colors.textSecondary,

        tabBarStyle: styles.tabBar,
        tabBarLabelStyle: styles.tabLabel,
        tabBarIconStyle: styles.tabIcon,

        tabBarHideOnKeyboard: true,

        tabBarIcon: ({ color }) => (
          <Text style={[styles.tabIconText, { color }]}>
            {tabIcons[route.name]}
          </Text>
        ),
      })}
    >
      <Tab.Screen
        name="Dashboard"
        component={DashboardScreen as React.ComponentType<any>}
        options={{
          title: 'Home',
        }}
      />

      <Tab.Screen
        name="Sales"
        component={SalesHistoryScreen as React.ComponentType<any>}
        options={{
          title: 'Sales',
        }}
      />

      <Tab.Screen
        name="Products"
        component={ProductListScreen as React.ComponentType<any>}
        options={{
          title: 'Products',
        }}
      />

      <Tab.Screen
        name="Inventory"
        component={InventoryManagementScreen as React.ComponentType<any>}
        options={{
          title: 'Inventory',
        }}
      />

      <Tab.Screen
        name="Settings"
        component={SettingsTabScreen}
        options={{
          title: 'Settings',
        }}
      />
    </Tab.Navigator>
  );
};

const RootNavigator = () => {
  return (
    <NavigationContainer>
      <Stack.Navigator
        initialRouteName="Dashboard"
        screenOptions={{
          headerShown: false,
          animation: 'slide_from_right',
        }}
      >
        <Stack.Screen
          name="Dashboard"
          component={MainTabs}
          options={{
            animation: 'fade',
          }}
        />

        <Stack.Screen
          name="NewSale"
          component={NewSaleScreen}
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
          name="Reports"
          component={ReportsScreen}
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

const styles = StyleSheet.create({
  tabBar: {
    height: 66,
    paddingTop: 7,
    paddingBottom: 7,
    backgroundColor: theme.colors.surface,
    borderTopColor: theme.colors.border,
    borderTopWidth: 1,
    elevation: 12,
  },
  tabLabel: {
    fontSize: 10,
    fontWeight: '700',
    marginTop: 1,
  },
  tabIcon: {
    marginTop: 1,
  },
  tabIconText: {
    fontSize: 22,
    fontWeight: '700',
    lineHeight: 25,
  },
});

export default RootNavigator;