import React from 'react';
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import ScreenContainer from '../../components/common/ScreenContainer';
import type { RootStackParamList } from '../../app/navigation/types';
import theme from '../../theme';

type Props = NativeStackScreenProps<
  RootStackParamList,
  'Dashboard'
>;

const DashboardScreen = ({ navigation }: Props) => {
  return (
    <ScreenContainer>
      <View style={styles.header}>
        <Text style={styles.greeting}>Welcome to</Text>
        <Text style={styles.title}>DastakPOS</Text>
        <Text style={styles.subtitle}>
          Simple and fast shop management.
        </Text>
      </View>

      <TouchableOpacity
        style={styles.newSaleCard}
        activeOpacity={0.85}
        onPress={() => navigation.navigate('NewSale')}
      >
        <View style={styles.saleIcon}>
          <Text style={styles.saleIconText}>+</Text>
        </View>

        <View style={styles.saleInformation}>
          <Text style={styles.saleTitle}>New Sale</Text>
          <Text style={styles.saleDescription}>
            Start a sale, add products and receive payment.
          </Text>
        </View>

        <Text style={styles.saleArrow}>›</Text>
      </TouchableOpacity>

      <View style={styles.modulesSection}>
        <Text style={styles.sectionTitle}>Sales</Text>

        <TouchableOpacity
          style={styles.moduleCard}
          activeOpacity={0.75}
          onPress={() => navigation.navigate('Sales')}
        >
          <View style={styles.historyIcon}>
            <Text style={styles.historyIconText}>H</Text>
          </View>

          <View style={styles.moduleInformation}>
            <Text style={styles.moduleTitle}>Sales history</Text>
            <Text style={styles.moduleDescription}>
              View invoices, payments and previous transactions.
            </Text>
          </View>

          <Text style={styles.moduleArrow}>›</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.modulesSection}>
        <Text style={styles.sectionTitle}>Manage your shop</Text>

        <TouchableOpacity
          style={styles.moduleCard}
          activeOpacity={0.75}
          onPress={() => navigation.navigate('Products')}
        >
          <View style={styles.moduleIcon}>
            <Text style={styles.moduleIconText}>P</Text>
          </View>

          <View style={styles.moduleInformation}>
            <Text style={styles.moduleTitle}>Products</Text>
            <Text style={styles.moduleDescription}>
              View and manage your product catalog.
            </Text>
          </View>

          <Text style={styles.moduleArrow}>›</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.moduleCard}
          activeOpacity={0.75}
          onPress={() => navigation.navigate('ProductForm')}
        >
          <View style={styles.addIcon}>
            <Text style={styles.addIconText}>+</Text>
          </View>

          <View style={styles.moduleInformation}>
            <Text style={styles.moduleTitle}>Add product</Text>
            <Text style={styles.moduleDescription}>
              Add a product with pricing and opening stock.
            </Text>
          </View>

          <Text style={styles.moduleArrow}>›</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.moduleCard}
          activeOpacity={0.75}
          onPress={() => navigation.navigate('Categories')}
        >
          <View style={styles.categoryIcon}>
            <Text style={styles.categoryIconText}>C</Text>
          </View>

          <View style={styles.moduleInformation}>
            <Text style={styles.moduleTitle}>Categories</Text>
            <Text style={styles.moduleDescription}>
              Organize products into categories.
            </Text>
          </View>

          <Text style={styles.moduleArrow}>›</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.moduleCard}
          activeOpacity={0.75}
          onPress={() => navigation.navigate('Inventory')}
        >
          <View style={styles.inventoryIcon}>
            <Text style={styles.inventoryIconText}>I</Text>
          </View>

          <View style={styles.moduleInformation}>
            <Text style={styles.moduleTitle}>Inventory</Text>
            <Text style={styles.moduleDescription}>
              Update stock and review inventory movements.
            </Text>
          </View>

          <Text style={styles.moduleArrow}>›</Text>
        </TouchableOpacity>
      </View>
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  header: {
    paddingTop: theme.spacing.xl,
    paddingBottom: theme.spacing.xxl,
  },
  greeting: {
    fontSize: 14,
    color: theme.colors.textSecondary,
  },
  title: {
    fontSize: 30,
    fontWeight: '800',
    color: theme.colors.text,
    marginTop: theme.spacing.xs,
  },
  subtitle: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    marginTop: theme.spacing.xs,
  },
  newSaleCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.primary,
    borderRadius: 18,
    padding: theme.spacing.lg,
    minHeight: 112,
  },
  saleIcon: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.18)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  saleIconText: {
    fontSize: 30,
    fontWeight: '500',
    color: theme.colors.white,
  },
  saleInformation: {
    flex: 1,
    marginLeft: theme.spacing.md,
  },
  saleTitle: {
    fontSize: 19,
    fontWeight: '700',
    color: theme.colors.white,
  },
  saleDescription: {
    fontSize: 12,
    lineHeight: 18,
    color: '#DBEAFE',
    marginTop: theme.spacing.xs,
  },
  saleArrow: {
    fontSize: 30,
    color: theme.colors.white,
    marginLeft: theme.spacing.sm,
  },
  modulesSection: {
    marginTop: theme.spacing.xxl,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: theme.colors.text,
    marginBottom: theme.spacing.sm,
  },
  moduleCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 14,
    padding: theme.spacing.lg,
    marginTop: theme.spacing.md,
  },
  moduleIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#EFF6FF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  moduleIconText: {
    fontSize: 18,
    fontWeight: '700',
    color: theme.colors.primary,
  },
  addIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#F0FDF4',
    justifyContent: 'center',
    alignItems: 'center',
  },
  addIconText: {
    fontSize: 26,
    fontWeight: '500',
    color: theme.colors.success,
  },
  categoryIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#FFF7ED',
    justifyContent: 'center',
    alignItems: 'center',
  },
  categoryIconText: {
    fontSize: 18,
    fontWeight: '700',
    color: theme.colors.warning,
  },
  historyIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#F5F3FF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  historyIconText: {
    fontSize: 18,
    fontWeight: '700',
    color: '#7C3AED',
  },
  inventoryIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#ECFEFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  inventoryIconText: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0891B2',
  },
  moduleInformation: {
    flex: 1,
    marginLeft: theme.spacing.md,
  },
  moduleTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: theme.colors.text,
  },
  moduleDescription: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    marginTop: theme.spacing.xs,
  },
  moduleArrow: {
    fontSize: 28,
    color: theme.colors.textSecondary,
    marginLeft: theme.spacing.sm,
  },
});

export default DashboardScreen;