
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
        <View>
          <Text style={styles.greeting}>Welcome to</Text>
          <Text style={styles.title}>DastakPOS</Text>
          <Text style={styles.subtitle}>
            Manage your shop with ease.
          </Text>
        </View>
      </View>

      <View style={styles.content}>
        <Text style={styles.sectionTitle}>Dashboard</Text>
        <Text style={styles.description}>
          Your business overview will appear here.
        </Text>
      </View>

      <View style={styles.modulesSection}>
        <Text style={styles.sectionTitle}>Business management</Text>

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
              Create a product with pricing and opening stock.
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
              Create, edit and deactivate product categories.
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
    paddingVertical: theme.spacing.xl,
  },
  greeting: {
    fontSize: 14,
    color: theme.colors.textSecondary,
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    color: theme.colors.text,
    marginTop: theme.spacing.xs,
  },
  subtitle: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    marginTop: theme.spacing.xs,
  },
  content: {
    marginTop: theme.spacing.xl,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: '600',
    color: theme.colors.text,
  },
  description: {
    fontSize: 14,
    color: theme.colors.textSecondary,
    marginTop: theme.spacing.sm,
  },
  modulesSection: {
    marginTop: theme.spacing.xxl,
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
