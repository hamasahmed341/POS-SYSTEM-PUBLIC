import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import ScreenContainer from '../../components/common/ScreenContainer';
import type { RootStackParamList } from '../../app/navigation/types';
import {
  createAndExportBackup,
  getBackupSummary,
  restoreBackup,
  selectBackupFile,
} from '../../services/backup/backupService';
import type {
  BackupFile,
  BackupSummary,
} from '../../services/backup/backupService';
import theme from '../../theme';

type Props = NativeStackScreenProps<
  RootStackParamList,
  'BackupRestore'
>;

type BusyAction = 'export' | 'import' | 'restore' | null;

const BackupRestoreScreen = ({ navigation }: Props) => {
  const [busyAction, setBusyAction] = useState<BusyAction>(null);

  const isBusy = busyAction !== null;

  const showError = (error: unknown) => {
    const message =
      error instanceof Error
        ? error.message
        : 'Something went wrong. Please try again.';

    Alert.alert('Operation failed', message);
  };

  const handleExport = async () => {
    if (isBusy) {
      return;
    }

    try {
      setBusyAction('export');

      await createAndExportBackup();

      Alert.alert(
        'Backup ready',
        'Your DastakPOS backup has been saved to the selected location.',
      );
    } catch (error) {
      showError(error);
    } finally {
      setBusyAction(null);
    }
  };

  const performRestore = async (backup: BackupFile) => {
    try {
      setBusyAction('restore');

      await restoreBackup(backup);

      Alert.alert(
        'Restore complete',
        'Your business data has been restored successfully. Customer records are not included in backups.',
      );
    } catch (error) {
      showError(error);
    } finally {
      setBusyAction(null);
    }
  };

  const showRestoreConfirmation = (
    backup: BackupFile,
    summary: BackupSummary,
  ) => {
    Alert.alert(
      'Replace current data?',
      [
        'Restoring this backup will replace your current:',
        `• ${summary.products} products`,
        `• ${summary.categories} categories`,
        `• ${summary.sales} sales`,
        `• ${summary.payments} payments`,
        `• ${summary.refunds} refunds`,
        `• ${summary.inventoryMovements} inventory movements`,
        '',
        'This action cannot be undone. Customer records are not included or restored.',
      ].join('\n'),
      [
        {
          text: 'Cancel',
          style: 'cancel',
        },
        {
          text: 'Restore data',
          style: 'destructive',
          onPress: () => {
            performRestore(backup);
          },
        },
      ],
    );
  };

  const handleImport = async () => {
    if (isBusy) {
      return;
    }

    try {
      setBusyAction('import');

      const backup = await selectBackupFile();

      if (!backup) {
        setBusyAction(null);
        return;
      }

      const summary = getBackupSummary(backup);

      setBusyAction(null);
      showRestoreConfirmation(backup, summary);
    } catch (error) {
      showError(error);
      setBusyAction(null);
    }
  };

  const renderBusyIndicator = (action: BusyAction) => {
    if (busyAction !== action) {
      return null;
    }

    return (
      <ActivityIndicator
        color={theme.colors.white}
        size="small"
        style={styles.buttonLoader}
      />
    );
  };

  return (
    <ScreenContainer style={styles.screen}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            style={styles.backButton}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <Text style={styles.backButtonText}>‹</Text>
          </TouchableOpacity>

          <View style={styles.headerTextContainer}>
            <Text style={styles.headerTitle}>Backup & Restore</Text>
            <Text style={styles.headerSubtitle}>
              Protect and transfer your shop data.
            </Text>
          </View>
        </View>

        <View style={styles.introCard}>
          <View style={styles.introIcon}>
            <Text style={styles.introIconText}>↻</Text>
          </View>

          <Text style={styles.introTitle}>
            Keep your business data safe
          </Text>
          <Text style={styles.introDescription}>
            Create a backup file and save it to your phone, cloud storage,
            or another location. You can restore it whenever you need to
            transfer or recover your shop data.
          </Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Create a backup</Text>
          <Text style={styles.sectionDescription}>
            Export your current business data as a JSON file.
          </Text>

          <View style={styles.informationCard}>
            <Text style={styles.informationTitle}>
              Included in backup
            </Text>

            {[
              'Business profile',
              'Products and stock quantities',
              'Product categories',
              'Sales and sale items',
              'Payments and payment history',
              'Refunds and refund history',
              'Inventory movement history',
            ].map(item => (
              <View key={item} style={styles.informationRow}>
                <Text style={styles.informationCheck}>✓</Text>
                <Text style={styles.informationText}>{item}</Text>
              </View>
            ))}
          </View>

          <TouchableOpacity
            style={[
              styles.primaryButton,
              isBusy && styles.disabledButton,
            ]}
            activeOpacity={0.8}
            disabled={isBusy}
            onPress={handleExport}
            accessibilityRole="button"
          >
            {renderBusyIndicator('export')}
            <Text style={styles.primaryButtonText}>
              {busyAction === 'export'
                ? 'Creating backup...'
                : 'Create and save backup'}
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Restore a backup</Text>
          <Text style={styles.sectionDescription}>
            Select a DastakPOS JSON backup file from your device or cloud
            storage.
          </Text>

          <View style={styles.warningCard}>
            <Text style={styles.warningTitle}>Important</Text>
            <Text style={styles.warningDescription}>
              Restoring replaces your current products, categories,
              business profile, sales, payments, refunds and inventory
              history. Make a backup of your current data first if you
              may need it.
            </Text>
          </View>

          <TouchableOpacity
            style={[
              styles.secondaryButton,
              isBusy && styles.disabledSecondaryButton,
            ]}
            activeOpacity={0.8}
            disabled={isBusy}
            onPress={handleImport}
            accessibilityRole="button"
          >
            {renderBusyIndicator('import')}
            <Text style={styles.secondaryButtonText}>
              {busyAction === 'import'
                ? 'Selecting backup...'
                : 'Choose backup file'}
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.privacyNote}>
          <Text style={styles.privacyTitle}>Customer privacy</Text>
          <Text style={styles.privacyDescription}>
            Customer information is not collected by the sales workflow
            and is never included in DastakPOS backup files.
          </Text>
        </View>

        {isBusy && busyAction === 'restore' ? (
          <View style={styles.restoreProgress}>
            <ActivityIndicator
              color={theme.colors.primary}
              size="small"
            />
            <Text style={styles.restoreProgressText}>
              Restoring your business data...
            </Text>
          </View>
        ) : null}
      </ScrollView>
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  screen: {
    padding: 0,
  },
  content: {
    padding: theme.spacing.lg,
    paddingBottom: 40,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: theme.spacing.xl,
  },
  backButton: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backButtonText: {
    color: theme.colors.text,
    fontSize: 32,
    lineHeight: 35,
    marginTop: -3,
  },
  headerTextContainer: {
    flex: 1,
    marginLeft: theme.spacing.md,
  },
  headerTitle: {
    color: theme.colors.text,
    fontSize: 21,
    fontWeight: '800',
  },
  headerSubtitle: {
    color: theme.colors.textSecondary,
    fontSize: 12,
    marginTop: 3,
  },
  introCard: {
    backgroundColor: theme.colors.secondary,
    borderRadius: 18,
    padding: theme.spacing.lg,
    marginBottom: theme.spacing.xxl,
  },
  introIcon: {
    width: 44,
    height: 44,
    borderRadius: 13,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: theme.spacing.md,
  },
  introIconText: {
    color: theme.colors.white,
    fontSize: 27,
    fontWeight: '700',
  },
  introTitle: {
    color: theme.colors.white,
    fontSize: 18,
    fontWeight: '800',
  },
  introDescription: {
    color: '#CBD5E1',
    fontSize: 12,
    lineHeight: 19,
    marginTop: theme.spacing.sm,
  },
  section: {
    marginBottom: theme.spacing.xxl,
  },
  sectionTitle: {
    color: theme.colors.text,
    fontSize: 17,
    fontWeight: '800',
  },
  sectionDescription: {
    color: theme.colors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 5,
    marginBottom: theme.spacing.md,
  },
  informationCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
  },
  informationTitle: {
    color: theme.colors.text,
    fontSize: 13,
    fontWeight: '800',
    marginBottom: theme.spacing.sm,
  },
  informationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 9,
  },
  informationCheck: {
    color: theme.colors.success,
    fontSize: 15,
    fontWeight: '800',
    width: 23,
  },
  informationText: {
    color: theme.colors.textSecondary,
    fontSize: 12,
    flex: 1,
  },
  primaryButton: {
    minHeight: 50,
    backgroundColor: theme.colors.primary,
    borderRadius: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: theme.spacing.lg,
  },
  primaryButtonText: {
    color: theme.colors.white,
    fontSize: 13,
    fontWeight: '800',
  },
  buttonLoader: {
    marginRight: theme.spacing.sm,
  },
  disabledButton: {
    opacity: 0.6,
  },
  warningCard: {
    backgroundColor: '#FFF7ED',
    borderWidth: 1,
    borderColor: '#FED7AA',
    borderRadius: 14,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
  },
  warningTitle: {
    color: '#9A3412',
    fontSize: 13,
    fontWeight: '800',
  },
  warningDescription: {
    color: '#9A3412',
    fontSize: 12,
    lineHeight: 18,
    marginTop: 5,
  },
  secondaryButton: {
    minHeight: 50,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.primary,
    borderRadius: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: theme.spacing.lg,
  },
  secondaryButtonText: {
    color: theme.colors.primary,
    fontSize: 13,
    fontWeight: '800',
  },
  disabledSecondaryButton: {
    opacity: 0.5,
  },
  privacyNote: {
    backgroundColor: '#F1F5F9',
    borderRadius: 14,
    padding: theme.spacing.md,
  },
  privacyTitle: {
    color: theme.colors.text,
    fontSize: 12,
    fontWeight: '800',
  },
  privacyDescription: {
    color: theme.colors.textSecondary,
    fontSize: 11,
    lineHeight: 17,
    marginTop: 5,
  },
  restoreProgress: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: theme.spacing.lg,
  },
  restoreProgressText: {
    color: theme.colors.textSecondary,
    fontSize: 12,
    marginLeft: theme.spacing.sm,
  },
});

export default BackupRestoreScreen;