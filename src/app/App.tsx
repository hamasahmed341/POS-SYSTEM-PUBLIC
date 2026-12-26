
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import RootNavigator from './navigation/RootNavigator';
import initializeDatabase from '../db/migrations';
import theme from '../theme';

const App = () => {
  const [isDatabaseReady, setIsDatabaseReady] = useState(false);
  const [databaseError, setDatabaseError] = useState<string | null>(null);
  const [initializationAttempt, setInitializationAttempt] = useState(0);

  useEffect(() => {
    let isMounted = true;

    setIsDatabaseReady(false);
    setDatabaseError(null);

    const setupDatabase = async () => {
      try {
        await initializeDatabase();

        if (isMounted) {
          setIsDatabaseReady(true);
        }
      } catch (error) {
        console.error('Database initialization failed:', error);

        if (isMounted) {
          setDatabaseError(
            error instanceof Error
              ? error.message
              : 'An unexpected database error occurred.',
          );
        }
      }
    };

    setupDatabase().catch(error => {
      console.error('Unexpected startup error:', error);

      if (isMounted) {
        setDatabaseError('Unable to prepare the application.');
      }
    });

    return () => {
      isMounted = false;
    };
  }, [initializationAttempt]);

  const handleRetry = () => {
    setInitializationAttempt(current => current + 1);
  };

  return (
    <SafeAreaProvider>
      <StatusBar barStyle="dark-content" />

      {databaseError ? (
        <View style={styles.centeredContainer}>
          <View style={styles.errorIcon}>
            <Text style={styles.errorIconText}>!</Text>
          </View>

          <Text style={styles.errorTitle}>
            Unable to start DastakPOS
          </Text>

          <Text style={styles.errorDescription}>
            The local database could not be initialized. Your existing
            business data has not been intentionally deleted.
          </Text>

          <View style={styles.errorMessageCard}>
            <Text style={styles.errorMessageLabel}>
              ERROR DETAILS
            </Text>
            <Text style={styles.errorMessage}>
              {databaseError}
            </Text>
          </View>

          <TouchableOpacity
            style={styles.retryButton}
            onPress={handleRetry}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Retry database initialization"
            testID="retry-database-button"
          >
            <Text style={styles.retryButtonText}>
              Retry
            </Text>
          </TouchableOpacity>
        </View>
      ) : isDatabaseReady ? (
        <RootNavigator />
      ) : (
        <View style={styles.centeredContainer}>
          <ActivityIndicator
            size="large"
            color={theme.colors.primary}
          />

          <Text style={styles.loadingTitle}>
            Preparing DastakPOS
          </Text>

          <Text style={styles.loadingText}>
            Checking your business data...
          </Text>
        </View>
      )}
    </SafeAreaProvider>
  );
};

const styles = StyleSheet.create({
  centeredContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: theme.spacing.xl,
    backgroundColor: theme.colors.background,
  },
  loadingTitle: {
    marginTop: theme.spacing.lg,
    fontSize: 16,
    fontWeight: '800',
    color: theme.colors.text,
  },
  loadingText: {
    marginTop: theme.spacing.sm,
    fontSize: 13,
    color: theme.colors.textSecondary,
  },
  errorIcon: {
    width: 54,
    height: 54,
    borderRadius: 18,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: theme.spacing.lg,
  },
  errorIconText: {
    color: theme.colors.danger,
    fontSize: 30,
    fontWeight: '800',
  },
  errorTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: theme.colors.text,
    textAlign: 'center',
  },
  errorDescription: {
    marginTop: theme.spacing.sm,
    fontSize: 13,
    lineHeight: 20,
    color: theme.colors.textSecondary,
    textAlign: 'center',
  },
  errorMessageCard: {
    width: '100%',
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 13,
    padding: theme.spacing.md,
    marginTop: theme.spacing.xl,
  },
  errorMessageLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
    color: theme.colors.textSecondary,
    marginBottom: theme.spacing.sm,
  },
  errorMessage: {
    fontSize: 12,
    lineHeight: 18,
    color: theme.colors.danger,
  },
  retryButton: {
    width: '100%',
    minHeight: 48,
    backgroundColor: theme.colors.primary,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: theme.spacing.lg,
  },
  retryButtonText: {
    color: theme.colors.white,
    fontSize: 14,
    fontWeight: '800',
  },
});

export default App;
