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
import {
  saleClosureRepository,
  salesRepository,
} from '../../db/repositories';
import receiptPrinter from '../../services/printer/receiptPrinter';
import type {
  Payment,
  PaymentMethod,
  Refund,
  Sale,
  SaleItem,
} from '../../types/sale';
import type { RootStackParamList } from '../../app/navigation/types';
import theme from '../../theme';

type Props = NativeStackScreenProps<RootStackParamList, 'Sales'>;

const PAYMENT_METHODS: {
  label: string;
  value: PaymentMethod;
}[] = [
  { label: 'Cash', value: 'cash' },
  { label: 'Card', value: 'card' },
  { label: 'Bank', value: 'bank' },
  { label: 'Other', value: 'other' },
];

const formatCurrency = (amount: number): string =>
  `Rs. ${amount.toLocaleString('en-PK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const formatDate = (value: string): string => {
  const normalized = value.includes('T')
    ? value
    : value.replace(' ', 'T');

  const date = new Date(
    /(?:Z|[+-]\d{2}:\d{2})$/.test(normalized)
      ? normalized
      : `${normalized}Z`,
  );

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleString('en-PK', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
};

const parseAmount = (value: string): number => {
  if (!value.trim()) {
    return 0;
  }

  const amount = Number(value);
  return Number.isFinite(amount) ? amount : 0;
};

const SalesHistoryScreen = ({ navigation }: Props) => {
  const [sales, setSales] = useState<Sale[]>([]);
  const [expandedSaleId, setExpandedSaleId] = useState<number | null>(null);
  const [items, setItems] = useState<SaleItem[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [refunds, setRefunds] = useState<Refund[]>([]);

  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [savingPayment, setSavingPayment] = useState(false);
  const [savingRefund, setSavingRefund] = useState(false);
  const [printingSaleId, setPrintingSaleId] = useState<number | null>(null);
  const [cancellingSaleId, setCancellingSaleId] = useState<number | null>(null);
  const [error, setError] = useState('');

  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentReference, setPaymentReference] = useState('');
  const [paymentMethod, setPaymentMethod] =
    useState<PaymentMethod>('cash');

  const [refundMethod, setRefundMethod] =
    useState<PaymentMethod>('cash');
  const [refundReference, setRefundReference] = useState('');
  const [refundNotes, setRefundNotes] = useState('');
  const [restockRefundItems, setRestockRefundItems] = useState(true);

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
      sales
        .filter(
          sale =>
            sale.status !== 'cancelled' &&
            sale.status !== 'refunded',
        )
        .reduce((total, sale) => total + sale.total_amount, 0),
    [sales],
  );

  const outstandingTotal = useMemo(
    () =>
      sales
        .filter(sale => sale.status === 'pending')
        .reduce((total, sale) => total + sale.due_amount, 0),
    [sales],
  );

  const resetRefundForm = () => {
    setRefundMethod('cash');
    setRefundReference('');
    setRefundNotes('');
    setRestockRefundItems(true);
  };

  const refreshSaleDetails = async (saleId: number) => {
    const [
      updatedSales,
      updatedItems,
      updatedPayments,
      updatedRefunds,
    ] = await Promise.all([
      salesRepository.getAll(),
      salesRepository.getItems(saleId),
      salesRepository.getPayments(saleId),
      saleClosureRepository.getRefunds(saleId),
    ]);

    setSales(updatedSales);
    setItems(updatedItems);
    setPayments(updatedPayments);
    setRefunds(updatedRefunds);
  };

  const openDetails = async (sale: Sale) => {
    if (expandedSaleId === sale.id) {
      setExpandedSaleId(null);
      setItems([]);
      setPayments([]);
      setRefunds([]);
      return;
    }

    setExpandedSaleId(sale.id);
    setItems([]);
    setPayments([]);
    setRefunds([]);
    setPaymentAmount('');
    setPaymentReference('');
    setPaymentMethod('cash');
    resetRefundForm();

    try {
      setDetailsLoading(true);

      const [
        saleItems,
        salePayments,
        saleRefunds,
      ] = await Promise.all([
        salesRepository.getItems(sale.id),
        salesRepository.getPayments(sale.id),
        saleClosureRepository.getRefunds(sale.id),
      ]);

      setItems(saleItems);
      setPayments(salePayments);
      setRefunds(saleRefunds);
    } catch (detailsError) {
      Alert.alert(
        'Unable to load details',
        detailsError instanceof Error
          ? detailsError.message
          : 'Please try again.',
      );
    } finally {
      setDetailsLoading(false);
    }
  };

  const handlePrintReceipt = async (sale: Sale) => {
    if (printingSaleId !== null) {
      return;
    }

    try {
      setPrintingSaleId(sale.id);
      await receiptPrinter.printSaleReceipt(sale.id);
    } catch (printError) {
      Alert.alert(
        'Unable to print receipt',
        printError instanceof Error
          ? printError.message
          : 'Please try again.',
      );
    } finally {
      setPrintingSaleId(null);
    }
  };

  const handleCollectPayment = async (sale: Sale) => {
    if (savingPayment) {
      return;
    }

    const amount = parseAmount(paymentAmount);

    if (amount <= 0) {
      Alert.alert(
        'Invalid amount',
        'Enter a payment amount greater than zero.',
      );
      return;
    }

    if (amount > sale.due_amount) {
      Alert.alert(
        'Invalid amount',
        'Payment cannot exceed the outstanding balance.',
      );
      return;
    }

    try {
      setSavingPayment(true);

      await salesRepository.collectPayment({
        sale_id: sale.id,
        amount,
        payment_method: paymentMethod,
        reference_number: paymentReference.trim() || null,
      });

      setPaymentAmount('');
      setPaymentReference('');

      await refreshSaleDetails(sale.id);

      Alert.alert(
        'Payment received',
        'The payment has been recorded successfully.',
      );
    } catch (paymentError) {
      Alert.alert(
        'Payment failed',
        paymentError instanceof Error
          ? paymentError.message
          : 'Unable to record payment.',
      );
    } finally {
      setSavingPayment(false);
    }
  };

  const performCancelSale = async (sale: Sale): Promise<void> => {
    try {
      setCancellingSaleId(sale.id);

      await saleClosureRepository.cancelUnpaidSale(sale.id);
      await refreshSaleDetails(sale.id);

      Alert.alert(
        'Sale cancelled',
        'The invoice has been cancelled and stock quantities have been restored.',
      );
    } catch (cancelError) {
      Alert.alert(
        'Unable to cancel sale',
        cancelError instanceof Error
          ? cancelError.message
          : 'Please refresh and try again.',
      );
    } finally {
      setCancellingSaleId(null);
    }
  };

  const handleCancelSale = (sale: Sale) => {
    if (
      cancellingSaleId !== null ||
      sale.paid_amount > 0 ||
      sale.status === 'cancelled' ||
      sale.status === 'refunded'
    ) {
      return;
    }

    Alert.alert(
      'Cancel this sale?',
      [
        `Invoice: ${sale.invoice_number}`,
        `Amount: ${formatCurrency(sale.total_amount)}`,
        '',
        'This will cancel the invoice and restore its sold quantities to product stock.',
        'This action cannot be undone.',
      ].join('\n'),
      [
        {
          text: 'Keep sale',
          style: 'cancel',
        },
        {
          text: 'Cancel sale',
          style: 'destructive',
          onPress: () => performCancelSale(sale),
        },
      ],
    );
  };

  const performRefundSale = async (sale: Sale): Promise<void> => {
    if (savingRefund) {
      return;
    }

    try {
      setSavingRefund(true);

      await saleClosureRepository.refundSale({
        sale_id: sale.id,
        payment_method: refundMethod,
        restock_items: restockRefundItems,
        reference_number: refundReference.trim() || null,
        notes: refundNotes.trim() || null,
      });

      resetRefundForm();
      await refreshSaleDetails(sale.id);

      Alert.alert(
        'Refund recorded',
        `A refund of ${formatCurrency(sale.paid_amount)} has been recorded.`,
      );
    } catch (refundError) {
      Alert.alert(
        'Unable to process refund',
        refundError instanceof Error
          ? refundError.message
          : 'Please refresh and try again.',
      );
    } finally {
      setSavingRefund(false);
    }
  };

  const handleRefundSale = (sale: Sale) => {
    if (
      savingRefund ||
      sale.paid_amount <= 0 ||
      sale.status === 'cancelled' ||
      sale.status === 'refunded'
    ) {
      return;
    }

    Alert.alert(
      'Confirm full refund?',
      [
        `Invoice: ${sale.invoice_number}`,
        `Refund amount: ${formatCurrency(sale.paid_amount)}`,
        `Restock items: ${restockRefundItems ? 'Yes' : 'No'}`,
        '',
        'This records a refund for the full amount received. This action cannot be undone.',
      ].join('\n'),
      [
        {
          text: 'Go back',
          style: 'cancel',
        },
        {
          text: 'Confirm refund',
          style: 'destructive',
          onPress: () => performRefundSale(sale),
        },
      ],
    );
  };

  return (
    <ScreenContainer style={styles.screen}>
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={styles.backButton}
          activeOpacity={0.7}
        >
          <Text style={styles.backText}>‹</Text>
        </TouchableOpacity>

        <View style={styles.headerText}>
          <Text style={styles.title}>Sales history</Text>
          <Text style={styles.subtitle}>
            Invoices, payments and refunds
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

      <View style={styles.overview}>
        <View style={styles.overviewCard}>
          <Text style={styles.overviewLabel}>Total sales</Text>
          <Text style={styles.overviewValue}>
            {formatCurrency(totalSales)}
          </Text>
        </View>

        <View style={styles.overviewCard}>
          <Text style={styles.overviewLabel}>Outstanding</Text>
          <Text style={[styles.overviewValue, styles.outstandingValue]}>
            {formatCurrency(outstandingTotal)}
          </Text>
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

      {loading ? (
        <ActivityIndicator
          size="large"
          color={theme.colors.primary}
          style={styles.loader}
        />
      ) : error ? (
        <View style={styles.messageBox}>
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
            <View style={styles.emptyBox}>
              <Text style={styles.emptyTitle}>No sales found</Text>
              <Text style={styles.emptyDescription}>
                {search
                  ? 'Try another invoice number.'
                  : 'Recorded sales will appear here.'}
              </Text>
            </View>
          ) : (
            filteredSales.map(sale => {
              const expanded = expandedSaleId === sale.id;
              const printing = printingSaleId === sale.id;
              const cancelling = cancellingSaleId === sale.id;
              const canCancel =
                sale.paid_amount <= 0 &&
                sale.status !== 'cancelled' &&
                sale.status !== 'refunded';
              const canRefund =
                sale.paid_amount > 0 &&
                sale.status !== 'cancelled' &&
                sale.status !== 'refunded';

              const statusStyle =
                sale.status === 'completed'
                  ? styles.completedBadge
                  : sale.status === 'pending'
                    ? styles.pendingBadge
                    : styles.cancelledBadge;

              const statusTextStyle =
                sale.status === 'completed'
                  ? styles.completedText
                  : sale.status === 'pending'
                    ? styles.pendingText
                    : styles.cancelledText;

              return (
                <View key={sale.id} style={styles.saleCard}>
                  <TouchableOpacity
                    style={styles.saleHeader}
                    activeOpacity={0.75}
                    onPress={() => openDetails(sale)}
                  >
                    <View style={styles.saleMain}>
                      <Text style={styles.invoiceNumber}>
                        {sale.invoice_number}
                      </Text>
                      <Text style={styles.saleDate}>
                        {formatDate(sale.created_at)}
                      </Text>
                    </View>

                    <View style={styles.saleRight}>
                      <Text style={styles.saleTotal}>
                        {formatCurrency(sale.total_amount)}
                      </Text>

                      <View style={[styles.statusBadge, statusStyle]}>
                        <Text style={[styles.statusText, statusTextStyle]}>
                          {sale.status.toUpperCase()}
                        </Text>
                      </View>
                    </View>
                  </TouchableOpacity>

                  <View style={styles.saleSummary}>
                    <View>
                      <Text style={styles.smallLabel}>Received</Text>
                      <Text style={styles.paidAmount}>
                        {formatCurrency(sale.paid_amount)}
                      </Text>
                    </View>

                    <View style={styles.dueContainer}>
                      <Text style={styles.smallLabel}>Due</Text>
                      <Text
                        style={[
                          styles.dueAmount,
                          sale.due_amount <= 0 && styles.noDueAmount,
                        ]}
                      >
                        {formatCurrency(sale.due_amount)}
                      </Text>
                    </View>

                    <Text style={styles.expandText}>
                      {expanded ? 'Hide details' : 'View details'}
                    </Text>
                  </View>

                  {expanded && (
                    <View style={styles.details}>
                      {detailsLoading ? (
                        <ActivityIndicator
                          color={theme.colors.primary}
                          style={styles.detailsLoader}
                        />
                      ) : (
                        <>
                          <TouchableOpacity
                            style={[
                              styles.printButton,
                              printing && styles.disabledButton,
                            ]}
                            onPress={() => handlePrintReceipt(sale)}
                            disabled={printing || printingSaleId !== null}
                            activeOpacity={0.8}
                          >
                            {printing ? (
                              <ActivityIndicator color={theme.colors.white} />
                            ) : (
                              <Text style={styles.printButtonText}>
                                Print receipt
                              </Text>
                            )}
                          </TouchableOpacity>

                          {canCancel && (
                            <TouchableOpacity
                              style={[
                                styles.cancelButton,
                                cancelling && styles.disabledButton,
                              ]}
                              onPress={() => handleCancelSale(sale)}
                              disabled={
                                cancelling ||
                                cancellingSaleId !== null
                              }
                              activeOpacity={0.8}
                            >
                              {cancelling ? (
                                <ActivityIndicator color={theme.colors.danger} />
                              ) : (
                                <Text style={styles.cancelButtonText}>
                                  Cancel unpaid sale
                                </Text>
                              )}
                            </TouchableOpacity>
                          )}

                          {canRefund && (
                            <>
                              <View style={styles.detailDivider} />

                              <Text style={styles.detailsTitle}>
                                Refund sale
                              </Text>

                              <Text style={styles.refundAmount}>
                                Full refund: {formatCurrency(sale.paid_amount)}
                              </Text>

                              <Text style={styles.inputLabel}>
                                Refund method
                              </Text>

                              <View style={styles.paymentMethods}>
                                {PAYMENT_METHODS.map(method => {
                                  const selected =
                                    refundMethod === method.value;

                                  return (
                                    <TouchableOpacity
                                      key={method.value}
                                      style={[
                                        styles.paymentMethod,
                                        selected &&
                                          styles.paymentMethodSelected,
                                      ]}
                                      onPress={() =>
                                        setRefundMethod(method.value)
                                      }
                                      activeOpacity={0.7}
                                    >
                                      <Text
                                        style={[
                                          styles.paymentMethodText,
                                          selected &&
                                            styles.paymentMethodTextSelected,
                                        ]}
                                      >
                                        {method.label}
                                      </Text>
                                    </TouchableOpacity>
                                  );
                                })}
                              </View>

                              <TextInput
                                style={styles.paymentInput}
                                value={refundReference}
                                onChangeText={setRefundReference}
                                placeholder="Refund reference (optional)"
                                placeholderTextColor={
                                  theme.colors.textSecondary
                                }
                                autoCapitalize="none"
                              />

                              <TextInput
                                style={[styles.paymentInput, styles.notesInput]}
                                value={refundNotes}
                                onChangeText={setRefundNotes}
                                placeholder="Refund notes (optional)"
                                placeholderTextColor={
                                  theme.colors.textSecondary
                                }
                                multiline
                              />

                              <TouchableOpacity
                                style={styles.restockOption}
                                onPress={() =>
                                  setRestockRefundItems(value => !value)
                                }
                                activeOpacity={0.7}
                              >
                                <View
                                  style={[
                                    styles.checkbox,
                                    restockRefundItems &&
                                      styles.checkboxSelected,
                                  ]}
                                >
                                  {restockRefundItems ? (
                                    <Text style={styles.checkboxTick}>✓</Text>
                                  ) : null}
                                </View>
                                <View style={styles.restockTextContainer}>
                                  <Text style={styles.restockTitle}>
                                    Return items to stock
                                  </Text>
                                  <Text style={styles.restockDescription}>
                                    Restore refunded quantities to inventory.
                                  </Text>
                                </View>
                              </TouchableOpacity>

                              <TouchableOpacity
                                style={[
                                  styles.refundButton,
                                  savingRefund && styles.disabledButton,
                                ]}
                                disabled={savingRefund}
                                onPress={() => handleRefundSale(sale)}
                                activeOpacity={0.8}
                              >
                                {savingRefund ? (
                                  <ActivityIndicator
                                    color={theme.colors.white}
                                  />
                                ) : (
                                  <Text style={styles.refundButtonText}>
                                    Confirm full refund
                                  </Text>
                                )}
                              </TouchableOpacity>
                            </>
                          )}

                          <Text style={styles.detailsTitle}>Items</Text>

                          {items.map(item => (
                            <View key={item.id} style={styles.itemRow}>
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
                          ))}

                          <View style={styles.detailDivider} />

                          <View style={styles.detailRow}>
                            <Text style={styles.detailLabel}>Subtotal</Text>
                            <Text style={styles.detailValue}>
                              {formatCurrency(sale.subtotal)}
                            </Text>
                          </View>

                          <View style={styles.detailRow}>
                            <Text style={styles.detailLabel}>Discount</Text>
                            <Text style={styles.detailValue}>
                              {formatCurrency(sale.discount)}
                            </Text>
                          </View>

                          <View style={styles.detailRow}>
                            <Text style={styles.detailLabel}>Tax</Text>
                            <Text style={styles.detailValue}>
                              {formatCurrency(sale.tax_amount)}
                            </Text>
                          </View>

                          <View style={styles.detailRow}>
                            <Text style={styles.detailLabel}>Total</Text>
                            <Text style={styles.detailValueStrong}>
                              {formatCurrency(sale.total_amount)}
                            </Text>
                          </View>

                          <View style={styles.detailDivider} />

                          <Text style={styles.detailsTitle}>
                            Payment history
                          </Text>

                          {payments.length === 0 ? (
                            <Text style={styles.noPayments}>
                              No payments recorded.
                            </Text>
                          ) : (
                            payments.map(payment => (
                              <View
                                key={payment.id}
                                style={styles.paymentHistoryRow}
                              >
                                <View style={styles.itemInformation}>
                                  <Text style={styles.paymentMethodLabel}>
                                    {payment.payment_method.toUpperCase()}
                                  </Text>
                                  <Text style={styles.itemMeta}>
                                    {formatDate(payment.created_at)}
                                  </Text>
                                  {payment.reference_number ? (
                                    <Text style={styles.itemMeta}>
                                      Ref: {payment.reference_number}
                                    </Text>
                                  ) : null}
                                </View>

                                <Text style={styles.paidAmount}>
                                  {formatCurrency(payment.amount)}
                                </Text>
                              </View>
                            ))
                          )}

                          {refunds.length > 0 && (
                            <>
                              <View style={styles.detailDivider} />
                              <Text style={styles.detailsTitle}>
                                Refund history
                              </Text>

                              {refunds.map(refund => (
                                <View
                                  key={refund.id}
                                  style={styles.paymentHistoryRow}
                                >
                                  <View style={styles.itemInformation}>
                                    <Text style={styles.refundMethodLabel}>
                                      {refund.payment_method.toUpperCase()} REFUND
                                    </Text>
                                    <Text style={styles.itemMeta}>
                                      {formatDate(refund.created_at)}
                                    </Text>
                                    <Text style={styles.itemMeta}>
                                      Stock restocked:{' '}
                                      {refund.stock_restocked ? 'Yes' : 'No'}
                                    </Text>
                                    {refund.reference_number ? (
                                      <Text style={styles.itemMeta}>
                                        Ref: {refund.reference_number}
                                      </Text>
                                    ) : null}
                                    {refund.notes ? (
                                      <Text style={styles.itemMeta}>
                                        {refund.notes}
                                      </Text>
                                    ) : null}
                                  </View>

                                  <Text style={styles.refundAmount}>
                                    -{formatCurrency(refund.amount)}
                                  </Text>
                                </View>
                              ))}
                            </>
                          )}

                          {sale.due_amount > 0 &&
                            sale.status === 'pending' && (
                              <>
                                <View style={styles.detailDivider} />

                                <Text style={styles.detailsTitle}>
                                  Receive payment
                                </Text>

                                <Text style={styles.remainingText}>
                                  Remaining balance:{' '}
                                  {formatCurrency(sale.due_amount)}
                                </Text>

                                <TextInput
                                  style={styles.paymentInput}
                                  value={paymentAmount}
                                  onChangeText={setPaymentAmount}
                                  placeholder="Payment amount"
                                  placeholderTextColor={
                                    theme.colors.textSecondary
                                  }
                                  keyboardType="decimal-pad"
                                />

                                <Text style={styles.inputLabel}>
                                  Payment method
                                </Text>

                                <View style={styles.paymentMethods}>
                                  {PAYMENT_METHODS.map(method => {
                                    const selected =
                                      paymentMethod === method.value;

                                    return (
                                      <TouchableOpacity
                                        key={method.value}
                                        style={[
                                          styles.paymentMethod,
                                          selected &&
                                            styles.paymentMethodSelected,
                                        ]}
                                        onPress={() =>
                                          setPaymentMethod(method.value)
                                        }
                                        activeOpacity={0.7}
                                      >
                                        <Text
                                          style={[
                                            styles.paymentMethodText,
                                            selected &&
                                              styles.paymentMethodTextSelected,
                                          ]}
                                        >
                                          {method.label}
                                        </Text>
                                      </TouchableOpacity>
                                    );
                                  })}
                                </View>

                                <TextInput
                                  style={styles.paymentInput}
                                  value={paymentReference}
                                  onChangeText={setPaymentReference}
                                  placeholder="Reference number (optional)"
                                  placeholderTextColor={
                                    theme.colors.textSecondary
                                  }
                                  autoCapitalize="none"
                                />

                                <TouchableOpacity
                                  style={[
                                    styles.receiveButton,
                                    savingPayment && styles.disabledButton,
                                  ]}
                                  disabled={savingPayment}
                                  onPress={() => handleCollectPayment(sale)}
                                  activeOpacity={0.8}
                                >
                                  {savingPayment ? (
                                    <ActivityIndicator
                                      color={theme.colors.white}
                                    />
                                  ) : (
                                    <Text style={styles.receiveButtonText}>
                                      Record payment
                                    </Text>
                                  )}
                                </TouchableOpacity>
                              </>
                            )}
                        </>
                      )}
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
    paddingHorizontal: theme.spacing.lg,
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
  headerText: {
    flex: 1,
    marginLeft: theme.spacing.md,
  },
  title: {
    fontSize: 21,
    fontWeight: '700',
    color: theme.colors.text,
  },
  subtitle: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  newSaleButton: {
    backgroundColor: theme.colors.primary,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: 11,
    borderRadius: 10,
  },
  newSaleButtonText: {
    color: theme.colors.white,
    fontSize: 13,
    fontWeight: '700',
  },
  overview: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
    marginBottom: theme.spacing.md,
  },
  overviewCard: {
    flex: 1,
    padding: theme.spacing.md,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 12,
  },
  overviewLabel: {
    color: theme.colors.textSecondary,
    fontSize: 11,
  },
  overviewValue: {
    color: theme.colors.text,
    fontSize: 15,
    fontWeight: '700',
    marginTop: 5,
  },
  outstandingValue: {
    color: theme.colors.danger,
  },
  searchInput: {
    height: 46,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
    borderRadius: 11,
    paddingHorizontal: theme.spacing.md,
    color: theme.colors.text,
    fontSize: 13,
    marginBottom: theme.spacing.md,
  },
  loader: {
    marginTop: theme.spacing.xxxl,
  },
  listContent: {
    paddingBottom: theme.spacing.xxxl,
  },
  messageBox: {
    padding: theme.spacing.lg,
    alignItems: 'center',
  },
  errorText: {
    color: theme.colors.danger,
    textAlign: 'center',
  },
  retryText: {
    color: theme.colors.primary,
    fontWeight: '700',
    marginTop: theme.spacing.sm,
  },
  emptyBox: {
    padding: theme.spacing.xxl,
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    borderRadius: 14,
  },
  emptyTitle: {
    color: theme.colors.text,
    fontSize: 15,
    fontWeight: '700',
  },
  emptyDescription: {
    color: theme.colors.textSecondary,
    fontSize: 12,
    marginTop: theme.spacing.sm,
  },
  saleCard: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 14,
    marginBottom: theme.spacing.md,
    overflow: 'hidden',
  },
  saleHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: theme.spacing.md,
  },
  saleMain: {
    flex: 1,
    paddingRight: theme.spacing.sm,
  },
  invoiceNumber: {
    color: theme.colors.text,
    fontSize: 14,
    fontWeight: '700',
  },
  saleDate: {
    color: theme.colors.textSecondary,
    fontSize: 11,
    marginTop: 5,
  },
  saleRight: {
    alignItems: 'flex-end',
  },
  saleTotal: {
    color: theme.colors.text,
    fontSize: 14,
    fontWeight: '700',
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    marginTop: 6,
  },
  completedBadge: {
    backgroundColor: '#DCFCE7',
  },
  pendingBadge: {
    backgroundColor: '#FEF3C7',
  },
  cancelledBadge: {
    backgroundColor: '#FEE2E2',
  },
  statusText: {
    fontSize: 9,
    fontWeight: '800',
  },
  completedText: {
    color: '#166534',
  },
  pendingText: {
    color: '#92400E',
  },
  cancelledText: {
    color: '#991B1B',
  },
  saleSummary: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  smallLabel: {
    color: theme.colors.textSecondary,
    fontSize: 10,
  },
  paidAmount: {
    color: theme.colors.success,
    fontSize: 12,
    fontWeight: '700',
    marginTop: 3,
  },
  dueContainer: {
    marginLeft: theme.spacing.xl,
  },
  dueAmount: {
    color: theme.colors.danger,
    fontSize: 12,
    fontWeight: '700',
    marginTop: 3,
  },
  noDueAmount: {
    color: theme.colors.success,
  },
  expandText: {
    color: theme.colors.primary,
    fontSize: 11,
    fontWeight: '700',
    marginLeft: 'auto',
  },
  details: {
    padding: theme.spacing.md,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    backgroundColor: theme.colors.background,
  },
  detailsLoader: {
    marginVertical: theme.spacing.lg,
  },
  detailsTitle: {
    color: theme.colors.text,
    fontSize: 13,
    fontWeight: '700',
    marginBottom: theme.spacing.sm,
  },
  printButton: {
    minHeight: 44,
    backgroundColor: theme.colors.primary,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: theme.spacing.sm,
  },
  printButtonText: {
    color: theme.colors.white,
    fontSize: 12,
    fontWeight: '700',
  },
  cancelButton: {
    minHeight: 44,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: theme.spacing.lg,
  },
  cancelButtonText: {
    color: theme.colors.danger,
    fontSize: 12,
    fontWeight: '700',
  },
  refundButton: {
    minHeight: 46,
    backgroundColor: theme.colors.danger,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: theme.spacing.sm,
    marginBottom: theme.spacing.lg,
  },
  refundButtonText: {
    color: theme.colors.white,
    fontSize: 13,
    fontWeight: '700',
  },
  refundAmount: {
    color: theme.colors.danger,
    fontSize: 12,
    fontWeight: '700',
  },
  refundMethodLabel: {
    color: theme.colors.danger,
    fontSize: 11,
    fontWeight: '700',
  },
  restockOption: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 10,
    padding: theme.spacing.md,
    marginTop: theme.spacing.xs,
  },
  checkbox: {
    width: 21,
    height: 21,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxSelected: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  checkboxTick: {
    color: theme.colors.white,
    fontSize: 14,
    fontWeight: '800',
  },
  restockTextContainer: {
    flex: 1,
    marginLeft: theme.spacing.sm,
  },
  restockTitle: {
    color: theme.colors.text,
    fontSize: 12,
    fontWeight: '700',
  },
  restockDescription: {
    color: theme.colors.textSecondary,
    fontSize: 10,
    marginTop: 3,
  },
  disabledButton: {
    opacity: 0.6,
  },
  itemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: theme.spacing.sm,
  },
  itemInformation: {
    flex: 1,
  },
  itemName: {
    color: theme.colors.text,
    fontSize: 12,
    fontWeight: '600',
  },
  itemMeta: {
    color: theme.colors.textSecondary,
    fontSize: 10,
    marginTop: 3,
  },
  itemTotal: {
    color: theme.colors.text,
    fontSize: 12,
    fontWeight: '600',
  },
  detailDivider: {
    height: 1,
    backgroundColor: theme.colors.border,
    marginVertical: theme.spacing.md,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginVertical: 5,
  },
  detailLabel: {
    color: theme.colors.textSecondary,
    fontSize: 11,
  },
  detailValue: {
    color: theme.colors.text,
    fontSize: 11,
  },
  detailValueStrong: {
    color: theme.colors.text,
    fontSize: 13,
    fontWeight: '700',
  },
  noPayments: {
    color: theme.colors.textSecondary,
    fontSize: 11,
    paddingVertical: theme.spacing.sm,
  },
  paymentHistoryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: theme.spacing.sm,
  },
  paymentMethodLabel: {
    color: theme.colors.text,
    fontSize: 11,
    fontWeight: '700',
  },
  remainingText: {
    color: theme.colors.danger,
    fontSize: 12,
    fontWeight: '600',
    marginBottom: theme.spacing.sm,
  },
  paymentInput: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
    borderRadius: 9,
    paddingHorizontal: theme.spacing.md,
    color: theme.colors.text,
    fontSize: 12,
    marginBottom: theme.spacing.sm,
  },
  notesInput: {
    minHeight: 70,
    textAlignVertical: 'top',
    paddingTop: theme.spacing.md,
  },
  inputLabel: {
    color: theme.colors.textSecondary,
    fontSize: 11,
    marginBottom: theme.spacing.sm,
  },
  paymentMethods: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing.xs,
    marginBottom: theme.spacing.sm,
  },
  paymentMethod: {
    flex: 1,
    minWidth: '22%',
    alignItems: 'center',
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 8,
    backgroundColor: theme.colors.surface,
  },
  paymentMethodSelected: {
    borderColor: theme.colors.primary,
    backgroundColor: '#EFF6FF',
  },
  paymentMethodText: {
    color: theme.colors.textSecondary,
    fontSize: 10,
    fontWeight: '600',
  },
  paymentMethodTextSelected: {
    color: theme.colors.primary,
  },
  receiveButton: {
    minHeight: 46,
    backgroundColor: theme.colors.primary,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: theme.spacing.xs,
  },
  receiveButtonText: {
    color: theme.colors.white,
    fontSize: 13,
    fontWeight: '700',
  },
});

export default SalesHistoryScreen;