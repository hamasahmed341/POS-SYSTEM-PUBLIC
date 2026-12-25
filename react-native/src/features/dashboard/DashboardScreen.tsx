
import React from 'react';
import {
  ScrollView,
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

interface DashboardActionProps {
  title: string;
  description: string;
  icon: string;
  iconBackground: string;
  iconColor: string;
  onPress: () => void;
}

const DashboardAction = ({
  title,
  description,
  icon,
  iconBackground,
  iconColor,
  onPress,
}: DashboardActionProps) => {
  return (
    <TouchableOpacity
      style={styles.actionCard}
      activeOpacity={0.75}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${description}`}
    >
      <View
        style={[
          styles.actionIcon,
          { backgroundColor: iconBackground },
        ]}
      >
        <Text style={[styles.actionIconText, { color: iconColor }]}>
          {icon}
        </Text>
      </View>

      <View style={styles.actionInformation}>
        <Text style={styles.actionTitle}>{title}</Text>
        <Text style={styles.actionDescription}>
          {description}
        </Text>
      </View>

      <View style={styles.arrowContainer}>
        <Text style={styles.actionArrow}>›</Text>
      </View>
    </TouchableOpacity>
  );
};

const DashboardScreen = ({ navigation }: Props) => {
  return (
    <ScreenContainer style={styles.screen}>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        nestedScrollEnabled
      >
        <View style={styles.topHeader}>
          <View>
            <Text style={styles.brandLabel}>POINT OF SALE</Text>
            <Text style={styles.brandName}>DastakPOS</Text>
          </View>

          <View style={styles.brandBadge}>
            <Text style={styles.brandBadgeText}>POS</Text>
          </View>
        </View>

        <View style={styles.welcomeSection}>
          <Text style={styles.welcomeTitle}>Your shop,</Text>
          <Text style={styles.welcomeHighlight}>
            made simpler.
          </Text>
          <Text style={styles.welcomeDescription}>
            Manage sales, products and inventory from one place.
          </Text>
        </View>

        <TouchableOpacity
          style={styles.newSaleCard}
          activeOpacity={0.85}
          onPress={() => navigation.navigate('NewSale')}
          accessibilityRole="button"
          accessibilityLabel="Start a new sale"
        >
          <View style={styles.saleContent}>
            <View style={styles.saleIcon}>
              <Text style={styles.saleIconText}>+</Text>
            </View>

            <View style={styles.saleInformation}>
              <Text style={styles.saleEyebrow}>QUICK ACTION</Text>
              <Text style={styles.saleTitle}>New Sale</Text>
              <Text style={styles.saleDescription}>
                Start billing and receive payment.
              </Text>
            </View>
          </View>

          <View style={styles.saleFooter}>
            <Text style={styles.saleFooterText}>
              Start a transaction
            </Text>
            <Text style={styles.saleArrow}>→</Text>
          </View>
        </TouchableOpacity>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Sales</Text>
            <Text style={styles.sectionSubtitle}>
              Transactions and business performance
            </Text>
          </View>

          <DashboardAction
            title="Sales history"
            description="View invoices, payments and previous sales."
            icon="↗"
            iconBackground="#F5F3FF"
            iconColor="#7C3AED"
            onPress={() => navigation.navigate('Sales')}
          />

          <DashboardAction
            title="Reports"
            description="Review revenue, profit and best-selling products."
            icon="▥"
            iconBackground="#EFF6FF"
            iconColor={theme.colors.primary}
            onPress={() => navigation.navigate('Reports')}
          />
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>
              Manage your shop
            </Text>
            <Text style={styles.sectionSubtitle}>
              Products and stock management
            </Text>
          </View>

          <DashboardAction
            title="Products"
            description="View and manage your product catalog."
            icon="▦"
            iconBackground="#EFF6FF"
            iconColor={theme.colors.primary}
            onPress={() => navigation.navigate('Products')}
          />

          <DashboardAction
            title="Add product"
            description="Add a product with price and opening stock."
            icon="+"
            iconBackground="#F0FDF4"
            iconColor={theme.colors.success}
            onPress={() => navigation.navigate('ProductForm')}
          />

          <DashboardAction
            title="Categories"
            description="Organize products into categories."
            icon="▤"
            iconBackground="#FFF7ED"
            iconColor={theme.colors.warning}
            onPress={() => navigation.navigate('Categories')}
          />

          <DashboardAction
            title="Inventory"
            description="Update stock and review stock movements."
            icon="▥"
            iconBackground="#ECFEFF"
            iconColor="#0891B2"
            onPress={() => navigation.navigate('Inventory')}
          />
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Settings</Text>
            <Text style={styles.sectionSubtitle}>
              Business details and data protection
            </Text>
          </View>

          <DashboardAction
            title="Business profile"
            description="Set your shop name, phone and address."
            icon="⚙"
            iconBackground="#F1F5F9"
            iconColor={theme.colors.secondary}
            onPress={() => navigation.navigate('BusinessProfile')}
          />

          <DashboardAction
            title="Backup & Restore"
            description="Save your shop data or restore a previous backup."
            icon="↻"
            iconBackground="#F0FDF4"
            iconColor={theme.colors.success}
            onPress={() => navigation.navigate('BackupRestore')}
          />
        </View>

        <View style={styles.footer}>
          <View style={styles.footerLine} />
          <Text style={styles.footerText}>
            DastakPOS · Simple shop management
          </Text>
        </View>
      </ScrollView>
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  screen: {
    padding: 0,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.lg,
    paddingBottom: 40,
  },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: theme.spacing.xxl,
  },
  brandLabel: {
    color: theme.colors.textSecondary,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 2,
  },
  brandName: {
    color: theme.colors.text,
    fontSize: 22,
    fontWeight: '800',
    marginTop: 3,
  },
  brandBadge: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: theme.colors.secondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandBadgeText: {
    color: theme.colors.white,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1,
  },
  welcomeSection: {
    marginBottom: theme.spacing.xl,
  },
  welcomeTitle: {
    color: theme.colors.text,
    fontSize: 27,
    fontWeight: '700',
    lineHeight: 34,
  },
  welcomeHighlight: {
    color: theme.colors.primary,
    fontSize: 29,
    fontWeight: '800',
    lineHeight: 36,
  },
  welcomeDescription: {
    color: theme.colors.textSecondary,
    fontSize: 13,
    lineHeight: 20,
    marginTop: theme.spacing.sm,
    maxWidth: 290,
  },
  newSaleCard: {
    backgroundColor: theme.colors.primary,
    borderRadius: 20,
    padding: theme.spacing.lg,
    marginBottom: theme.spacing.xxl,
    elevation: 3,
    shadowColor: '#1D4ED8',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.16,
    shadowRadius: 10,
  },
  saleContent: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  saleIcon: {
    width: 50,
    height: 50,
    borderRadius: 15,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  saleIconText: {
    color: theme.colors.white,
    fontSize: 32,
    fontWeight: '400',
    lineHeight: 36,
  },
  saleInformation: {
    flex: 1,
    marginLeft: theme.spacing.md,
  },
  saleEyebrow: {
    color: '#DBEAFE',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.5,
  },
  saleTitle: {
    color: theme.colors.white,
    fontSize: 21,
    fontWeight: '800',
    marginTop: 3,
  },
  saleDescription: {
    color: '#DBEAFE',
    fontSize: 11,
    lineHeight: 17,
    marginTop: 3,
  },
  saleFooter: {
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.2)',
    marginTop: theme.spacing.lg,
    paddingTop: theme.spacing.md,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  saleFooterText: {
    color: theme.colors.white,
    fontSize: 12,
    fontWeight: '700',
  },
  saleArrow: {
    color: theme.colors.white,
    fontSize: 20,
    fontWeight: '700',
  },
  section: {
    marginBottom: theme.spacing.xxl,
  },
  sectionHeader: {
    marginBottom: theme.spacing.sm,
  },
  sectionTitle: {
    color: theme.colors.text,
    fontSize: 18,
    fontWeight: '800',
  },
  sectionSubtitle: {
    color: theme.colors.textSecondary,
    fontSize: 11,
    marginTop: 3,
  },
  actionCard: {
    minHeight: 82,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 15,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.md,
    marginTop: theme.spacing.sm,
  },
  actionIcon: {
    width: 46,
    height: 46,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionIconText: {
    fontSize: 23,
    fontWeight: '700',
  },
  actionInformation: {
    flex: 1,
    marginLeft: theme.spacing.md,
    paddingRight: theme.spacing.sm,
  },
  actionTitle: {
    color: theme.colors.text,
    fontSize: 14,
    fontWeight: '700',
  },
  actionDescription: {
    color: theme.colors.textSecondary,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 4,
  },
  arrowContainer: {
    width: 28,
    height: 28,
    borderRadius: 9,
    backgroundColor: theme.colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionArrow: {
    color: theme.colors.textSecondary,
    fontSize: 22,
    lineHeight: 25,
  },
  footer: {
    alignItems: 'center',
    marginTop: theme.spacing.sm,
  },
  footerLine: {
    height: 1,
    width: '100%',
    backgroundColor: theme.colors.border,
    marginBottom: theme.spacing.md,
  },
  footerText: {
    color: theme.colors.textSecondary,
    fontSize: 10,
  },
});

export default DashboardScreen;
