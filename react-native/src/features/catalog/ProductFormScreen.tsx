
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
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
  categoryRepository,
  productRepository,
} from '../../db/repositories';
import type { Category } from '../../types/category';
import type { ProductUnit } from '../../types/product';
import type { RootStackParamList } from '../../app/navigation/types';
import theme from '../../theme';

type Props = NativeStackScreenProps<RootStackParamList, 'ProductForm'>;

type FormState = {
  name: string;
  sku: string;
  barcode: string;
  description: string;
  purchasePrice: string;
  sellingPrice: string;
  stockQuantity: string;
  lowStockThreshold: string;
  categoryId: number | null;
  unit: ProductUnit;
};

const UNITS: ProductUnit[] = [
  'piece',
  'kg',
  'gram',
  'liter',
  'ml',
  'pack',
  'box',
];

const INITIAL_FORM: FormState = {
  name: '',
  sku: '',
  barcode: '',
  description: '',
  purchasePrice: '',
  sellingPrice: '',
  stockQuantity: '0',
  lowStockThreshold: '0',
  categoryId: null,
  unit: 'piece',
};

const ProductFormScreen = ({ navigation, route }: Props) => {
  const productId = route.params?.productId;
  const isEditing = productId !== undefined;

  const [form, setForm] = useState<FormState>(INITIAL_FORM);
  const [categories, setCategories] = useState<Category[]>([]);
  const [isLoading, setIsLoading] = useState(isEditing);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const updateField = <K extends keyof FormState>(
    key: K,
    value: FormState[K],
  ) => {
    setForm(current => ({ ...current, [key]: value }));
  };

  const loadFormData = useCallback(async () => {
    try {
      setError(null);

      const categoryData = await categoryRepository.getAll();
      setCategories(categoryData);

      if (productId === undefined) {
        return;
      }

      const product = await productRepository.getById(productId);

      if (!product) {
        throw new Error('Product not found.');
      }

      setForm({
        name: product.name,
        sku: product.sku ?? '',
        barcode: product.barcode ?? '',
        description: product.description ?? '',
        purchasePrice: String(product.purchase_price),
        sellingPrice: String(product.selling_price),
        stockQuantity: String(product.stock_quantity),
        lowStockThreshold: String(product.low_stock_threshold),
        categoryId: product.category_id,
        unit: product.unit as ProductUnit,
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load product.',
      );
    } finally {
      setIsLoading(false);
    }
  }, [productId]);

  useEffect(() => {
    loadFormData();
  }, [loadFormData]);

  const parseAmount = (value: string, label: string): number => {
    const parsed = Number(value);

    if (value.trim() === '' || !Number.isFinite(parsed) || parsed < 0) {
      throw new Error(`${label} must be a valid non-negative number.`);
    }

    return parsed;
  };

  const handleSave = async () => {
    try {
      setError(null);

      const name = form.name.trim();

      if (!name) {
        throw new Error('Product name is required.');
      }

      const purchasePrice = parseAmount(
        form.purchasePrice,
        'Purchase price',
      );
      const sellingPrice = parseAmount(
        form.sellingPrice,
        'Selling price',
      );
      const lowStockThreshold = parseAmount(
        form.lowStockThreshold,
        'Low stock threshold',
      );

      if (!isEditing) {
        const stockQuantity = parseAmount(
          form.stockQuantity,
          'Opening stock',
        );

        setIsSaving(true);

        await productRepository.create({
          name,
          category_id: form.categoryId,
          sku: form.sku.trim() || null,
          barcode: form.barcode.trim() || null,
          description: form.description.trim() || null,
          purchase_price: purchasePrice,
          selling_price: sellingPrice,
          stock_quantity: stockQuantity,
          low_stock_threshold: lowStockThreshold,
          unit: form.unit,
        });
      } else {
        setIsSaving(true);

        await productRepository.update(productId, {
          name,
          category_id: form.categoryId,
          sku: form.sku.trim() || null,
          barcode: form.barcode.trim() || null,
          description: form.description.trim() || null,
          purchase_price: purchasePrice,
          selling_price: sellingPrice,
          low_stock_threshold: lowStockThreshold,
          unit: form.unit,
        });
      }

      navigation.goBack();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to save product.';

      setError(message);
      Alert.alert('Product not saved', message);
    } finally {
      setIsSaving(false);
    }
  };

  const renderInput = (
    label: string,
    value: string,
    onChangeText: (value: string) => void,
    options?: {
      placeholder?: string;
      numeric?: boolean;
      multiline?: boolean;
    },
  ) => (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={options?.placeholder ?? label}
        placeholderTextColor={theme.colors.textSecondary}
        keyboardType={options?.numeric ? 'decimal-pad' : 'default'}
        multiline={options?.multiline}
        textAlignVertical={options?.multiline ? 'top' : 'center'}
        autoCapitalize="sentences"
        style={[
          styles.input,
          options?.multiline && styles.multilineInput,
        ]}
      />
    </View>
  );

  if (isLoading) {
    return (
      <ScreenContainer style={styles.centered}>
        <ActivityIndicator size="large" color={theme.colors.primary} />
        <Text style={styles.loadingText}>Loading product...</Text>
      </ScreenContainer>
    );
  }

  if (error && isEditing && !form.name) {
    return (
      <ScreenContainer style={styles.centered}>
        <Text style={styles.errorText}>{error}</Text>
        <TouchableOpacity
          style={styles.secondaryButton}
          onPress={() => navigation.goBack()}
        >
          <Text style={styles.secondaryButtonText}>Go back</Text>
        </TouchableOpacity>
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer style={styles.screen}>
      <KeyboardAvoidingView
        style={styles.keyboardView}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            style={styles.backButton}
          >
            <Text style={styles.backButtonText}>‹</Text>
          </TouchableOpacity>

          <View style={styles.headerText}>
            <Text style={styles.title}>
              {isEditing ? 'Edit product' : 'Add product'}
            </Text>
            <Text style={styles.subtitle}>
              Enter the product details below
            </Text>
          </View>
        </View>

        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.formContent}
        >
          <Text style={styles.sectionTitle}>Basic information</Text>

          {renderInput(
            'Product name *',
            form.name,
            value => updateField('name', value),
            { placeholder: 'Enter product name' },
          )}

          {renderInput(
            'SKU',
            form.sku,
            value => updateField('sku', value),
            { placeholder: 'Enter SKU (optional)' },
          )}

          {renderInput(
            'Barcode',
            form.barcode,
            value => updateField('barcode', value),
            { placeholder: 'Enter barcode (optional)' },
          )}

          {renderInput(
            'Description',
            form.description,
            value => updateField('description', value),
            { placeholder: 'Product description (optional)', multiline: true },
          )}

          <View style={styles.field}>
            <Text style={styles.label}>Category</Text>
            <View style={styles.chipContainer}>
              <TouchableOpacity
                style={[
                  styles.chip,
                  form.categoryId === null && styles.selectedChip,
                ]}
                onPress={() => updateField('categoryId', null)}
              >
                <Text
                  style={[
                    styles.chipText,
                    form.categoryId === null && styles.selectedChipText,
                  ]}
                >
                  None
                </Text>
              </TouchableOpacity>

              {categories.map(category => {
                const selected = form.categoryId === category.id;

                return (
                  <TouchableOpacity
                    key={category.id}
                    style={[styles.chip, selected && styles.selectedChip]}
                    onPress={() =>
                      updateField('categoryId', category.id)
                    }
                  >
                    <Text
                      style={[
                        styles.chipText,
                        selected && styles.selectedChipText,
                      ]}
                    >
                      {category.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          <Text style={styles.sectionTitle}>Pricing</Text>

          {renderInput(
            'Purchase price *',
            form.purchasePrice,
            value => updateField('purchasePrice', value),
            { numeric: true, placeholder: '0.00' },
          )}

          {renderInput(
            'Selling price *',
            form.sellingPrice,
            value => updateField('sellingPrice', value),
            { numeric: true, placeholder: '0.00' },
          )}

          <Text style={styles.sectionTitle}>Inventory</Text>

          {!isEditing &&
            renderInput(
              'Opening stock',
              form.stockQuantity,
              value => updateField('stockQuantity', value),
              { numeric: true, placeholder: '0' },
            )}

          {isEditing && (
            <View style={styles.stockNotice}>
              <Text style={styles.stockNoticeText}>
                Current stock: {form.stockQuantity} {form.unit}. Use the
                inventory adjustment workflow to change stock.
              </Text>
            </View>
          )}

          {renderInput(
            'Low stock threshold',
            form.lowStockThreshold,
            value => updateField('lowStockThreshold', value),
            { numeric: true, placeholder: '0' },
          )}

          <View style={styles.field}>
            <Text style={styles.label}>Unit</Text>
            <View style={styles.chipContainer}>
              {UNITS.map(unit => {
                const selected = form.unit === unit;

                return (
                  <TouchableOpacity
                    key={unit}
                    style={[styles.chip, selected && styles.selectedChip]}
                    onPress={() => updateField('unit', unit)}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        selected && styles.selectedChipText,
                      ]}
                    >
                      {unit}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {error && (
            <Text style={styles.errorText}>{error}</Text>
          )}

          <TouchableOpacity
            style={[
              styles.saveButton,
              isSaving && styles.disabledButton,
            ]}
            onPress={handleSave}
            disabled={isSaving}
            activeOpacity={0.8}
          >
            {isSaving ? (
              <ActivityIndicator color={theme.colors.white} />
            ) : (
              <Text style={styles.saveButtonText}>
                {isEditing ? 'Save changes' : 'Create product'}
              </Text>
            )}
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  screen: {
    padding: 0,
  },
  keyboardView: {
    flex: 1,
  },
  centered: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: theme.colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backButtonText: {
    fontSize: 30,
    lineHeight: 34,
    color: theme.colors.text,
  },
  headerText: {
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
  formContent: {
    padding: theme.spacing.lg,
    paddingBottom: theme.spacing.xxxl,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: theme.colors.text,
    marginTop: theme.spacing.lg,
    marginBottom: theme.spacing.md,
  },
  field: {
    marginBottom: theme.spacing.md,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.colors.text,
    marginBottom: theme.spacing.sm,
  },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 10,
    paddingHorizontal: theme.spacing.md,
    color: theme.colors.text,
    backgroundColor: theme.colors.surface,
    fontSize: 14,
  },
  multilineInput: {
    minHeight: 88,
    paddingTop: theme.spacing.md,
  },
  chipContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing.sm,
  },
  chip: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
    borderRadius: 20,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
  },
  selectedChip: {
    borderColor: theme.colors.primary,
    backgroundColor: theme.colors.primary,
  },
  chipText: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    textTransform: 'capitalize',
  },
  selectedChipText: {
    color: theme.colors.white,
    fontWeight: '600',
  },
  stockNotice: {
    backgroundColor: '#EFF6FF',
    borderRadius: 10,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
  },
  stockNoticeText: {
    color: theme.colors.primaryDark,
    fontSize: 13,
    lineHeight: 19,
  },
  saveButton: {
    minHeight: 50,
    backgroundColor: theme.colors.primary,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: theme.spacing.xl,
  },
  saveButtonText: {
    color: theme.colors.white,
    fontSize: 15,
    fontWeight: '700',
  },
  disabledButton: {
    opacity: 0.6,
  },
  secondaryButton: {
    marginTop: theme.spacing.lg,
    backgroundColor: theme.colors.primary,
    borderRadius: 10,
    paddingHorizontal: theme.spacing.xl,
    paddingVertical: theme.spacing.md,
  },
  secondaryButtonText: {
    color: theme.colors.white,
    fontWeight: '600',
  },
  loadingText: {
    marginTop: theme.spacing.md,
    color: theme.colors.textSecondary,
  },
  errorText: {
    color: theme.colors.danger,
    fontSize: 13,
    marginTop: theme.spacing.md,
  },
});

export default ProductFormScreen;
