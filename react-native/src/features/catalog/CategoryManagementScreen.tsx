
import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import ScreenContainer from '../../components/common/ScreenContainer';
import { categoryRepository } from '../../db/repositories';
import type { Category } from '../../types/category';
import type { RootStackParamList } from '../../app/navigation/types';
import theme from '../../theme';

type Props = NativeStackScreenProps<
  RootStackParamList,
  'Categories'
>;

const CategoryManagementScreen = ({ navigation }: Props) => {
  const [categories, setCategories] = useState<Category[]>([]);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [selectedCategory, setSelectedCategory] =
    useState<Category | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadCategories = useCallback(async () => {
    try {
      setError(null);
      const data = await categoryRepository.getAll();
      setCategories(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load categories.',
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadCategories();
    }, [loadCategories]),
  );

  const resetForm = () => {
    setSelectedCategory(null);
    setName('');
    setDescription('');
    setError(null);
  };

  const startEditing = (category: Category) => {
    setSelectedCategory(category);
    setName(category.name);
    setDescription(category.description ?? '');
    setError(null);
  };

  const handleSave = async () => {
    const trimmedName = name.trim();

    if (!trimmedName) {
      setError('Category name is required.');
      return;
    }

    try {
      setIsSaving(true);
      setError(null);

      if (selectedCategory) {
        await categoryRepository.update(selectedCategory.id, {
          name: trimmedName,
          description: description.trim() || null,
        });
      } else {
        await categoryRepository.create({
          name: trimmedName,
          description: description.trim() || null,
        });
      }

      resetForm();
      await loadCategories();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to save category.',
      );
    } finally {
      setIsSaving(false);
    }
  };

  const confirmDeactivate = (category: Category) => {
    Alert.alert(
      'Deactivate category',
      `Are you sure you want to deactivate "${category.name}"? Existing products will keep their category reference.`,
      [
        {
          text: 'Cancel',
          style: 'cancel',
        },
        {
          text: 'Deactivate',
          style: 'destructive',
          onPress: async () => {
            try {
              await categoryRepository.remove(category.id);

              if (selectedCategory?.id === category.id) {
                resetForm();
              }

              await loadCategories();
            } catch (err) {
              const message =
                err instanceof Error
                  ? err.message
                  : 'Unable to deactivate category.';

              setError(message);
              Alert.alert('Action failed', message);
            }
          },
        },
      ],
    );
  };

  const renderCategory = ({ item }: { item: Category }) => {
    const isSelected = selectedCategory?.id === item.id;

    return (
      <View
        style={[
          styles.categoryCard,
          isSelected && styles.selectedCategoryCard,
        ]}
      >
        <TouchableOpacity
          style={styles.categoryInformation}
          onPress={() => startEditing(item)}
          activeOpacity={0.75}
        >
          <Text style={styles.categoryName}>{item.name}</Text>

          <Text style={styles.categoryDescription}>
            {item.description || 'No description'}
          </Text>
        </TouchableOpacity>

        <View style={styles.categoryActions}>
          <TouchableOpacity
            style={styles.editButton}
            onPress={() => startEditing(item)}
          >
            <Text style={styles.editButtonText}>Edit</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.deactivateButton}
            onPress={() => confirmDeactivate(item)}
          >
            <Text style={styles.deactivateButtonText}>Disable</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  return (
    <ScreenContainer style={styles.screen}>
      <KeyboardAvoidingView
        style={styles.keyboardView}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => navigation.goBack()}
          >
            <Text style={styles.backButtonText}>‹</Text>
          </TouchableOpacity>

          <View style={styles.headerInformation}>
            <Text style={styles.title}>Categories</Text>
            <Text style={styles.subtitle}>
              Organize your product catalog
            </Text>
          </View>
        </View>

        <View style={styles.formCard}>
          <Text style={styles.formTitle}>
            {selectedCategory ? 'Edit category' : 'Add category'}
          </Text>

          <Text style={styles.label}>Category name *</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="Enter category name"
            placeholderTextColor={theme.colors.textSecondary}
            style={styles.input}
            maxLength={100}
          />

          <Text style={styles.label}>Description</Text>
          <TextInput
            value={description}
            onChangeText={setDescription}
            placeholder="Optional description"
            placeholderTextColor={theme.colors.textSecondary}
            style={[styles.input, styles.descriptionInput]}
            multiline
            textAlignVertical="top"
            maxLength={500}
          />

          {error && <Text style={styles.errorText}>{error}</Text>}

          <View style={styles.formActions}>
            {selectedCategory && (
              <TouchableOpacity
                style={styles.cancelButton}
                onPress={resetForm}
                disabled={isSaving}
              >
                <Text style={styles.cancelButtonText}>Cancel</Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={[
                styles.saveButton,
                isSaving && styles.disabledButton,
              ]}
              onPress={handleSave}
              disabled={isSaving}
            >
              {isSaving ? (
                <ActivityIndicator color={theme.colors.white} />
              ) : (
                <Text style={styles.saveButtonText}>
                  {selectedCategory ? 'Save changes' : 'Add category'}
                </Text>
              )}
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.listHeader}>
          <Text style={styles.sectionTitle}>Active categories</Text>
          <Text style={styles.categoryCount}>
            {categories.length} total
          </Text>
        </View>

        {isLoading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator
              size="large"
              color={theme.colors.primary}
            />
          </View>
        ) : (
          <FlatList
            data={categories}
            keyExtractor={item => item.id.toString()}
            renderItem={renderCategory}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.categoryList}
            ListEmptyComponent={
              <View style={styles.emptyContainer}>
                <Text style={styles.emptyTitle}>
                  No categories yet
                </Text>
                <Text style={styles.emptyDescription}>
                  Add a category using the form above.
                </Text>
              </View>
            }
            onRefresh={loadCategories}
            refreshing={false}
          />
        )}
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
  headerInformation: {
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
  formCard: {
    margin: theme.spacing.lg,
    padding: theme.spacing.lg,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 14,
  },
  formTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: theme.colors.text,
    marginBottom: theme.spacing.lg,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.colors.text,
    marginBottom: theme.spacing.sm,
  },
  input: {
    minHeight: 46,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 10,
    paddingHorizontal: theme.spacing.md,
    color: theme.colors.text,
    backgroundColor: theme.colors.background,
    fontSize: 14,
    marginBottom: theme.spacing.md,
  },
  descriptionInput: {
    minHeight: 76,
    paddingTop: theme.spacing.md,
  },
  formActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: theme.spacing.sm,
    marginTop: theme.spacing.sm,
  },
  saveButton: {
    minHeight: 44,
    minWidth: 125,
    paddingHorizontal: theme.spacing.lg,
    backgroundColor: theme.colors.primary,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveButtonText: {
    color: theme.colors.white,
    fontSize: 13,
    fontWeight: '700',
  },
  cancelButton: {
    minHeight: 44,
    paddingHorizontal: theme.spacing.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelButtonText: {
    color: theme.colors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  disabledButton: {
    opacity: 0.6,
  },
  errorText: {
    color: theme.colors.danger,
    fontSize: 12,
    marginBottom: theme.spacing.sm,
  },
  listHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: theme.spacing.lg,
    marginBottom: theme.spacing.md,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: theme.colors.text,
  },
  categoryCount: {
    fontSize: 12,
    color: theme.colors.textSecondary,
  },
  categoryList: {
    paddingHorizontal: theme.spacing.lg,
    paddingBottom: theme.spacing.xxl,
    flexGrow: 1,
  },
  categoryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 12,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.sm,
  },
  selectedCategoryCard: {
    borderColor: theme.colors.primary,
  },
  categoryInformation: {
    flex: 1,
    paddingRight: theme.spacing.sm,
  },
  categoryName: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.text,
  },
  categoryDescription: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    marginTop: theme.spacing.xs,
  },
  categoryActions: {
    alignItems: 'flex-end',
    gap: theme.spacing.sm,
  },
  editButton: {
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.xs,
  },
  editButtonText: {
    color: theme.colors.primary,
    fontSize: 12,
    fontWeight: '700',
  },
  deactivateButton: {
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.xs,
  },
  deactivateButtonText: {
    color: theme.colors.danger,
    fontSize: 12,
    fontWeight: '600',
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyContainer: {
    alignItems: 'center',
    padding: theme.spacing.xxl,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: theme.colors.text,
  },
  emptyDescription: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    marginTop: theme.spacing.sm,
    textAlign: 'center',
  },
});

export default CategoryManagementScreen;
