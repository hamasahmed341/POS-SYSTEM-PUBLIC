
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

import ScreenContainer from '../../components/common/ScreenContainer';
import {
  categoryRepository,
  productRepository,
} from '../../db/repositories';
import type { Category } from '../../types/category';
import type { Product } from '../../types/product';
import theme from '../../theme';

const ProductListScreen = () => {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<number | null>(
    null,
  );

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadCatalog = useCallback(async (refresh = false) => {
    try {
      if (refresh) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }

      setError(null);

      const [productData, categoryData] = await Promise.all([
        productRepository.getAll(),
        categoryRepository.getAll(),
      ]);

      setProducts(productData);
      setCategories(categoryData);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load the product catalog.',
      );
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  const filteredProducts = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return products.filter(product => {
      const matchesCategory =
        selectedCategory === null ||
        product.category_id === selectedCategory;

      const matchesSearch =
        !query ||
        product.name.toLowerCase().includes(query) ||
        (product.sku ?? '').toLowerCase().includes(query) ||
        (product.barcode ?? '').toLowerCase().includes(query);

      return matchesCategory && matchesSearch;
    });
  }, [products, searchQuery, selectedCategory]);

  const formatPrice = (value: number): string => {
    return `Rs. ${value.toLocaleString('en-PK', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  };

  const renderProduct = ({ item }: { item: Product }) => {
    const isLowStock =
      item.stock_quantity <= item.low_stock_threshold;

    return (
      <View style={styles.productCard}>
        <View style={styles.productHeader}>
          <View style={styles.productInformation}>
            <Text style={styles.productName} numberOfLines={2}>
              {item.name}
            </Text>

            <Text style={styles.productSku}>
              {item.sku ? `SKU: ${item.sku}` : 'No SKU'}
            </Text>
          </View>

          <View
            style={[
              styles.stockBadge,
              isLowStock
                ? styles.lowStockBadge
                : styles.availableStockBadge,
            ]}
          >
            <Text
              style={[
                styles.stockBadgeText,
                isLowStock
                  ? styles.lowStockText
                  : styles.availableStockText,
              ]}
            >
              {isLowStock ? 'Low stock' : 'In stock'}
            </Text>
          </View>
        </View>

        <View style={styles.productFooter}>
          <View>
            <Text style={styles.metaLabel}>Selling price</Text>
            <Text style={styles.productPrice}>
              {formatPrice(item.selling_price)}
            </Text>
          </View>

          <View style={styles.stockInformation}>
            <Text style={styles.metaLabel}>Available stock</Text>
            <Text style={styles.stockQuantity}>
              {item.stock_quantity} {item.unit}
            </Text>
          </View>
        </View>
      </View>
    );
  };

  const renderEmptyState = () => {
    if (isLoading) {
      return null;
    }

    return (
      <View style={styles.emptyContainer}>
        <Text style={styles.emptyTitle}>
          No products found
        </Text>

        <Text style={styles.emptyDescription}>
          {searchQuery || selectedCategory !== null
            ? 'Try changing your search or category filter.'
            : 'Products you add will appear here.'}
        </Text>
      </View>
    );
  };

  return (
    <ScreenContainer style={styles.screen}>
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>Products</Text>
          <Text style={styles.subtitle}>
            Manage your product catalog
          </Text>
        </View>

        <View style={styles.countBadge}>
          <Text style={styles.countText}>
            {filteredProducts.length}
          </Text>
        </View>
      </View>

      <TextInput
        value={searchQuery}
        onChangeText={setSearchQuery}
        placeholder="Search by name, SKU or barcode"
        placeholderTextColor={theme.colors.textSecondary}
        style={styles.searchInput}
        autoCapitalize="none"
        returnKeyType="search"
      />

      <View style={styles.categorySection}>
        <Text style={styles.sectionTitle}>Categories</Text>

        <FlatList
          horizontal
          showsHorizontalScrollIndicator={false}
          data={categories}
          keyExtractor={item => item.id.toString()}
          contentContainerStyle={styles.categoryList}
          ListHeaderComponent={
            <TouchableOpacity
              style={[
                styles.categoryChip,
                selectedCategory === null &&
                  styles.selectedCategoryChip,
              ]}
              onPress={() => setSelectedCategory(null)}
            >
              <Text
                style={[
                  styles.categoryChipText,
                  selectedCategory === null &&
                    styles.selectedCategoryText,
                ]}
              >
                All
              </Text>
            </TouchableOpacity>
          }
          renderItem={({ item }) => {
            const isSelected = selectedCategory === item.id;

            return (
              <TouchableOpacity
                style={[
                  styles.categoryChip,
                  isSelected && styles.selectedCategoryChip,
                ]}
                onPress={() =>
                  setSelectedCategory(isSelected ? null : item.id)
                }
              >
                <Text
                  style={[
                    styles.categoryChipText,
                    isSelected && styles.selectedCategoryText,
                  ]}
                >
                  {item.name}
                </Text>
              </TouchableOpacity>
            );
          }}
        />
      </View>

      <View style={styles.listHeader}>
        <Text style={styles.sectionTitle}>Product list</Text>

        <Text style={styles.resultCount}>
          {filteredProducts.length} items
        </Text>
      </View>

      {isLoading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator
            size="large"
            color={theme.colors.primary}
          />
          <Text style={styles.loadingText}>
            Loading products...
          </Text>
        </View>
      ) : error ? (
        <View style={styles.errorContainer}>
          <Text style={styles.errorTitle}>
            Unable to load products
          </Text>

          <Text style={styles.errorMessage}>{error}</Text>

          <TouchableOpacity
            style={styles.retryButton}
            onPress={() => loadCatalog()}
          >
            <Text style={styles.retryButtonText}>Try again</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={filteredProducts}
          keyExtractor={item => item.id.toString()}
          renderItem={renderProduct}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.productList}
          ListEmptyComponent={renderEmptyState}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={() => loadCatalog(true)}
              colors={[theme.colors.primary]}
            />
          }
        />
      )}
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  screen: {
    paddingBottom: 0,
  },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: theme.spacing.lg,
  },

  title: {
    fontSize: 26,
    fontWeight: '700',
    color: theme.colors.text,
  },

  subtitle: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    marginTop: theme.spacing.xs,
  },

  countBadge: {
    minWidth: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: theme.colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: theme.spacing.sm,
  },

  countText: {
    color: theme.colors.white,
    fontSize: 16,
    fontWeight: '700',
  },

  searchInput: {
    height: 48,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 12,
    paddingHorizontal: theme.spacing.lg,
    backgroundColor: theme.colors.surface,
    color: theme.colors.text,
    fontSize: 14,
  },

  categorySection: {
    marginTop: theme.spacing.xl,
  },

  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: theme.colors.text,
  },

  categoryList: {
    paddingVertical: theme.spacing.md,
    gap: theme.spacing.sm,
  },

  categoryChip: {
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.sm,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
    marginRight: theme.spacing.xs,
  },

  selectedCategoryChip: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },

  categoryChipText: {
    fontSize: 13,
    fontWeight: '500',
    color: theme.colors.textSecondary,
  },

  selectedCategoryText: {
    color: theme.colors.white,
  },

  listHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: theme.spacing.md,
    marginBottom: theme.spacing.md,
  },

  resultCount: {
    fontSize: 12,
    color: theme.colors.textSecondary,
  },

  productList: {
    paddingBottom: theme.spacing.xxl,
    flexGrow: 1,
  },

  productCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing.lg,
    marginBottom: theme.spacing.md,
  },

  productHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },

  productInformation: {
    flex: 1,
    paddingRight: theme.spacing.sm,
  },

  productName: {
    fontSize: 15,
    fontWeight: '600',
    color: theme.colors.text,
  },

  productSku: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    marginTop: theme.spacing.xs,
  },

  stockBadge: {
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: theme.spacing.xs,
    borderRadius: 8,
  },

  lowStockBadge: {
    backgroundColor: '#FEF2F2',
  },

  availableStockBadge: {
    backgroundColor: '#F0FDF4',
  },

  stockBadgeText: {
    fontSize: 11,
    fontWeight: '600',
  },

  lowStockText: {
    color: theme.colors.danger,
  },

  availableStockText: {
    color: theme.colors.success,
  },

  productFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    marginTop: theme.spacing.lg,
    paddingTop: theme.spacing.md,
  },

  metaLabel: {
    fontSize: 11,
    color: theme.colors.textSecondary,
    marginBottom: theme.spacing.xs,
  },

  productPrice: {
    fontSize: 15,
    fontWeight: '700',
    color: theme.colors.primary,
  },

  stockInformation: {
    alignItems: 'flex-end',
  },

  stockQuantity: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.text,
  },

  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },

  loadingText: {
    marginTop: theme.spacing.md,
    color: theme.colors.textSecondary,
    fontSize: 13,
  },

  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: theme.spacing.xxl,
  },

  emptyTitle: {
    fontSize: 17,
    fontWeight: '600',
    color: theme.colors.text,
  },

  emptyDescription: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    marginTop: theme.spacing.sm,
  },

  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: theme.spacing.xl,
  },

  errorTitle: {
    fontSize: 17,
    fontWeight: '600',
    color: theme.colors.danger,
  },

  errorMessage: {
    marginTop: theme.spacing.sm,
    color: theme.colors.textSecondary,
    textAlign: 'center',
  },

  retryButton: {
    marginTop: theme.spacing.lg,
    paddingHorizontal: theme.spacing.xl,
    paddingVertical: theme.spacing.md,
    backgroundColor: theme.colors.primary,
    borderRadius: 10,
  },

  retryButtonText: {
    color: theme.colors.white,
    fontWeight: '600',
  },
});

export default ProductListScreen;
