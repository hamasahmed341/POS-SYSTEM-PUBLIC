
import React, {
  useCallback,
  useEffect,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import RNFS from 'react-native-fs';
import {
  saveDocuments,
} from '@react-native-documents/picker';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import ScreenContainer from '../../components/common/ScreenContainer';
import reportsRepository from '../../db/repositories/reportsRepository';
import type {
  ReportRange,
  ReportSummary,
  SalesTrendPoint,
  TopSellingProduct,
} from '../../types/report';
import type { RootStackParamList } from '../../app/navigation/types';
import theme from '../../theme';

type Props = NativeStackScreenProps<RootStackParamList, 'Reports'>;

const rangeOptions: Array<{
  label: string;
  value: ReportRange;
}> = [
  { label: 'Today', value: 'today' },
  { label: '7 days', value: '7days' },
  { label: '30 days', value: '30days' },
  { label: 'All time', value: 'all' },
];

const getRangeLabel = (range: ReportRange): string =>
  rangeOptions.find(option => option.value === range)?.label ?? 'Report';

const getLocalDateString = (date: Date): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
};

const getDateRange = (range: ReportRange) => {
  if (range === 'all') {
    return {
      startDate: null,
      endDate: null,
    };
  }

  const today = new Date();
  const endDate = getLocalDateString(today);
  const start = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
  );

  if (range === '7days') {
    start.setDate(start.getDate() - 6);
  }

  if (range === '30days') {
    start.setDate(start.getDate() - 29);
  }

  return {
    startDate: getLocalDateString(start),
    endDate,
  };
};

const formatCurrency = (amount: number): string => {
  return `Rs. ${amount.toLocaleString('en-PK', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
};

const formatCompactCurrency = (amount: number): string => {
  if (amount >= 1000000) {
    return `Rs ${(amount / 1000000).toFixed(1)}m`;
  }

  if (amount >= 1000) {
    return `Rs ${(amount / 1000).toFixed(1)}k`;
  }

  return `Rs ${Math.round(amount)}`;
};

const formatQuantity = (quantity: number): string => {
  return Number.isInteger(quantity)
    ? String(quantity)
    : quantity.toFixed(2);
};

const formatTrendLabel = (period: string): string => {
  const date = new Date(
    period.length === 7
      ? `${period}-01T00:00:00`
      : `${period}T00:00:00`,
  );

  if (Number.isNaN(date.getTime())) {
    return period;
  }

  if (period.length === 7) {
    return date.toLocaleDateString('en-PK', {
      month: 'short',
    });
  }

  return date.toLocaleDateString('en-PK', {
    day: 'numeric',
    month: 'short',
  });
};

const escapeCsvValue = (value: string | number): string => {
  const text = String(value);
  return `"${text.replace(/"/g, '""')}"`;
};

const createCsvRow = (values: Array<string | number>): string =>
  values.map(escapeCsvValue).join(',');

const createReportCsv = (
  range: ReportRange,
  summary: ReportSummary,
  trend: SalesTrendPoint[],
  products: TopSellingProduct[],
): string => {
  const rows: string[] = [];

  rows.push(createCsvRow(['DastakPOS Report']));
  rows.push(createCsvRow(['Report period', getRangeLabel(range)]));
  rows.push(createCsvRow(['Generated at', new Date().toLocaleString()]));
  rows.push('');

  rows.push(createCsvRow(['Performance Summary']));
  rows.push(createCsvRow(['Metric', 'Value']));
  rows.push(createCsvRow(['Transactions', summary.salesCount]));
  rows.push(createCsvRow(['Total sales revenue', summary.revenue]));
  rows.push(createCsvRow(['Payments collected', summary.collected]));
  rows.push(createCsvRow(['Outstanding balance', summary.outstanding]));
  rows.push(createCsvRow(['Estimated profit', summary.estimatedProfit]));
  rows.push(createCsvRow(['Refund amount', summary.refundAmount]));
  rows.push(createCsvRow(['Refund count', summary.refundsCount]));
  rows.push('');

  rows.push(createCsvRow(['Sales Trend']));
  rows.push(createCsvRow(['Period', 'Revenue', 'Transactions']));

  trend.forEach(item => {
    rows.push(
      createCsvRow([
        item.period,
        item.revenue,
        item.salesCount,
      ]),
    );
  });

  rows.push('');
  rows.push(createCsvRow(['Best-selling Products']));
  rows.push(
    createCsvRow([
      'Product',
      'Quantity sold',
      'Revenue',
    ]),
  );

  products.forEach(product => {
    rows.push(
      createCsvRow([
        product.productName,
        product.quantitySold,
        product.revenue,
      ]),
    );
  });

  return `\uFEFF${rows.join('\n')}`;
};

interface SummaryCardProps {
  title: string;
  value: string;
  description: string;
  color?: string;
  fullWidth?: boolean;
}

const SummaryCard = ({
  title,
  value,
  description,
  color = theme.colors.text,
  fullWidth = false,
}: SummaryCardProps) => {
  return (
    <View
      style={[
        styles.summaryCard,
        fullWidth && styles.summaryCardFull,
      ]}
    >
      <Text style={styles.summaryTitle}>{title}</Text>
      <Text
        style={[styles.summaryValue, { color }]}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {value}
      </Text>
      <Text style={styles.summaryDescription}>
        {description}
      </Text>
    </View>
  );
};

interface SectionHeaderProps {
  title: string;
  subtitle?: string;
}

const SectionHeader = ({
  title,
  subtitle,
}: SectionHeaderProps) => (
  <View style={styles.sectionHeader}>
    <Text style={styles.sectionTitle}>{title}</Text>
    {subtitle ? (
      <Text style={styles.sectionSubtitle}>{subtitle}</Text>
    ) : null}
  </View>
);

const ReportsScreen = (_props: Props) => {
  const [selectedRange, setSelectedRange] =
    useState<ReportRange>('7days');

  const [summary, setSummary] =
    useState<ReportSummary | null>(null);

  const [trend, setTrend] =
    useState<SalesTrendPoint[]>([]);

  const [topProducts, setTopProducts] =
    useState<TopSellingProduct[]>([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadReports = useCallback(
    async (showLoader = true) => {
      if (showLoader) {
        setLoading(true);
      }

      setError(null);

      try {
        const dateRange = getDateRange(selectedRange);

        const [summaryResult, trendResult, productsResult] =
          await Promise.all([
            reportsRepository.getSummary(dateRange),
            reportsRepository.getSalesTrend(
              dateRange,
              selectedRange === 'all',
            ),
            reportsRepository.getTopProducts(dateRange),
          ]);

        setSummary(summaryResult);
        setTrend(trendResult);
        setTopProducts(productsResult);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to load reports.',
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [selectedRange],
  );

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const handleRefresh = () => {
    setRefreshing(true);
    loadReports(false);
  };

  const handleExport = async () => {
    if (exporting || !summary) {
      return;
    }

    const fileName = `dastakpos-report-${selectedRange}-${getLocalDateString(
      new Date(),
    )}.csv`;

    const filePath = `${RNFS.CachesDirectoryPath}/${fileName}`;

    try {
      setExporting(true);

      const csvContent = createReportCsv(
        selectedRange,
        summary,
        trend,
        topProducts,
      );

      await RNFS.writeFile(filePath, csvContent, 'utf8');

      const [savedFile] = await saveDocuments({
        sourceUris: [`file://${filePath}`],
        fileName,
        mimeType: 'text/csv',
      });

      if (savedFile?.error) {
        throw new Error(savedFile.error);
      }

      Alert.alert(
        'Report exported',
        'Your CSV report has been saved successfully.',
      );
    } catch (exportError) {
      Alert.alert(
        'Export failed',
        exportError instanceof Error
          ? exportError.message
          : 'Unable to export this report. Please try again.',
      );
    } finally {
      const fileExists = await RNFS.exists(filePath);

      if (fileExists) {
        await RNFS.unlink(filePath);
      }

      setExporting(false);
    }
  };

  const maxRevenue = Math.max(
    ...trend.map(item => item.revenue),
    1,
  );

  const hasSales = (summary?.salesCount ?? 0) > 0;
  const hasRefunds = (summary?.refundsCount ?? 0) > 0;

  return (
    <ScreenContainer style={styles.screen}>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={theme.colors.primary}
          />
        }
      >
        <View style={styles.header}>
          <View style={styles.headerTextContainer}>
            <Text style={styles.eyebrow}>BUSINESS OVERVIEW</Text>
            <Text style={styles.heading}>Reports</Text>
            <Text style={styles.headerDescription}>
              Track your shop's performance.
            </Text>
          </View>

          <TouchableOpacity
            style={[
              styles.exportButton,
              (loading || exporting || !summary) &&
                styles.exportButtonDisabled,
            ]}
            onPress={handleExport}
            disabled={loading || exporting || !summary}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Export report as CSV"
          >
            {exporting ? (
              <ActivityIndicator
                size="small"
                color={theme.colors.white}
              />
            ) : (
              <Text style={styles.exportButtonText}>
                Export CSV
              </Text>
            )}
          </TouchableOpacity>
        </View>

        <View style={styles.filterSection}>
          <Text style={styles.filterLabel}>REPORT PERIOD</Text>

          <View style={styles.rangeSelector}>
            {rangeOptions.map(option => {
              const isSelected =
                selectedRange === option.value;

              return (
                <TouchableOpacity
                  key={option.value}
                  style={[
                    styles.rangeButton,
                    isSelected && styles.rangeButtonSelected,
                  ]}
                  activeOpacity={0.75}
                  onPress={() => setSelectedRange(option.value)}
                  accessibilityRole="button"
                  accessibilityState={{
                    selected: isSelected,
                  }}
                >
                  <Text
                    style={[
                      styles.rangeButtonText,
                      isSelected &&
                        styles.rangeButtonTextSelected,
                    ]}
                  >
                    {option.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {loading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator
              size="large"
              color={theme.colors.primary}
            />
            <Text style={styles.loadingText}>
              Loading reports...
            </Text>
          </View>
        ) : error ? (
          <View style={styles.errorCard}>
            <Text style={styles.errorTitle}>
              Couldn't load reports
            </Text>
            <Text style={styles.errorMessage}>{error}</Text>
            <TouchableOpacity
              style={styles.retryButton}
              onPress={() => loadReports()}
              activeOpacity={0.8}
            >
              <Text style={styles.retryButtonText}>
                Try again
              </Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            <View style={styles.summarySection}>
              <SectionHeader
                title="Performance"
                subtitle="Your sales and payment summary"
              />

              <View style={styles.summaryGrid}>
                <SummaryCard
                  title="Total sales"
                  value={formatCurrency(summary?.revenue ?? 0)}
                  description={`${summary?.salesCount ?? 0} transactions`}
                  color={theme.colors.primary}
                />

                <SummaryCard
                  title="Collected"
                  value={formatCurrency(summary?.collected ?? 0)}
                  description="Payments received in period"
                  color={theme.colors.success}
                />

                <SummaryCard
                  title="Outstanding"
                  value={formatCurrency(summary?.outstanding ?? 0)}
                  description="Remaining balance on sales"
                  color={theme.colors.warning}
                />

                <SummaryCard
                  title="Refunded"
                  value={formatCurrency(summary?.refundAmount ?? 0)}
                  description={`${summary?.refundsCount ?? 0} refunds issued`}
                  color={theme.colors.danger}
                />

                <SummaryCard
                  title="Estimated profit"
                  value={formatCurrency(
                    summary?.estimatedProfit ?? 0,
                  )}
                  description="After product cost and discounts"
                  color={
                    (summary?.estimatedProfit ?? 0) < 0
                      ? theme.colors.danger
                      : theme.colors.success
                  }
                />

                <SummaryCard
                  title="Transactions"
                  value={String(summary?.salesCount ?? 0)}
                  description="Completed and pending sales"
                  color={theme.colors.text}
                />
              </View>
            </View>

            <View style={styles.section}>
              <SectionHeader
                title="Sales trend"
                subtitle={
                  selectedRange === 'all'
                    ? 'Monthly revenue · Last 12 months'
                    : 'Revenue by day'
                }
              />

              <View style={styles.chartCard}>
                {trend.length === 0 ? (
                  <View style={styles.chartEmpty}>
                    <Text style={styles.emptyTitle}>
                      No sales in this period
                    </Text>
                    <Text style={styles.emptyDescription}>
                      Your sales trend will appear here.
                    </Text>
                  </View>
                ) : (
                  <>
                    <View style={styles.chartSummary}>
                      <Text style={styles.chartSummaryLabel}>
                        Revenue
                      </Text>
                      <Text style={styles.chartSummaryValue}>
                        {formatCurrency(summary?.revenue ?? 0)}
                      </Text>
                    </View>

                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                    >
                      <View style={styles.chartBars}>
                        {trend.map(item => {
                          const barHeight = Math.max(
                            4,
                            (item.revenue / maxRevenue) * 100,
                          );

                          return (
                            <View
                              key={item.period}
                              style={styles.barColumn}
                            >
                              <Text
                                style={styles.barValue}
                                numberOfLines={1}
                              >
                                {formatCompactCurrency(
                                  item.revenue,
                                )}
                              </Text>

                              <View style={styles.barTrack}>
                                <View
                                  style={[
                                    styles.bar,
                                    {
                                      height: `${barHeight}%`,
                                    },
                                  ]}
                                />
                              </View>

                              <Text style={styles.barLabel}>
                                {formatTrendLabel(item.period)}
                              </Text>
                            </View>
                          );
                        })}
                      </View>
                    </ScrollView>
                  </>
                )}
              </View>
            </View>

            <View style={styles.section}>
              <SectionHeader
                title="Best-selling products"
                subtitle="Top five products by quantity sold"
              />

              <View style={styles.productsCard}>
                {topProducts.length === 0 ? (
                  <View style={styles.productsEmpty}>
                    <Text style={styles.emptyTitle}>
                      No product sales yet
                    </Text>
                    <Text style={styles.emptyDescription}>
                      Products will appear here after a sale.
                    </Text>
                  </View>
                ) : (
                  topProducts.map((product, index) => (
                    <View
                      key={`${product.productName}-${index}`}
                      style={[
                        styles.productRow,
                        index === topProducts.length - 1 &&
                          styles.productRowLast,
                      ]}
                    >
                      <View style={styles.productRank}>
                        <Text style={styles.productRankText}>
                          {index + 1}
                        </Text>
                      </View>

                      <View style={styles.productInformation}>
                        <Text
                          style={styles.productName}
                          numberOfLines={1}
                        >
                          {product.productName}
                        </Text>
                        <Text style={styles.productQuantity}>
                          {formatQuantity(product.quantitySold)} sold
                        </Text>
                      </View>

                      <Text style={styles.productRevenue}>
                        {formatCurrency(product.revenue)}
                      </Text>
                    </View>
                  ))
                )}
              </View>
            </View>

            {!hasSales && !hasRefunds ? (
              <View style={styles.noSalesNote}>
                <Text style={styles.noSalesText}>
                  No sales or refunds were recorded during this period.
                </Text>
              </View>
            ) : null}

            <Text style={styles.disclaimer}>
              Refunded amounts are based on refund records created
              during the selected period. Sales revenue excludes
              cancelled and refunded invoices. Estimated profit is
              calculated using recorded purchase prices, item
              discounts and sale discounts. It does not include
              operating expenses or refund-related losses.
            </Text>
          </>
        )}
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
  content: {
    flexGrow: 1,
    padding: theme.spacing.lg,
    paddingBottom: 40,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: theme.spacing.xl,
  },
  headerTextContainer: {
    flex: 1,
    marginRight: theme.spacing.sm,
  },
  eyebrow: {
    color: theme.colors.textSecondary,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.6,
  },
  heading: {
    color: theme.colors.text,
    fontSize: 28,
    fontWeight: '800',
    marginTop: 4,
  },
  headerDescription: {
    color: theme.colors.textSecondary,
    fontSize: 12,
    marginTop: 4,
  },
  exportButton: {
    minHeight: 40,
    paddingHorizontal: theme.spacing.md,
    backgroundColor: theme.colors.primary,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exportButtonDisabled: {
    opacity: 0.5,
  },
  exportButtonText: {
    color: theme.colors.white,
    fontSize: 11,
    fontWeight: '800',
  },
  filterSection: {
    marginBottom: theme.spacing.xl,
  },
  filterLabel: {
    color: theme.colors.textSecondary,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginBottom: theme.spacing.sm,
  },
  rangeSelector: {
    flexDirection: 'row',
    backgroundColor: '#EAEFF6',
    borderRadius: 13,
    padding: 4,
  },
  rangeButton: {
    flex: 1,
    minHeight: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    paddingHorizontal: 3,
  },
  rangeButtonSelected: {
    backgroundColor: theme.colors.surface,
    elevation: 2,
  },
  rangeButtonText: {
    color: theme.colors.textSecondary,
    fontSize: 10,
    fontWeight: '700',
  },
  rangeButtonTextSelected: {
    color: theme.colors.primary,
  },
  summarySection: {
    marginBottom: theme.spacing.xl,
  },
  section: {
    marginBottom: theme.spacing.xl,
  },
  sectionHeader: {
    marginBottom: theme.spacing.md,
  },
  sectionTitle: {
    color: theme.colors.text,
    fontSize: 18,
    fontWeight: '800',
  },
  sectionSubtitle: {
    color: theme.colors.textSecondary,
    fontSize: 11,
    marginTop: 4,
  },
  summaryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  summaryCard: {
    width: '48.5%',
    minHeight: 112,
    backgroundColor: theme.colors.surface,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.sm,
  },
  summaryCardFull: {
    width: '100%',
    minHeight: 96,
  },
  summaryTitle: {
    color: theme.colors.textSecondary,
    fontSize: 11,
    fontWeight: '700',
  },
  summaryValue: {
    fontSize: 18,
    fontWeight: '800',
    marginTop: 10,
  },
  summaryDescription: {
    color: theme.colors.textSecondary,
    fontSize: 9,
    marginTop: 5,
    lineHeight: 13,
  },
  chartCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing.md,
  },
  chartSummary: {
    marginBottom: theme.spacing.md,
  },
  chartSummaryLabel: {
    color: theme.colors.textSecondary,
    fontSize: 10,
    fontWeight: '700',
  },
  chartSummaryValue: {
    color: theme.colors.text,
    fontSize: 20,
    fontWeight: '800',
    marginTop: 3,
  },
  chartBars: {
    minHeight: 165,
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingTop: 8,
  },
  barColumn: {
    width: 62,
    height: 150,
    alignItems: 'center',
    justifyContent: 'flex-end',
    marginRight: 5,
  },
  barValue: {
    color: theme.colors.textSecondary,
    fontSize: 8,
    marginBottom: 5,
    maxWidth: 60,
  },
  barTrack: {
    width: 24,
    height: 100,
    backgroundColor: '#EFF4FB',
    borderRadius: 7,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  bar: {
    width: '100%',
    backgroundColor: theme.colors.primary,
    borderRadius: 7,
  },
  barLabel: {
    color: theme.colors.textSecondary,
    fontSize: 9,
    marginTop: 7,
  },
  chartEmpty: {
    minHeight: 125,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    color: theme.colors.text,
    fontSize: 13,
    fontWeight: '700',
  },
  emptyDescription: {
    color: theme.colors.textSecondary,
    fontSize: 11,
    marginTop: 5,
    textAlign: 'center',
  },
  productsCard: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 16,
    paddingHorizontal: theme.spacing.md,
  },
  productRow: {
    minHeight: 70,
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    paddingVertical: theme.spacing.sm,
  },
  productRowLast: {
    borderBottomWidth: 0,
  },
  productRank: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  productRankText: {
    color: theme.colors.primary,
    fontSize: 12,
    fontWeight: '800',
  },
  productInformation: {
    flex: 1,
    marginLeft: theme.spacing.md,
    marginRight: theme.spacing.sm,
  },
  productName: {
    color: theme.colors.text,
    fontSize: 12,
    fontWeight: '700',
  },
  productQuantity: {
    color: theme.colors.textSecondary,
    fontSize: 10,
    marginTop: 4,
  },
  productRevenue: {
    color: theme.colors.text,
    fontSize: 11,
    fontWeight: '800',
  },
  productsEmpty: {
    minHeight: 110,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noSalesNote: {
    backgroundColor: '#EFF6FF',
    borderRadius: 12,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
  },
  noSalesText: {
    color: theme.colors.primaryDark,
    fontSize: 11,
    lineHeight: 17,
  },
  disclaimer: {
    color: theme.colors.textSecondary,
    fontSize: 10,
    lineHeight: 16,
    marginBottom: theme.spacing.lg,
  },
  loadingContainer: {
    minHeight: 260,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    color: theme.colors.textSecondary,
    fontSize: 12,
    marginTop: theme.spacing.md,
  },
  errorCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing.lg,
    alignItems: 'center',
  },
  errorTitle: {
    color: theme.colors.danger,
    fontSize: 15,
    fontWeight: '800',
  },
  errorMessage: {
    color: theme.colors.textSecondary,
    fontSize: 11,
    textAlign: 'center',
    marginTop: theme.spacing.sm,
  },
  retryButton: {
    backgroundColor: theme.colors.primary,
    paddingHorizontal: theme.spacing.xl,
    paddingVertical: theme.spacing.sm,
    borderRadius: 10,
    marginTop: theme.spacing.lg,
  },
  retryButtonText: {
    color: theme.colors.white,
    fontSize: 12,
    fontWeight: '700',
  },
});

export default ReportsScreen;
