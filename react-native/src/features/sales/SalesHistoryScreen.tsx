
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import ScreenContainer from '../../components/common/ScreenContainer';
import { salesRepository } from '../../db/repositories';
import type { Sale, SaleItem } from '../../types/sale';
import type { RootStackParamList } from '../../app/navigation/types';
import theme from '../../theme';

type Props = NativeStackScreenProps<RootStackParamList, 'Sales'>;

const formatCurrency = (amount: number): string =>
  `Rs. ${amount.toLocaleString('en-PK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const formatDate = (value: string): string => {
  const date = new Date(value.replace(' ', 'T'));

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleString('en-PK', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const getStatusStyle = (status: Sale['status']) => {
  switch (status) {
    case 'completed':
      return styles.completedStatus;
    case 'pending':
      return styles.pendingStatus;
    case 'cancelled':
      return styles.cancelledStatus;
    case 'refunded':
      return styles.refundedStatus;
    default:
      return styles.pendingStatus;
  }
};

const getStatusLabel = (status: Sale['status']): string =>
  status.charAt(0).toUpperCase() + status.slice(1);

const SalesHistoryScreen = ({ navigation }: Props) => {
  const [sales, setSales] = useState<Sale[]>([]);
  const [search, setSearch] = useState('');
  const [selectedSaleId, setSelectedSaleId] = useState<number | null>(null);
  const [selectedItems, setSelectedItems] = useState<SaleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [itemsLoading, setItemsLoading] = useState(false);
  const [error, setError] = useState('');

  const loadSales = useCallback(async (isRefresh = false) => {
    try {
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      setError('');

      const result = await salesRepository.getAll();
      setSales(result);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : 'Unable to load sales.',
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadSales();
  }, [loadSales]);

  const filteredSales = useMemo(() => {
    const keyword = search.trim().toLowerCase();

    if (!keyword) {
      return sales;
    }

    return sales.filter(sale =>
      sale.invoice_number.toLowerCase().includes(keyword),
    );
  }, [sales, search]);

  const totalSales = useMemo(
    () =>
      sales.reduce(
        (total, sale) =>
          sale.status === 'cancelled' || sale.status === 'refunded'
            ? total
            : total + sale.total_amount,
        0,
      ),
    [sales],
  );

  const handleSalePress = async (sale: Sale) => {
    if (selectedSaleId === sale.id) {
      setSelectedSaleId(null);
      setSelectedItems([]);
      return;
    }

    try {
      setSelectedSaleId(sale.id);
      setSelectedItems([]);
      setItemsLoading(true);

      const items = await salesRepository.getItems(sale.id);

      setSelectedItems(items);
    } catch (loadError) {
      setSelectedSaleId(null);

      Alert.alert(
        'Unable to load invoice',
        loadError instanceof Error
          ? loadError.message
          : 'Unable to load sale items.',
      );
    } finally {
      setItemsLoading(false);
    }
  };

  return (
    <ScreenContainer style={styles.screen}>
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
          activeOpacity={0.7}
        >
          <Text style={styles.backText}>‹</Text>
        </TouchableOpacity>

        <View style={styles.headerInformation}>
          <Text style={styles.title}>Sales History</Text>
          <Text style={styles.subtitle}>
            View your previous transactions
          </Text>
        </View>

        <TouchableOpacity
          style={styles.newSaleButton}
          onPress={() => navigation.navigate('NewSale')}
          activeOpacity={0.8}
        >
          <Text style={styles.newSaleButtonText}>+ Sale</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.overviewCard}>
        <View>
          <Text style={styles.overviewLabel}>Total recorded sales</Text>
          <Text style={styles.overviewAmount}>
            {formatCurrency(totalSales)}
          </Text>
        </View>

        <View style={styles.overviewCount}>
          <Text style={styles.overviewCountNumber}>
            {sales.length}
          </Text>
          <Text style={styles.overviewCountLabel}>Invoices</Text>
        </View>
      </View>

      <TextInput
        style={styles.searchInput}
        placeholder="Search invoice number"
        placeholderTextColor={theme.colors.textSecondary}
        value={search}
        onChangeText={setSearch}
        autoCapitalize="none"
      />

      <View style={styles.listHeader}>
        <Text style={styles.sectionTitle}>Transactions</Text>
        <Text style={styles.listCount}>
          {filteredSales.length} records
        </Text>
      </View>

      {loading ? (
        <View style={styles.centerMessage}>
          <ActivityIndicator
            size="large"
            color={theme.colors.primary}
          />
        </View>
      ) : error ? (
        <View style={styles.centerMessage}>
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity onPress={() => loadSales()}>
            <Text style={styles.retryText}>Try again</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => loadSales(true)}
              tintColor={theme.colors.primary}
            />
          }
          contentContainerStyle={styles.listContent}
        >
          {filteredSales.length === 0 ? (
            <View style={styles.emptyState}>
              <Text style={styles.emptyTitle}>
                {search ? 'No matching invoices' : 'No sales yet'}
              </Text>
              <Text style={styles.emptyDescription}>
                {search
                  ? 'Try searching with another invoice number.'
                  : 'Completed transactions will appear here.'}
              </Text>

              {!search && (
                <TouchableOpacity
                  style={styles.emptyAction}
                  onPress={() => navigation.navigate('NewSale')}
                >
                  <Text style={styles.emptyActionText}>
                    Start your first sale
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          ) : (
            filteredSales.map(sale => {
              const expanded = selectedSaleId === sale.id;

              return (
                <View key={sale.id} style={styles.saleCard}>
                  <TouchableOpacity
                    style={styles.saleCardPressable}
                    activeOpacity={0.75}
                    onPress={() => handleSalePress(sale)}
                  >
                    <View style={styles.saleTopRow}>
                      <View style={styles.invoiceInformation}>
                        <Text style={styles.invoiceNumber}>
                          {sale.invoice_number}
                        </Text>
                        <Text style={styles.saleDate}>
                          {formatDate(sale.created_at)}
                        </Text>
                      </View>

                      <View
                        style={[
                          styles.statusBadge,
                          getStatusStyle(sale.status),
                        ]}
                      >
                        <Text style={styles.statusText}>
                          {getStatusLabel(sale.status)}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.saleBottomRow}>
                      <View>
                        <Text style={styles.saleAmountLabel}>
                          Total amount
                        </Text>
                        <Text style={styles.saleAmount}>
                          {formatCurrency(sale.total_amount)}
                        </Text>
                      </View>

                      <View style={styles.paymentInformation}>
                        <Text style={styles.paymentLabel}>Paid</Text>
                        <Text style={styles.paymentAmount}>
                          {formatCurrency(sale.paid_amount)}
                        </Text>
                      </View>

                      <Text style={styles.expandArrow}>
                        {expanded ? '⌃' : '⌄'}
                      </Text>
                    </View>
                  </TouchableOpacity>

                  {expanded && (
                    <View style={styles.detailsContainer}>
                      <View style={styles.detailsDivider} />

                      <Text style={styles.detailsTitle}>
                        Invoice details
                      </Text>

                      {itemsLoading ? (
                        <ActivityIndicator
                          color={theme.colors.primary}
                          style={styles.itemsLoader}
                        />
                      ) : selectedItems.length === 0 ? (
                        <Text style={styles.emptyDescription}>
                          No sale items found.
                        </Text>
                      ) : (
                        selectedItems.map(item => (
                          <View
                            key={item.id}
                            style={styles.itemRow}
                          >
                            <View style={styles.itemInformation}>
                              <Text style={styles.itemName}>
                                {item.product_name}
                              </Text>
                              <Text style={styles.itemMeta}>
                                {item.quantity} ×{' '}
                                {formatCurrency(item.unit_price)}
                              </Text>
                            </View>

                            <Text style={styles.itemTotal}>
                              {formatCurrency(item.total_amount)}
                            </Text>
                          </View>
                        ))
                      )}

                      <View style={styles.detailsDivider} />

                      <View style={styles.detailSummaryRow}>
                        <Text style={styles.detailLabel}>Subtotal</Text>
                        <Text style={styles.detailValue}>
                          {formatCurrency(sale.subtotal)}
                        </Text>
                      </View>

                      <View style={styles.detailSummaryRow}>
                        <Text style={styles.detailLabel}>Discount</Text>
                        <Text style={styles.detailValue}>
                          {formatCurrency(sale.discount)}
                        </Text>
                      </View>

                      <View style={styles.detailSummaryRow}>
                        <Text style={styles.detailLabel}>Tax</Text>
                        <Text style={styles.detailValue}>
                          {formatCurrency(sale.tax_amount)}
                        </Text>
                      </View>

                      <View style={styles.detailSummaryRow}>
                        <Text style={styles.detailLabel}>Paid</Text>
                        <Text style={styles.detailValue}>
                          {formatCurrency(sale.paid_amount)}
                        </Text>
                      </View>

                      <View style={styles.detailSummaryRow}>
                        <Text style={styles.dueLabel}>Remaining due</Text>
                        <Text style={styles.dueAmount}>
                          {formatCurrency(sale.due_amount)}
                        </Text>
                      </View>

                      {sale.notes ? (
                        <View style={styles.notesContainer}>
                          <Text style={styles.detailLabel}>Notes</Text>
                          <Text style={styles.notesText}>
                            {sale.notes}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  )}
                </View>
              );
            })
          )}
        </ScrollView>
      )}
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  screen: {
    paddingTop: theme.spacing.sm,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: theme.spacing.lg,
  },
  backButton: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backText: {
    fontSize: 32,
    lineHeight: 36,
    color: theme.colors.text,
  },
  headerInformation: {
    flex: 1,
    marginLeft: theme.spacing.md,
  },
  title: {
    fontSize: 21,
    fontWeight: '700',
    color: theme.colors.text,
  },
  subtitle: {
    fontSize: 11,
    color: theme.colors.textSecondary,
    marginTop: 3,
  },
  newSaleButton: {
    backgroundColor: theme.colors.primary,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: 10,
    borderRadius: 10,
  },
  newSaleButtonText: {
    color: theme.colors.white,
    fontWeight: '700',
    fontSize: 12,
  },
  overviewCard: {
    backgroundColor: theme.colors.secondary,
    borderRadius: 16,
    padding: theme.spacing.lg,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: theme.spacing.lg,
  },
  overviewLabel: {
    color: '#CBD5E1',
    fontSize: 12,
  },
  overviewAmount: {
    color: theme.colors.white,
    fontSize: 21,
    fontWeight: '800',
    marginTop: 7,
  },
  overviewCount: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderRadius: 12,
    minWidth: 66,
    padding: theme.spacing.sm,
  },
  overviewCountNumber: {
    color: theme.colors.white,
    fontSize: 19,
    fontWeight: '800',
  },
  overviewCountLabel: {
    color: '#CBD5E1',
    fontSize: 10,
    marginTop: 2,
  },
  searchInput: {
    height: 46,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 11,
    paddingHorizontal: theme.spacing.md,
    color: theme.colors.text,
    fontSize: 13,
  },
  listHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: theme.spacing.xl,
    marginBottom: theme.spacing.sm,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: theme.colors.text,
  },
  listCount: {
    color: theme.colors.textSecondary,
    fontSize: 11,
  },
  listContent: {
    paddingBottom: theme.spacing.xxxl,
  },
  centerMessage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: theme.spacing.xl,
  },
  errorText: {
    color: theme.colors.danger,
    fontSize: 13,
    textAlign: 'center',
  },
  retryText: {
    color: theme.colors.primary,
    fontWeight: '700',
    marginTop: theme.spacing.md,
  },
  emptyState: {
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing.xl,
    marginTop: theme.spacing.sm,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: theme.colors.text,
  },
  emptyDescription: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    marginTop: theme.spacing.sm,
    lineHeight: 18,
  },
  emptyAction: {
    backgroundColor: theme.colors.primary,
    borderRadius: 10,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.md,
    marginTop: theme.spacing.lg,
  },
  emptyActionText: {
    color: theme.colors.white,
    fontSize: 12,
    fontWeight: '700',
  },
  saleCard: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 14,
    marginBottom: theme.spacing.md,
    overflow: 'hidden',
  },
  saleCardPressable: {
    padding: theme.spacing.md,
  },
  saleTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  invoiceInformation: {
    flex: 1,
  },
  invoiceNumber: {
    color: theme.colors.text,
    fontSize: 14,
    fontWeight: '700',
  },
  saleDate: {
    color: theme.colors.textSecondary,
    fontSize: 10,
    marginTop: 5,
  },
  statusBadge: {
    borderRadius: 7,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  completedStatus: {
    backgroundColor: '#DCFCE7',
  },
  pendingStatus: {
    backgroundColor: '#FEF3C7',
  },
  cancelledStatus: {
    backgroundColor: '#FEE2E2',
  },
  refundedStatus: {
    backgroundColor: '#EDE9FE',
  },
  statusText: {
    color: theme.colors.text,
    fontSize: 10,
    fontWeight: '700',
  },
  saleBottomRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    marginTop: theme.spacing.lg,
  },
  saleAmountLabel: {
    color: theme.colors.textSecondary,
    fontSize: 10,
  },
  saleAmount: {
    color: theme.colors.text,
    fontSize: 16,
    fontWeight: '800',
    marginTop: 4,
  },
  paymentInformation: {
    marginLeft: 'auto',
    alignItems: 'flex-end',
  },
  paymentLabel: {
    color: theme.colors.textSecondary,
    fontSize: 10,
  },
  paymentAmount: {
    color: theme.colors.success,
    fontSize: 13,
    fontWeight: '700',
    marginTop: 4,
  },
  expandArrow: {
    color: theme.colors.textSecondary,
    fontSize: 23,
    marginLeft: theme.spacing.md,
    lineHeight: 25,
  },
  detailsContainer: {
    paddingHorizontal: theme.spacing.md,
    paddingBottom: theme.spacing.md,
  },
  detailsDivider: {
    height: 1,
    backgroundColor: theme.colors.border,
    marginVertical: theme.spacing.md,
  },
  detailsTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: theme.colors.text,
    marginBottom: theme.spacing.sm,
  },
  itemsLoader: {
    padding: theme.spacing.lg,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: theme.spacing.sm,
  },
  itemInformation: {
    flex: 1,
    paddingRight: theme.spacing.sm,
  },
  itemName: {
    color: theme.colors.text,
    fontSize: 12,
    fontWeight: '600',
  },
  itemMeta: {
    color: theme.colors.textSecondary,
    fontSize: 10,
    marginTop: 4,
  },
  itemTotal: {
    color: theme.colors.text,
    fontSize: 12,
    fontWeight: '700',
  },
  detailSummaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginVertical: 5,
  },
  detailLabel: {
    color: theme.colors.textSecondary,
    fontSize: 11,
  },
  detailValue: {
    color: theme.colors.text,
    fontSize: 11,
    fontWeight: '600',
  },
  dueLabel: {
    color: theme.colors.danger,
    fontSize: 12,
    fontWeight: '700',
  },
  dueAmount: {
    color: theme.colors.danger,
    fontSize: 13,
    fontWeight: '800',
  },
  notesContainer: {
    marginTop: theme.spacing.md,
    padding: theme.spacing.md,
    backgroundColor: theme.colors.background,
    borderRadius: 9,
  },
  notesText: {
    color: theme.colors.text,
    fontSize: 12,
    marginTop: 5,
  },
});

export default SalesHistoryScreen;
