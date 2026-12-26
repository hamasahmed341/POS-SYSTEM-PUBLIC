import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import ScreenContainer from '../../components/common/ScreenContainer';
import { businessProfileRepository } from '../../db/repositories';
import type { RootStackParamList } from '../../app/navigation/types';
import theme from '../../theme';

type Props = NativeStackScreenProps<
  RootStackParamList,
  'BusinessProfile'
>;

const BusinessProfileScreen = ({ navigation }: Props) => {
  const [businessName, setBusinessName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [taxEnabled, setTaxEnabled] = useState(false);
  const [taxRate, setTaxRate] = useState('0');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    loadProfile();
  }, []);

  const loadProfile = async () => {
    try {
      setLoading(true);
      setError('');

      const profile = await businessProfileRepository.getProfile();

      if (profile) {
        setBusinessName(profile.business_name);
        setPhone(profile.phone ?? '');
        setAddress(profile.address ?? '');
        setTaxEnabled(profile.tax_enabled === 1);
        setTaxRate(String(profile.tax_rate ?? 0));
      }
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : 'Unable to load business profile.',
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    if (saving) {
      return;
    }

    if (!businessName.trim()) {
      Alert.alert(
        'Business name required',
        'Enter your business name before saving.',
      );
      return;
    }

    const parsedTaxRate = Number(taxRate);

    if (
      taxEnabled &&
      (!Number.isFinite(parsedTaxRate) ||
        parsedTaxRate < 0 ||
        parsedTaxRate > 100)
    ) {
      Alert.alert(
        'Invalid tax rate',
        'Enter a tax rate between 0 and 100.',
      );
      return;
    }

    try {
      setSaving(true);
      setError('');

      await businessProfileRepository.saveProfile({
        business_name: businessName,
        phone,
        address,
        tax_enabled: taxEnabled,
        tax_rate: taxEnabled ? parsedTaxRate : 0,
      });

      Alert.alert(
        'Profile saved',
        'Your business settings have been saved.',
        [
          {
            text: 'Done',
            onPress: () => navigation.goBack(),
          },
        ],
      );
    } catch (saveError) {
      Alert.alert(
        'Unable to save',
        saveError instanceof Error
          ? saveError.message
          : 'Something went wrong while saving.',
      );
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <ScreenContainer style={styles.screen}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator
            size="large"
            color={theme.colors.primary}
          />
          <Text style={styles.loadingText}>
            Loading business profile...
          </Text>
        </View>
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer style={styles.screen}>
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Text style={styles.backText}>‹</Text>
        </TouchableOpacity>

        <View style={styles.headerInformation}>
          <Text style={styles.title}>Business Profile</Text>
          <Text style={styles.subtitle}>
            Manage your shop and tax settings.
          </Text>
        </View>
      </View>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.introCard}>
          <View style={styles.introIcon}>
            <Text style={styles.introIconText}>B</Text>
          </View>

          <Text style={styles.introTitle}>
            Your business details
          </Text>

          <Text style={styles.introDescription}>
            These details can be displayed on your sales receipts.
            Only your business information is stored here.
          </Text>
        </View>

        {error ? (
          <View style={styles.errorCard}>
            <Text style={styles.errorText}>{error}</Text>

            <TouchableOpacity onPress={loadProfile}>
              <Text style={styles.retryText}>Try again</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        <View style={styles.formCard}>
          <Text style={styles.sectionTitle}>
            Shop information
          </Text>

          <View style={styles.field}>
            <Text style={styles.label}>
              Business name <Text style={styles.required}>*</Text>
            </Text>

            <TextInput
              style={styles.input}
              value={businessName}
              onChangeText={setBusinessName}
              placeholder="Enter your shop name"
              placeholderTextColor={theme.colors.textSecondary}
              autoCapitalize="words"
              maxLength={100}
              returnKeyType="next"
            />
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Phone number</Text>

            <TextInput
              style={styles.input}
              value={phone}
              onChangeText={setPhone}
              placeholder="03XX XXXXXXX"
              placeholderTextColor={theme.colors.textSecondary}
              keyboardType="phone-pad"
              maxLength={25}
            />
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Business address</Text>

            <TextInput
              style={[styles.input, styles.addressInput]}
              value={address}
              onChangeText={setAddress}
              placeholder="Enter shop address"
              placeholderTextColor={theme.colors.textSecondary}
              multiline
              textAlignVertical="top"
              maxLength={250}
            />
          </View>

          <View style={styles.currencyRow}>
            <View>
              <Text style={styles.currencyTitle}>Currency</Text>
              <Text style={styles.currencyDescription}>
                Default currency for sales
              </Text>
            </View>

            <View style={styles.currencyBadge}>
              <Text style={styles.currencyText}>PKR</Text>
            </View>
          </View>
        </View>

        <View style={styles.taxCard}>
          <View style={styles.taxHeader}>
            <View style={styles.taxHeaderText}>
              <Text style={styles.sectionTitle}>Sales tax</Text>
              <Text style={styles.taxDescription}>
                Configure tax applied during checkout.
              </Text>
            </View>

            <Switch
              value={taxEnabled}
              onValueChange={setTaxEnabled}
              trackColor={{
                false: theme.colors.border,
                true: theme.colors.primary,
              }}
              thumbColor={theme.colors.white}
            />
          </View>

          {taxEnabled ? (
            <View style={styles.taxInputContainer}>
              <Text style={styles.label}>Tax rate (%)</Text>

              <View style={styles.taxInputWrapper}>
                <TextInput
                  style={styles.taxInput}
                  value={taxRate}
                  onChangeText={setTaxRate}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  placeholderTextColor={theme.colors.textSecondary}
                  maxLength={6}
                />

                <Text style={styles.percentSymbol}>%</Text>
              </View>

              <Text style={styles.taxHint}>
                This percentage will be used to calculate tax on new
                sales. You can still review the amount at checkout.
              </Text>
            </View>
          ) : (
            <View style={styles.taxDisabledNotice}>
              <Text style={styles.taxDisabledText}>
                Tax is disabled. No automatic tax will be added to sales.
              </Text>
            </View>
          )}
        </View>

        <TouchableOpacity
          style={[
            styles.saveButton,
            saving && styles.disabledButton,
          ]}
          onPress={handleSave}
          disabled={saving}
          activeOpacity={0.8}
        >
          {saving ? (
            <ActivityIndicator color={theme.colors.white} />
          ) : (
            <Text style={styles.saveButtonText}>
              Save Business Profile
            </Text>
          )}
        </TouchableOpacity>

        <Text style={styles.footerNote}>
          Your business information is stored locally on this device.
        </Text>
      </ScrollView>
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  screen: {
    padding: 0,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.sm,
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
    fontWeight: '800',
    color: theme.colors.text,
  },
  subtitle: {
    fontSize: 11,
    color: theme.colors.textSecondary,
    marginTop: 3,
  },
  scrollView: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: theme.spacing.lg,
    paddingBottom: 40,
  },
  introCard: {
    backgroundColor: '#EFF6FF',
    borderRadius: 17,
    padding: theme.spacing.lg,
    marginBottom: theme.spacing.lg,
  },
  introIcon: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: theme.spacing.md,
  },
  introIconText: {
    color: theme.colors.white,
    fontSize: 19,
    fontWeight: '800',
  },
  introTitle: {
    color: theme.colors.text,
    fontSize: 16,
    fontWeight: '800',
  },
  introDescription: {
    color: theme.colors.textSecondary,
    fontSize: 11,
    lineHeight: 17,
    marginTop: theme.spacing.xs,
  },
  formCard: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 17,
    padding: theme.spacing.lg,
    marginBottom: theme.spacing.lg,
  },
  sectionTitle: {
    color: theme.colors.text,
    fontSize: 16,
    fontWeight: '800',
  },
  field: {
    marginTop: theme.spacing.lg,
  },
  label: {
    color: theme.colors.text,
    fontSize: 12,
    fontWeight: '700',
    marginBottom: theme.spacing.sm,
  },
  required: {
    color: theme.colors.danger,
  },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 11,
    paddingHorizontal: theme.spacing.md,
    color: theme.colors.text,
    backgroundColor: theme.colors.background,
    fontSize: 13,
  },
  addressInput: {
    minHeight: 90,
    paddingTop: theme.spacing.md,
  },
  currencyRow: {
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    paddingTop: theme.spacing.lg,
    marginTop: theme.spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  currencyTitle: {
    color: theme.colors.text,
    fontSize: 12,
    fontWeight: '700',
  },
  currencyDescription: {
    color: theme.colors.textSecondary,
    fontSize: 10,
    marginTop: 4,
  },
  currencyBadge: {
    backgroundColor: '#EFF6FF',
    borderRadius: 9,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
  },
  currencyText: {
    color: theme.colors.primary,
    fontSize: 12,
    fontWeight: '800',
  },
  taxCard: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 17,
    padding: theme.spacing.lg,
    marginBottom: theme.spacing.lg,
  },
  taxHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  taxHeaderText: {
    flex: 1,
    paddingRight: theme.spacing.md,
  },
  taxDescription: {
    color: theme.colors.textSecondary,
    fontSize: 11,
    lineHeight: 17,
    marginTop: 5,
  },
  taxInputContainer: {
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    marginTop: theme.spacing.lg,
    paddingTop: theme.spacing.lg,
  },
  taxInputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 11,
    backgroundColor: theme.colors.background,
    paddingHorizontal: theme.spacing.md,
  },
  taxInput: {
    flex: 1,
    height: 48,
    color: theme.colors.text,
    fontSize: 15,
    fontWeight: '700',
  },
  percentSymbol: {
    color: theme.colors.textSecondary,
    fontSize: 15,
    fontWeight: '700',
  },
  taxHint: {
    color: theme.colors.textSecondary,
    fontSize: 10,
    lineHeight: 16,
    marginTop: theme.spacing.sm,
  },
  taxDisabledNotice: {
    backgroundColor: theme.colors.background,
    borderRadius: 10,
    padding: theme.spacing.md,
    marginTop: theme.spacing.md,
  },
  taxDisabledText: {
    color: theme.colors.textSecondary,
    fontSize: 11,
    lineHeight: 17,
  },
  saveButton: {
    minHeight: 52,
    backgroundColor: theme.colors.primary,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: theme.spacing.sm,
  },
  disabledButton: {
    opacity: 0.65,
  },
  saveButtonText: {
    color: theme.colors.white,
    fontSize: 13,
    fontWeight: '800',
  },
  footerNote: {
    color: theme.colors.textSecondary,
    fontSize: 10,
    textAlign: 'center',
    lineHeight: 16,
    marginTop: theme.spacing.md,
  },
  loadingContainer: {
    flex: 1,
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
    borderWidth: 1,
    borderColor: theme.colors.danger,
    borderRadius: 12,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
  },
  errorText: {
    color: theme.colors.danger,
    fontSize: 12,
  },
  retryText: {
    color: theme.colors.primary,
    fontSize: 12,
    fontWeight: '700',
    marginTop: theme.spacing.sm,
  },
});

export default BusinessProfileScreen;