import React, {
  useCallback,
  useEffect,
  useState,
} from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import type {
  NativeStackScreenProps,
} from '@react-navigation/native-stack';

import ScreenContainer from '../../components/common/ScreenContainer';
import {
  productRepository,
  reportsRepository,
} from '../../db/repositories';

import type {
  RootStackParamList,
} from '../../app/navigation/types';

import type {
  ReportSummary,
} from '../../types/report';

import type {
  Product,
} from '../../types/product';

import theme from '../../theme';

type Props = NativeStackScreenProps<
  RootStackParamList,
  'Dashboard'
>;

const EMPTY_SUMMARY: ReportSummary = {
  salesCount: 0,
  revenue: 0,
  collected: 0,
  outstanding: 0,
  estimatedProfit: 0,
  refundAmount: 0,
  refundsCount: 0,
};

const formatCurrency = (amount: number): string =>
  `Rs. ${Number(amount || 0).toLocaleString('en-PK', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;

interface MetricProps {
  label: string;
  value: string;
  description: string;
  accent: string;
}

const MetricCard = ({
  label,
  value,
  description,
  accent,
}: MetricProps) => (
  <View style={styles.metricCard}>
    <View
      style={[
        styles.metricAccent,
        { backgroundColor: accent },
      ]}
    />

    <Text style={styles.metricLabel}>{label}</Text>

    <Text style={styles.metricValue} numberOfLines={1}>
      {value}
    </Text>

    <Text style={styles.metricDescription}>
      {description}
    </Text>
  </View>
);

const DashboardScreen = ({ navigation }: Props) => {
  const [summary, setSummary] =
    useState<ReportSummary>(EMPTY_SUMMARY);

  const [lowStockProducts, setLowStockProducts] =
    useState<Product[]>([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const loadDashboard = useCallback(async () => {
    try {
      setError('');

      const [todaySummary, lowStock] = await Promise.all([
        reportsRepository.getSummary({
          startDate: new Date().toISOString().slice(0, 10),
          endDate: new Date().toISOString().slice(0, 10),
        }),
        productRepository.getLowStock(),
      ]);

      setSummary(todaySummary);
      setLowStockProducts(lowStock);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : 'Unable to load dashboard.',
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    const unsubscribe = navigation.addListener(
      'focus',
      loadDashboard,
    );

    return unsubscribe;
  }, [navigation, loadDashboard]);

  const handleRefresh = () => {
    setRefreshing(true);
    loadDashboard();
  };

  return (
    <ScreenContainer style={styles.screen}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            colors={[theme.colors.primary]}
            tintColor={theme.colors.primary}
          />
        }
      >
        <View style={styles.header}>
          <View>
            <Text style={styles.eyebrow}>
              POINT OF SALE
            </Text>
            <Text style={styles.brand}>
              DastakPOS
            </Text>
          </View>

          <View style={styles.brandBadge}>
            <Text style={styles.brandBadgeText}>POS</Text>
          </View>
        </View>

        <View style={styles.welcome}>
          <Text style={styles.welcomeTitle}>
            Business overview
          </Text>
          <Text style={styles.welcomeSubtitle}>
            Here is how your shop is performing today.
          </Text>
        </View>

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>
            Today's performance
          </Text>

          <TouchableOpacity
            onPress={() => navigation.navigate('Reports')}
            activeOpacity={0.7}
          >
            <Text style={styles.reportLink}>
              Reports →
            </Text>
          </TouchableOpacity>
        </View>

        {loading ? (
          <View style={styles.loadingCard}>
            <ActivityIndicator
              color={theme.colors.primary}
              size="small"
            />
            <Text style={styles.loadingText}>
              Loading overview...
            </Text>
          </View>
        ) : error ? (
          <View style={styles.errorCard}>
            <Text style={styles.errorText}>{error}</Text>

            <TouchableOpacity
              onPress={loadDashboard}
              activeOpacity={0.7}
            >
              <Text style={styles.retryText}>
                Try again
              </Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            <View style={styles.metricsGrid}>
              <MetricCard
                label="Revenue"
                value={formatCurrency(summary.revenue)}
                description="Today's sales value"
                accent={theme.colors.primary}
              />

              <MetricCard
                label="Transactions"
                value={String(summary.salesCount)}
                description="Today's sales"
                accent={theme.colors.success}
              />

              <MetricCard
                label="Collected"
                value={formatCurrency(summary.collected)}
                description="Payments received today"
                accent="#0891B2"
              />

              <MetricCard
                label="Outstanding"
                value={formatCurrency(summary.outstanding)}
                description="Balance on today's sales"
                accent={theme.colors.warning}
              />
            </View>

            <TouchableOpacity
              style={styles.stockCard}
              activeOpacity={0.75}
              onPress={() => navigation.navigate('Inventory')}
            >
              <View style={styles.stockIcon}>
                <Text style={styles.stockIconText}>!</Text>
              </View>

              <View style={styles.stockContent}>
                <Text style={styles.stockTitle}>
                  Low stock products
                </Text>

                <Text style={styles.stockDescription}>
                  {lowStockProducts.length > 0
                    ? 'Products need replenishment.'
                    : 'Your stock levels look good.'}
                </Text>
              </View>

              <View style={styles.stockCount}>
                <Text style={styles.stockCountText}>
                  {lowStockProducts.length}
                </Text>
              </View>
            </TouchableOpacity>
          </>
        )}

        <TouchableOpacity
          style={styles.newSaleButton}
          activeOpacity={0.85}
          onPress={() => navigation.navigate('NewSale')}
        >
          <View style={styles.newSaleIcon}>
            <Text style={styles.newSaleIconText}>+</Text>
          </View>

          <View style={styles.newSaleContent}>
            <Text style={styles.newSaleTitle}>
              Start a new sale
            </Text>
            <Text style={styles.newSaleDescription}>
              Add products and complete checkout.
            </Text>
          </View>

          <Text style={styles.newSaleArrow}>→</Text>
        </TouchableOpacity>

        <View style={styles.footer}>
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
  content: {
    padding: theme.spacing.lg,
    paddingBottom: 30,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: theme.spacing.xxl,
  },
  eyebrow: {
    color: theme.colors.textSecondary,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.5,
  },
  brand: {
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
  },
  welcome: {
    marginBottom: theme.spacing.xl,
  },
  welcomeTitle: {
    color: theme.colors.text,
    fontSize: 25,
    fontWeight: '800',
  },
  welcomeSubtitle: {
    color: theme.colors.textSecondary,
    fontSize: 12,
    lineHeight: 19,
    marginTop: 5,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: theme.spacing.md,
  },
  sectionTitle: {
    color: theme.colors.text,
    fontSize: 16,
    fontWeight: '800',
  },
  reportLink: {
    color: theme.colors.primary,
    fontSize: 12,
    fontWeight: '700',
  },
  metricsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  metricCard: {
    width: '48.5%',
    minHeight: 112,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 14,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.sm,
  },
  metricAccent: {
    width: 27,
    height: 3,
    borderRadius: 2,
    marginBottom: theme.spacing.sm,
  },
  metricLabel: {
    color: theme.colors.textSecondary,
    fontSize: 11,
    fontWeight: '600',
  },
  metricValue: {
    color: theme.colors.text,
    fontSize: 17,
    fontWeight: '800',
    marginTop: 6,
  },
  metricDescription: {
    color: theme.colors.textSecondary,
    fontSize: 9,
    marginTop: 4,
  },
  loadingCard: {
    minHeight: 110,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    color: theme.colors.textSecondary,
    fontSize: 11,
    marginTop: theme.spacing.sm,
  },
  errorCard: {
    padding: theme.spacing.lg,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 14,
  },
  errorText: {
    color: theme.colors.danger,
    fontSize: 12,
  },
  retryText: {
    color: theme.colors.primary,
    fontWeight: '700',
    fontSize: 12,
    marginTop: theme.spacing.sm,
  },
  stockCard: {
    minHeight: 76,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 14,
    padding: theme.spacing.md,
    marginTop: theme.spacing.md,
    marginBottom: theme.spacing.xxl,
  },
  stockIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#FFF7ED',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stockIconText: {
    color: theme.colors.warning,
    fontSize: 20,
    fontWeight: '800',
  },
  stockContent: {
    flex: 1,
    marginLeft: theme.spacing.md,
  },
  stockTitle: {
    color: theme.colors.text,
    fontSize: 12,
    fontWeight: '700',
  },
  stockDescription: {
    color: theme.colors.textSecondary,
    fontSize: 10,
    marginTop: 4,
  },
  stockCount: {
    minWidth: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: theme.colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 7,
  },
  stockCountText: {
    color: theme.colors.text,
    fontSize: 14,
    fontWeight: '800',
  },
  newSaleButton: {
    minHeight: 82,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.primary,
    borderRadius: 16,
    padding: theme.spacing.md,
    elevation: 3,
    shadowColor: theme.colors.primaryDark,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.16,
    shadowRadius: 8,
  },
  newSaleIcon: {
    width: 44,
    height: 44,
    borderRadius: 13,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  newSaleIconText: {
    color: theme.colors.white,
    fontSize: 29,
    lineHeight: 33,
  },
  newSaleContent: {
    flex: 1,
    marginLeft: theme.spacing.md,
  },
  newSaleTitle: {
    color: theme.colors.white,
    fontSize: 14,
    fontWeight: '800',
  },
  newSaleDescription: {
    color: '#DBEAFE',
    fontSize: 10,
    marginTop: 4,
  },
  newSaleArrow: {
    color: theme.colors.white,
    fontSize: 22,
    fontWeight: '700',
    paddingHorizontal: 5,
  },
  footer: {
    alignItems: 'center',
    marginTop: theme.spacing.xxl,
  },
  footerText: {
    color: theme.colors.textSecondary,
    fontSize: 10,
  },
});

export default DashboardScreen;