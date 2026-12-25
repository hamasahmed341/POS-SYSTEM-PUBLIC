import React, { useEffect, useState } from 'react';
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

    try {
      setSaving(true);
      setError('');

      await businessProfileRepository.saveProfile({
        business_name: businessName,
        phone,
        address,
      });

      Alert.alert(
        'Profile saved',
        'Your business information has been saved.',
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
            Set up your shop information.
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
  },
  sectionTitle: {
    color: theme.colors.text,
    fontSize: 16,
    fontWeight: '800',
    marginBottom: theme.spacing.lg,
  },
  field: {
    marginBottom: theme.spacing.lg,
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
  saveButton: {
    minHeight: 52,
    backgroundColor: theme.colors.primary,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: theme.spacing.xl,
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