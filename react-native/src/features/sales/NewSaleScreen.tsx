
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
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
  businessProfileRepository,
  productRepository,
  salesRepository,
} from '../../db/repositories';
import type { Product } from '../../types/product';
import type { PaymentMethod } from '../../types/sale';
import type { RootStackParamList } from '../../app/navigation/types';
import theme from '../../theme';

type Props = NativeStackScreenProps<RootStackParamList, 'NewSale'>;

interface CartItem {
  product: Product;
  quantity: number;
}

const PAYMENT_METHODS: { label: string; value: PaymentMethod }[] = [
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

const parseAmount = (value: string): number => {
  if (!value.trim()) {
    return 0;
  }

  const amount = Number(value);
  return Number.isFinite(amount) ? amount : 0;
};

const roundAmount = (amount: number): number =>
  Math.round((amount + Number.EPSILON) * 100) / 100;

const NewSaleScreen = ({ navigation }: Props) => {
  const [products, setProducts] = useState<Product[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [search, setSearch] = useState('');
  const [discountInput, setDiscountInput] = useState('');
  const [paidInput, setPaidInput] = useState('');
  const [paymentMethod, setPaymentMethod] =
    useState<PaymentMethod>('cash');

  const [taxEnabled, setTaxEnabled] = useState(false);
  const [taxRate, setTaxRate] = useState(0);
  const [profileLoading, setProfileLoading] = useState(true);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    loadInitialData();
  }, []);

  const loadInitialData = useCallback(async () => {
    await Promise.all([
      loadProducts(),
      loadTaxSettings(),
    ]);
  }, [loadProducts, loadTaxSettings]);

  useEffect(() => {
    void loadInitialData();
  }, [loadInitialData]);
  const loadProducts = useCallback(async () => {
      try {
        setLoading(true);
        setError('');

        const result = await productRepository.getAll();
        setProducts(result);
      } catch (loadError) {
        setError(
          loadError instanceof Error
            ? loadError.message
            : 'Unable to load products.',
        );
      } finally {
        setLoading(false);
      }
    }, []);

  const loadTaxSettings = useCallback(async () => {
      try {
        const profile = await businessProfileRepository.getProfile();

        if (profile) {
          const enabled = profile.tax_enabled === 1;
          const rate = Number(profile.tax_rate);

          setTaxEnabled(enabled);
          setTaxRate(
            enabled && Number.isFinite(rate) && rate >= 0
              ? Math.min(rate, 100)
              : 0,
          );
        }
      } catch {
        setTaxEnabled(false);
        setTaxRate(0);
        Alert.alert(
          'Tax settings unavailable',
          'Automatic tax has been disabled for this checkout. Check your business profile settings.',
        );
      } finally {
        setProfileLoading(false);
      }
    }, []);


  const filteredProducts = useMemo(() => {
    const keyword = search.trim().toLowerCase();

    if (!keyword) {
      return products;
    }

    return products.filter(product => {
      return (
        product.name.toLowerCase().includes(keyword) ||
        (product.sku ?? '').toLowerCase().includes(keyword) ||
        (product.barcode ?? '').toLowerCase().includes(keyword)
      );
    });
  }, [products, search]);

  const subtotal = useMemo(
    () =>
      roundAmount(
        cart.reduce(
          (total, item) =>
            total + item.product.selling_price * item.quantity,
          0,
        ),
      ),
    [cart],
  );

  const discount = roundAmount(parseAmount(discountInput));

  const taxableAmount = Math.max(0, subtotal - discount);

  const tax = taxEnabled
    ? roundAmount((taxableAmount * taxRate) / 100)
    : 0;

  const total = roundAmount(
    Math.max(0, subtotal - discount + tax),
  );

  const received = paidInput.trim()
    ? parseAmount(paidInput)
    : total;

  const due = roundAmount(Math.max(0, total - received));

  const itemCount = cart.reduce(
    (count, item) => count + item.quantity,
    0,
  );

  const addToCart = (product: Product) => {
    if (product.stock_quantity <= 0) {
      Alert.alert('Out of stock', `${product.name} is not available.`);
      return;
    }

    setCart(current => {
      const existing = current.find(
        item => item.product.id === product.id,
      );

      if (existing) {
        if (existing.quantity + 1 > product.stock_quantity) {
          Alert.alert(
            'Insufficient stock',
            `Only ${product.stock_quantity} ${product.unit} available.`,
          );
          return current;
        }

        return current.map(item =>
          item.product.id === product.id
            ? { ...item, quantity: item.quantity + 1 }
            : item,
        );
      }

      return [...current, { product, quantity: 1 }];
    });
  };

  const updateQuantity = (productId: number, quantity: number) => {
    if (!Number.isFinite(quantity) || quantity <= 0) {
      setCart(current =>
        current.filter(item => item.product.id !== productId),
      );
      return;
    }

    setCart(current =>
      current.map(item => {
        if (item.product.id !== productId) {
          return item;
        }

        if (quantity > item.product.stock_quantity) {
          Alert.alert(
            'Insufficient stock',
            `Only ${item.product.stock_quantity} ${item.product.unit} available.`,
          );
          return item;
        }

        return { ...item, quantity };
      }),
    );
  };

  const removeFromCart = (productId: number) => {
    setCart(current =>
      current.filter(item => item.product.id !== productId),
    );
  };

  const handleCheckout = async () => {
    if (saving) {
      return;
    }

    if (profileLoading) {
      Alert.alert(
        'Please wait',
        'Business tax settings are still loading.',
      );
      return;
    }

    if (cart.length === 0) {
      Alert.alert('Empty cart', 'Add products before completing the sale.');
      return;
    }

    if (
      !Number.isFinite(discount) ||
      discount < 0 ||
      discount > subtotal
    ) {
      Alert.alert(
        'Invalid discount',
        'Discount must be between zero and the subtotal.',
      );
      return;
    }

    if (
      !Number.isFinite(tax) ||
      tax < 0 ||
      (taxEnabled && (taxRate < 0 || taxRate > 100))
    ) {
      Alert.alert('Invalid tax', 'Check your business tax settings.');
      return;
    }

    if (
      !Number.isFinite(received) ||
      received < 0 ||
      received > total
    ) {
      Alert.alert(
        'Invalid payment',
        'Amount received cannot be negative or greater than the sale total.',
      );
      return;
    }

    try {
      setSaving(true);

      const invoiceNumber = `INV-${Date.now()}`;

      const result = await salesRepository.create({
        invoice_number: invoiceNumber,
        customer_id: null,
        items: cart.map(item => ({
          product_id: item.product.id,
          quantity: item.quantity,
        })),
        discount,
        tax_amount: tax,
        paid_amount: received,
        payment_method: paymentMethod,
      });

      Alert.alert(
        'Sale completed',
        `Invoice: ${result.invoiceNumber}\nSubtotal: ${formatCurrency(subtotal)}\nDiscount: ${formatCurrency(discount)}\nTax${taxEnabled ? ` (${taxRate}%)` : ''}: ${formatCurrency(tax)}\nTotal: ${formatCurrency(result.totalAmount)}\nPaid: ${formatCurrency(result.paidAmount)}\nDue: ${formatCurrency(result.dueAmount)}`,
        [
          {
            text: 'Done',
            onPress: () => {
              setCart([]);
              setSearch('');
              setDiscountInput('');
              setPaidInput('');
              setPaymentMethod('cash');
              loadProducts();
            },
          },
        ],
      );
    } catch (checkoutError) {
      Alert.alert(
        'Sale failed',
        checkoutError instanceof Error
          ? checkoutError.message
          : 'Unable to complete this sale.',
      );
      await loadProducts();
    } finally {
      setSaving(false);
    }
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
          <Text style={styles.title}>New Sale</Text>
          <Text style={styles.subtitle}>Create a quick checkout</Text>
        </View>

        <View style={styles.cartBadge}>
          <Text style={styles.cartBadgeText}>{itemCount}</Text>
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.scrollContent}
      >
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Products</Text>
          <Text style={styles.mutedText}>
            {products.length} available
          </Text>
        </View>

        <TextInput
          style={styles.searchInput}
          placeholder="Search name, SKU or barcode"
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
            <TouchableOpacity onPress={loadProducts}>
              <Text style={styles.retryText}>Try again</Text>
            </TouchableOpacity>
          </View>
        ) : filteredProducts.length === 0 ? (
          <View style={styles.messageBox}>
            <Text style={styles.emptyText}>
              {search
                ? 'No matching products found.'
                : 'No products available. Add products to start selling.'}
            </Text>
          </View>
        ) : (
          <View style={styles.productList}>
            {filteredProducts.map(product => {
              const inCart = cart.find(
                item => item.product.id === product.id,
              );

              return (
                <TouchableOpacity
                  key={product.id}
                  style={styles.productRow}
                  activeOpacity={0.7}
                  onPress={() => addToCart(product)}
                  disabled={product.stock_quantity <= 0}
                >
                  <View style={styles.productInformation}>
                    <Text style={styles.productName}>
                      {product.name}
                    </Text>
                    <Text style={styles.productMeta}>
                      {product.sku ? `${product.sku}  ·  ` : ''}
                      Stock: {product.stock_quantity} {product.unit}
                    </Text>
                    <Text style={styles.productPrice}>
                      {formatCurrency(product.selling_price)}
                    </Text>
                  </View>

                  <View style={styles.addButton}>
                    <Text style={styles.addButtonText}>
                      {product.stock_quantity <= 0
                        ? 'Out'
                        : inCart
                          ? `+  ${inCart.quantity}`
                          : '+ Add'}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        <View style={styles.divider} />

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Cart</Text>
          <Text style={styles.mutedText}>
            {cart.length} {cart.length === 1 ? 'item' : 'items'}
          </Text>
        </View>

        {cart.length === 0 ? (
          <View style={styles.emptyCart}>
            <Text style={styles.emptyCartTitle}>Your cart is empty</Text>
            <Text style={styles.emptyText}>
              Select products above to add them to this sale.
            </Text>
          </View>
        ) : (
          <View style={styles.cartContainer}>
            {cart.map(item => (
              <View key={item.product.id} style={styles.cartItem}>
                <View style={styles.cartItemTop}>
                  <View style={styles.cartProductInformation}>
                    <Text style={styles.productName}>
                      {item.product.name}
                    </Text>
                    <Text style={styles.productMeta}>
                      {formatCurrency(item.product.selling_price)} /{' '}
                      {item.product.unit}
                    </Text>
                  </View>

                  <TouchableOpacity
                    onPress={() => removeFromCart(item.product.id)}
                    style={styles.removeButton}
                  >
                    <Text style={styles.removeButtonText}>Remove</Text>
                  </TouchableOpacity>
                </View>

                <View style={styles.cartItemBottom}>
                  <View style={styles.quantityControl}>
                    <TouchableOpacity
                      style={styles.quantityButton}
                      onPress={() =>
                        updateQuantity(
                          item.product.id,
                          item.quantity - 1,
                        )
                      }
                    >
                      <Text style={styles.quantityButtonText}>−</Text>
                    </TouchableOpacity>

                    <TextInput
                      style={styles.quantityInput}
                      value={String(item.quantity)}
                      keyboardType="decimal-pad"
                      selectTextOnFocus
                      onChangeText={value => {
                        if (value === '') {
                          updateQuantity(item.product.id, 0);
                          return;
                        }

                        const quantity = Number(value);

                        if (Number.isFinite(quantity)) {
                          updateQuantity(item.product.id, quantity);
                        }
                      }}
                    />

                    <TouchableOpacity
                      style={styles.quantityButton}
                      onPress={() =>
                        updateQuantity(
                          item.product.id,
                          item.quantity + 1,
                        )
                      }
                    >
                      <Text style={styles.quantityButtonText}>+</Text>
                    </TouchableOpacity>
                  </View>

                  <Text style={styles.lineTotal}>
                    {formatCurrency(
                      item.product.selling_price * item.quantity,
                    )}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        )}

        <View style={styles.divider} />

        <Text style={styles.sectionTitle}>Payment summary</Text>

        <View style={styles.summaryCard}>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Subtotal</Text>
            <Text style={styles.summaryValue}>
              {formatCurrency(subtotal)}
            </Text>
          </View>

          <View style={styles.amountInputRow}>
            <Text style={styles.summaryLabel}>Discount (Rs.)</Text>
            <TextInput
              style={styles.amountInput}
              value={discountInput}
              onChangeText={setDiscountInput}
              keyboardType="decimal-pad"
              placeholder="0"
              placeholderTextColor={theme.colors.textSecondary}
            />
          </View>

          <View style={styles.summaryRow}>
            <View style={styles.taxLabelContainer}>
              <Text style={styles.summaryLabel}>Tax</Text>
              <Text style={styles.inputHint}>
                {taxEnabled
                  ? `Automatic · ${taxRate}%`
                  : 'Disabled in business settings'}
              </Text>
            </View>

            <Text style={styles.summaryValue}>
              {formatCurrency(tax)}
            </Text>
          </View>

          {taxEnabled && (
            <View style={styles.taxCalculation}>
              <Text style={styles.inputHint}>
                Taxable amount: {formatCurrency(taxableAmount)}
              </Text>
            </View>
          )}

          <View style={styles.summaryDivider} />

          <View style={styles.summaryRow}>
            <Text style={styles.totalLabel}>Total</Text>
            <Text style={styles.totalValue}>
              {formatCurrency(total)}
            </Text>
          </View>

          <View style={styles.amountInputRow}>
            <View style={styles.paidLabelContainer}>
              <Text style={styles.summaryLabel}>Amount received</Text>
              <Text style={styles.inputHint}>
                Leave blank for full payment
              </Text>
            </View>
            <TextInput
              style={styles.amountInput}
              value={paidInput}
              onChangeText={setPaidInput}
              keyboardType="decimal-pad"
              placeholder={formatCurrency(total)}
              placeholderTextColor={theme.colors.textSecondary}
            />
          </View>

          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Remaining due</Text>
            <Text
              style={[
                styles.summaryValue,
                due > 0 && styles.dueValue,
              ]}
            >
              {formatCurrency(due)}
            </Text>
          </View>
        </View>

        <Text style={styles.sectionTitle}>Payment method</Text>

        <View style={styles.paymentMethods}>
          {PAYMENT_METHODS.map(method => {
            const selected = paymentMethod === method.value;

            return (
              <TouchableOpacity
                key={method.value}
                style={[
                  styles.paymentMethod,
                  selected && styles.paymentMethodSelected,
                ]}
                onPress={() => setPaymentMethod(method.value)}
                activeOpacity={0.75}
              >
                <Text
                  style={[
                    styles.paymentMethodText,
                    selected && styles.paymentMethodTextSelected,
                  ]}
                >
                  {method.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <TouchableOpacity
          style={[
            styles.checkoutButton,
            (saving || cart.length === 0 || profileLoading) &&
              styles.disabledButton,
          ]}
          onPress={handleCheckout}
          disabled={saving || cart.length === 0 || profileLoading}
          activeOpacity={0.8}
        >
          {saving || profileLoading ? (
            <ActivityIndicator color={theme.colors.white} />
          ) : (
            <Text style={styles.checkoutButtonText}>
              Complete Sale  ·  {formatCurrency(total)}
            </Text>
          )}
        </TouchableOpacity>

        <Text style={styles.footerNote}>
          Stock will be updated automatically after the sale is saved.
        </Text>
      </ScrollView>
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
    fontSize: 23,
    fontWeight: '700',
    color: theme.colors.text,
  },
  subtitle: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  cartBadge: {
    minWidth: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  cartBadgeText: {
    color: theme.colors.white,
    fontWeight: '700',
  },
  scrollContent: {
    paddingBottom: theme.spacing.xxxl,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: theme.spacing.md,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: theme.colors.text,
    marginBottom: theme.spacing.md,
  },
  mutedText: {
    fontSize: 12,
    color: theme.colors.textSecondary,
  },
  searchInput: {
    height: 48,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 12,
    paddingHorizontal: theme.spacing.md,
    color: theme.colors.text,
    fontSize: 14,
    marginBottom: theme.spacing.sm,
  },
  loader: {
    marginVertical: theme.spacing.xxl,
  },
  messageBox: {
    padding: theme.spacing.lg,
    backgroundColor: theme.colors.surface,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: theme.spacing.sm,
  },
  errorText: {
    color: theme.colors.danger,
    fontSize: 13,
    textAlign: 'center',
  },
  retryText: {
    color: theme.colors.primary,
    fontWeight: '700',
    marginTop: theme.spacing.sm,
  },
  emptyText: {
    color: theme.colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  productList: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 14,
    overflow: 'hidden',
  },
  productRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: theme.spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  productInformation: {
    flex: 1,
    paddingRight: theme.spacing.sm,
  },
  productName: {
    color: theme.colors.text,
    fontSize: 14,
    fontWeight: '600',
  },
  productMeta: {
    color: theme.colors.textSecondary,
    fontSize: 11,
    marginTop: 4,
  },
  productPrice: {
    color: theme.colors.primary,
    fontSize: 13,
    fontWeight: '700',
    marginTop: 5,
  },
  addButton: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: theme.spacing.md,
    paddingVertical: 9,
    borderRadius: 9,
  },
  addButtonText: {
    color: theme.colors.primary,
    fontSize: 12,
    fontWeight: '700',
  },
  divider: {
    height: 1,
    backgroundColor: theme.colors.border,
    marginVertical: theme.spacing.xl,
  },
  emptyCart: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 14,
    padding: theme.spacing.xl,
    alignItems: 'center',
  },
  emptyCartTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.text,
    marginBottom: theme.spacing.xs,
  },
  cartContainer: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 14,
    paddingHorizontal: theme.spacing.md,
  },
  cartItem: {
    paddingVertical: theme.spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  cartItemTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  cartProductInformation: {
    flex: 1,
  },
  removeButton: {
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  removeButtonText: {
    color: theme.colors.danger,
    fontSize: 11,
    fontWeight: '600',
  },
  cartItemBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: theme.spacing.md,
  },
  quantityControl: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 9,
    overflow: 'hidden',
  },
  quantityButton: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.background,
  },
  quantityButtonText: {
    color: theme.colors.text,
    fontSize: 19,
    fontWeight: '600',
  },
  quantityInput: {
    width: 48,
    height: 34,
    padding: 0,
    textAlign: 'center',
    color: theme.colors.text,
    fontSize: 13,
    fontWeight: '600',
  },
  lineTotal: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.colors.text,
  },
  summaryCard: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 14,
    padding: theme.spacing.lg,
    marginBottom: theme.spacing.xl,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginVertical: 7,
  },
  summaryLabel: {
    fontSize: 13,
    color: theme.colors.textSecondary,
  },
  summaryValue: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.colors.text,
  },
  amountInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginVertical: 7,
  },
  amountInput: {
    width: 125,
    height: 38,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 9,
    paddingHorizontal: theme.spacing.sm,
    textAlign: 'right',
    color: theme.colors.text,
    fontSize: 13,
  },
  summaryDivider: {
    height: 1,
    backgroundColor: theme.colors.border,
    marginVertical: theme.spacing.sm,
  },
  totalLabel: {
    fontSize: 15,
    fontWeight: '700',
    color: theme.colors.text,
  },
  totalValue: {
    fontSize: 18,
    fontWeight: '800',
    color: theme.colors.primary,
  },
  paidLabelContainer: {
    flex: 1,
  },
  taxLabelContainer: {
    flex: 1,
  },
  taxCalculation: {
    marginTop: -2,
    marginBottom: theme.spacing.sm,
  },
  inputHint: {
    fontSize: 10,
    color: theme.colors.textSecondary,
    marginTop: 3,
  },
  dueValue: {
    color: theme.colors.danger,
  },
  paymentMethods: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing.sm,
    marginBottom: theme.spacing.xl,
  },
  paymentMethod: {
    flex: 1,
    minWidth: '21%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 6,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 10,
  },
  paymentMethodSelected: {
    backgroundColor: '#EFF6FF',
    borderColor: theme.colors.primary,
  },
  paymentMethodText: {
    color: theme.colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  paymentMethodTextSelected: {
    color: theme.colors.primary,
  },
  checkoutButton: {
    minHeight: 52,
    borderRadius: 12,
    backgroundColor: theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: theme.spacing.md,
  },
  disabledButton: {
    opacity: 0.5,
  },
  checkoutButtonText: {
    color: theme.colors.white,
    fontSize: 14,
    fontWeight: '700',
  },
  footerNote: {
    color: theme.colors.textSecondary,
    fontSize: 11,
    textAlign: 'center',
    marginTop: theme.spacing.md,
  },
});

export default NewSaleScreen;
