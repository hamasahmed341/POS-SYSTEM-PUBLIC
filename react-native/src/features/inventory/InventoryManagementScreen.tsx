import React, { useCallback, useEffect, useState } from 'react';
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
  inventoryRepository,
  productRepository,
} from '../../db/repositories';
import type { Product } from '../../types/product';
import type {
  AdjustStockInput,
  InventoryMovement,
  InventoryMovementType,
} from '../../types/inventory';
import type { RootStackParamList } from '../../app/navigation/types';
import theme from '../../theme';

type Props = NativeStackScreenProps<
  RootStackParamList,
  'Inventory'
>;

type StockOperation = 'purchase' | 'return' | 'adjustment';
type AdjustmentDirection = 'add' | 'remove';

const OPERATIONS: {
  label: string;
  value: StockOperation;
  description: string;
}[] = [
  {
    label: 'Purchase',
    value: 'purchase',
    description: 'Add newly purchased stock.',
  },
  {
    label: 'Return',
    value: 'return',
    description: 'Add returned stock back to inventory.',
  },
  {
    label: 'Adjustment',
    value: 'adjustment',
    description: 'Manually increase or decrease stock.',
  },
];

const formatDate = (value: string): string => {
  const date = new Date(`${value.replace(' ', 'T')}Z`);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleString('en-PK', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
};

const InventoryManagementScreen = ({ navigation }: Props) => {
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedProductId, setSelectedProductId] =
    useState<number | null>(null);
  const [movements, setMovements] = useState<InventoryMovement[]>([]);

  const [operation, setOperation] =
    useState<StockOperation>('purchase');
  const [direction, setDirection] =
    useState<AdjustmentDirection>('add');
  const [quantity, setQuantity] = useState('');
  const [notes, setNotes] = useState('');

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const selectedProduct =
    products.find(product => product.id === selectedProductId) ?? null;

  const loadProducts = useCallback(async (refresh = false) => {
    try {
      if (refresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      setError('');

      const result = await productRepository.getAll();
      setProducts(result);

      setSelectedProductId(currentId => {
        if (currentId && result.some(item => item.id === currentId)) {
          return currentId;
        }

        return result[0]?.id ?? null;
      });
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : 'Unable to load products.',
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const loadMovements = useCallback(async () => {
    if (!selectedProductId) {
      setMovements([]);
      return;
    }

    try {
      const result =
        await inventoryRepository.getMovements(selectedProductId);

      setMovements(result);
    } catch (movementError) {
      Alert.alert(
        'Unable to load history',
        movementError instanceof Error
          ? movementError.message
          : 'Please try again.',
      );
    }
  }, [selectedProductId]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  useEffect(() => {
    loadMovements();
  }, [loadMovements]);

  const handleSave = async () => {
    if (saving) {
      return;
    }

    if (!selectedProduct) {
      Alert.alert('Select a product', 'Choose a product first.');
      return;
    }

    const parsedQuantity = Number(quantity);

    if (
      !quantity.trim() ||
      !Number.isFinite(parsedQuantity) ||
      parsedQuantity <= 0
    ) {
      Alert.alert(
        'Invalid quantity',
        'Enter a quantity greater than zero.',
      );
      return;
    }

    if (
      operation === 'adjustment' &&
      direction === 'remove' &&
      parsedQuantity > selectedProduct.stock_quantity
    ) {
      Alert.alert(
        'Insufficient stock',
        `Only ${selectedProduct.stock_quantity} ${selectedProduct.unit} available.`,
      );
      return;
    }

    const adjustedQuantity =
      operation === 'adjustment' && direction === 'remove'
        ? -parsedQuantity
        : parsedQuantity;

    const input: AdjustStockInput = {
      product_id: selectedProduct.id,
      quantity: adjustedQuantity,
      movement_type: operation as InventoryMovementType & (
        'purchase' | 'return' | 'adjustment'
      ),
      notes: notes.trim() || null,
    };

    try {
      setSaving(true);

      await inventoryRepository.adjustStock(input);

      setQuantity('');
      setNotes('');

      await Promise.all([
        loadProducts(true),
        loadMovements(),
      ]);

      Alert.alert(
        'Stock updated',
        `${selectedProduct.name} stock has been updated successfully.`,
      );
    } catch (saveError) {
      Alert.alert(
        'Unable to update stock',
        saveError instanceof Error
          ? saveError.message
          : 'Please try again.',
      );
    } finally {
      setSaving(false);
    }
  };

  const getMovementLabel = (type: InventoryMovementType): string => {
    switch (type) {
      case 'opening':
        return 'Opening stock';
      case 'purchase':
        return 'Purchase';
      case 'return':
        return 'Return';
      case 'sale':
        return 'Sale';
      case 'adjustment':
        return 'Adjustment';
      default:
        return type;
    }
  };

  const getMovementColor = (movement: InventoryMovement) => {
    if (movement.quantity > 0) {
      return theme.colors.success;
    }

    return theme.colors.danger;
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

        <View style={styles.headerInformation}>
          <Text style={styles.title}>Inventory</Text>
          <Text style={styles.subtitle}>
            Manage stock and movement history
          </Text>
        </View>
      </View>

      {loading ? (
        <ActivityIndicator
          size="large"
          color={theme.colors.primary}
          style={styles.loader}
        />
      ) : error ? (
        <View style={styles.messageBox}>
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity onPress={() => loadProducts()}>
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
              onRefresh={() => loadProducts(true)}
              colors={[theme.colors.primary]}
            />
          }
          contentContainerStyle={styles.scrollContent}
        >
          <Text style={styles.sectionTitle}>Select product</Text>

          {products.length === 0 ? (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyTitle}>No products available</Text>
              <Text style={styles.emptyDescription}>
                Add products before managing inventory.
              </Text>

              <TouchableOpacity
                style={styles.primaryButton}
                onPress={() => navigation.navigate('ProductForm')}
              >
                <Text style={styles.primaryButtonText}>
                  Add product
                </Text>
              </TouchableOpacity>
            </View>
          ) : (
            <>
              <View style={styles.productSelector}>
                {products.map(product => {
                  const selected = product.id === selectedProductId;

                  return (
                    <TouchableOpacity
                      key={product.id}
                      style={[
                        styles.productOption,
                        selected && styles.productOptionSelected,
                      ]}
                      onPress={() => setSelectedProductId(product.id)}
                      activeOpacity={0.75}
                    >
                      <View style={styles.productOptionInformation}>
                        <Text
                          style={[
                            styles.productOptionName,
                            selected && styles.selectedProductText,
                          ]}
                        >
                          {product.name}
                        </Text>
                        <Text
                          style={[
                            styles.productOptionStock,
                            selected && styles.selectedProductMeta,
                          ]}
                        >
                          Stock: {product.stock_quantity} {product.unit}
                        </Text>
                      </View>

                      {selected && (
                        <Text style={styles.selectedIndicator}>✓</Text>
                      )}
                    </TouchableOpacity>
                  );
                })}
              </View>

              {selectedProduct && (
                <>
                  <View style={styles.currentStockCard}>
                    <Text style={styles.currentStockLabel}>
                      Current stock
                    </Text>
                    <Text style={styles.currentStockValue}>
                      {selectedProduct.stock_quantity}{' '}
                      <Text style={styles.currentStockUnit}>
                        {selectedProduct.unit}
                      </Text>
                    </Text>
                    <Text style={styles.currentStockProduct}>
                      {selectedProduct.name}
                    </Text>
                  </View>

                  <View style={styles.formCard}>
                    <Text style={styles.sectionTitle}>
                      Update stock
                    </Text>

                    <Text style={styles.inputLabel}>
                      Operation
                    </Text>

                    <View style={styles.operationList}>
                      {OPERATIONS.map(item => {
                        const selected = operation === item.value;

                        return (
                          <TouchableOpacity
                            key={item.value}
                            style={[
                              styles.operationOption,
                              selected && styles.operationOptionSelected,
                            ]}
                            onPress={() => setOperation(item.value)}
                          >
                            <Text
                              style={[
                                styles.operationLabel,
                                selected && styles.selectedOperationText,
                              ]}
                            >
                              {item.label}
                            </Text>
                            <Text style={styles.operationDescription}>
                              {item.description}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>

                    {operation === 'adjustment' && (
                      <>
                        <Text style={styles.inputLabel}>
                          Adjustment direction
                        </Text>

                        <View style={styles.directionRow}>
                          <TouchableOpacity
                            style={[
                              styles.directionButton,
                              direction === 'add' &&
                                styles.addDirectionSelected,
                            ]}
                            onPress={() => setDirection('add')}
                          >
                            <Text
                              style={[
                                styles.directionText,
                                direction === 'add' &&
                                  styles.selectedDirectionText,
                              ]}
                            >
                              + Add stock
                            </Text>
                          </TouchableOpacity>

                          <TouchableOpacity
                            style={[
                              styles.directionButton,
                              direction === 'remove' &&
                                styles.removeDirectionSelected,
                            ]}
                            onPress={() => setDirection('remove')}
                          >
                            <Text
                              style={[
                                styles.directionText,
                                direction === 'remove' &&
                                  styles.selectedDirectionText,
                              ]}
                            >
                              − Remove stock
                            </Text>
                          </TouchableOpacity>
                        </View>
                      </>
                    )}

                    <Text style={styles.inputLabel}>
                      Quantity ({selectedProduct.unit})
                    </Text>

                    <TextInput
                      style={styles.input}
                      value={quantity}
                      onChangeText={value => {
                        if (/^\d*\.?\d*$/.test(value)) {
                          setQuantity(value);
                        }
                      }}
                      keyboardType="decimal-pad"
                      placeholder="Enter quantity"
                      placeholderTextColor={theme.colors.textSecondary}
                    />

                    <Text style={styles.inputLabel}>
                      Notes (optional)
                    </Text>

                    <TextInput
                      style={[styles.input, styles.notesInput]}
                      value={notes}
                      onChangeText={setNotes}
                      placeholder="Add a reason or reference"
                      placeholderTextColor={theme.colors.textSecondary}
                      multiline
                      textAlignVertical="top"
                    />

                    <TouchableOpacity
                      style={[
                        styles.primaryButton,
                        saving && styles.disabledButton,
                      ]}
                      onPress={handleSave}
                      disabled={saving}
                      activeOpacity={0.8}
                    >
                      {saving ? (
                        <ActivityIndicator color={theme.colors.white} />
                      ) : (
                        <Text style={styles.primaryButtonText}>
                          Save stock update
                        </Text>
                      )}
                    </TouchableOpacity>
                  </View>

                  <View style={styles.historyHeader}>
                    <Text style={styles.sectionTitle}>
                      Movement history
                    </Text>
                    <Text style={styles.historyCount}>
                      {movements.length} records
                    </Text>
                  </View>

                  {movements.length === 0 ? (
                    <View style={styles.emptyHistory}>
                      <Text style={styles.emptyDescription}>
                        No stock movements recorded for this product.
                      </Text>
                    </View>
                  ) : (
                    <View style={styles.historyCard}>
                      {movements.map((movement, index) => (
                        <View
                          key={movement.id}
                          style={[
                            styles.movementRow,
                            index === movements.length - 1 &&
                              styles.lastMovementRow,
                          ]}
                        >
                          <View style={styles.movementInformation}>
                            <Text style={styles.movementTitle}>
                              {getMovementLabel(movement.movement_type)}
                            </Text>
                            <Text style={styles.movementDate}>
                              {formatDate(movement.created_at)}
                            </Text>
                            {movement.notes ? (
                              <Text style={styles.movementNotes}>
                                {movement.notes}
                              </Text>
                            ) : null}
                          </View>

                          <Text
                            style={[
                              styles.movementQuantity,
                              { color: getMovementColor(movement) },
                            ]}
                          >
                            {movement.quantity > 0 ? '+' : ''}
                            {movement.quantity} {selectedProduct.unit}
                          </Text>
                        </View>
                      ))}
                    </View>
                  )}
                </>
              )}
            </>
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
  headerInformation: {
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
  loader: {
    marginTop: theme.spacing.xxxl,
  },
  scrollContent: {
    paddingBottom: theme.spacing.xxxl,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: theme.colors.text,
    marginBottom: theme.spacing.md,
  },
  productSelector: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 13,
    overflow: 'hidden',
  },
  productOption: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: theme.spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  productOptionSelected: {
    backgroundColor: '#EFF6FF',
  },
  productOptionInformation: {
    flex: 1,
  },
  productOptionName: {
    color: theme.colors.text,
    fontSize: 13,
    fontWeight: '600',
  },
  productOptionStock: {
    color: theme.colors.textSecondary,
    fontSize: 11,
    marginTop: 4,
  },
  selectedProductText: {
    color: theme.colors.primary,
  },
  selectedProductMeta: {
    color: theme.colors.primaryDark,
  },
  selectedIndicator: {
    color: theme.colors.primary,
    fontSize: 18,
    fontWeight: '700',
    marginLeft: theme.spacing.sm,
  },
  currentStockCard: {
    backgroundColor: theme.colors.secondary,
    borderRadius: 14,
    padding: theme.spacing.lg,
    marginTop: theme.spacing.lg,
  },
  currentStockLabel: {
    color: '#CBD5E1',
    fontSize: 12,
  },
  currentStockValue: {
    color: theme.colors.white,
    fontSize: 29,
    fontWeight: '800',
    marginTop: 5,
  },
  currentStockUnit: {
    fontSize: 14,
    fontWeight: '500',
  },
  currentStockProduct: {
    color: '#CBD5E1',
    fontSize: 12,
    marginTop: 3,
  },
  formCard: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 14,
    padding: theme.spacing.lg,
    marginTop: theme.spacing.lg,
  },
  inputLabel: {
    color: theme.colors.text,
    fontSize: 12,
    fontWeight: '600',
    marginBottom: theme.spacing.sm,
    marginTop: theme.spacing.md,
  },
  operationList: {
    gap: theme.spacing.sm,
  },
  operationOption: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 10,
    padding: theme.spacing.md,
  },
  operationOptionSelected: {
    borderColor: theme.colors.primary,
    backgroundColor: '#EFF6FF',
  },
  operationLabel: {
    color: theme.colors.text,
    fontSize: 13,
    fontWeight: '700',
  },
  selectedOperationText: {
    color: theme.colors.primary,
  },
  operationDescription: {
    color: theme.colors.textSecondary,
    fontSize: 11,
    marginTop: 4,
  },
  directionRow: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
  },
  directionButton: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: theme.spacing.md,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  addDirectionSelected: {
    backgroundColor: '#F0FDF4',
    borderColor: theme.colors.success,
  },
  removeDirectionSelected: {
    backgroundColor: '#FEF2F2',
    borderColor: theme.colors.danger,
  },
  directionText: {
    color: theme.colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  selectedDirectionText: {
    color: theme.colors.text,
  },
  input: {
    height: 46,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 10,
    paddingHorizontal: theme.spacing.md,
    backgroundColor: theme.colors.background,
    color: theme.colors.text,
    fontSize: 13,
  },
  notesInput: {
    height: 78,
    paddingTop: theme.spacing.md,
  },
  primaryButton: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.primary,
    borderRadius: 11,
    paddingHorizontal: theme.spacing.lg,
    marginTop: theme.spacing.lg,
  },
  primaryButtonText: {
    color: theme.colors.white,
    fontSize: 13,
    fontWeight: '700',
  },
  disabledButton: {
    opacity: 0.6,
  },
  historyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: theme.spacing.xxl,
  },
  historyCount: {
    color: theme.colors.textSecondary,
    fontSize: 11,
  },
  historyCard: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 13,
    paddingHorizontal: theme.spacing.md,
  },
  movementRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: theme.spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  lastMovementRow: {
    borderBottomWidth: 0,
  },
  movementInformation: {
    flex: 1,
    paddingRight: theme.spacing.sm,
  },
  movementTitle: {
    color: theme.colors.text,
    fontSize: 12,
    fontWeight: '700',
  },
  movementDate: {
    color: theme.colors.textSecondary,
    fontSize: 10,
    marginTop: 4,
  },
  movementNotes: {
    color: theme.colors.textSecondary,
    fontSize: 11,
    marginTop: 4,
  },
  movementQuantity: {
    fontSize: 13,
    fontWeight: '700',
  },
  emptyBox: {
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    borderRadius: 13,
    padding: theme.spacing.xl,
  },
  emptyTitle: {
    color: theme.colors.text,
    fontSize: 15,
    fontWeight: '700',
  },
  emptyDescription: {
    color: theme.colors.textSecondary,
    fontSize: 12,
    textAlign: 'center',
    marginTop: theme.spacing.sm,
  },
  emptyHistory: {
    backgroundColor: theme.colors.surface,
    borderRadius: 12,
    padding: theme.spacing.lg,
  },
  messageBox: {
    alignItems: 'center',
    padding: theme.spacing.lg,
  },
  errorText: {
    color: theme.colors.danger,
    fontSize: 13,
    textAlign: 'center',
  },
  retryText: {
    color: theme.colors.primary,
    fontSize: 13,
    fontWeight: '700',
    marginTop: theme.spacing.sm,
  },
});

export default InventoryManagementScreen;