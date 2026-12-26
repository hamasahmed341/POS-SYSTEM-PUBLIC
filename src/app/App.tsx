import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import RootNavigator from './navigation/RootNavigator';
import initializeDatabase from '../db/migrations';
import BrandLogo from '../components/common/BrandLogo';
import theme from '../theme';

const App = () => {
  const [isDatabaseReady, setIsDatabaseReady] = useState(false);
  const [databaseError, setDatabaseError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    let isMounted = true;

    const setupDatabase = async () => {
      try {
        setDatabaseError(null);
        await initializeDatabase();

        if (isMounted) {
          setIsDatabaseReady(true);
        }
      } catch (error) {
        if (isMounted) {
          setIsDatabaseReady(false);
          setDatabaseError(
            error instanceof Error
              ? error.message
              : 'An unexpected database error occurred.',
          );
        }
      }
    };

    setupDatabase().catch(() => undefined);

    return () => {
      isMounted = false;
    };
  }, [retryCount]);

  const handleRetry = () => {
    setDatabaseError(null);
    setIsDatabaseReady(false);
    setRetryCount(current => current + 1);
  };

  return (
    <SafeAreaProvider>
      <StatusBar barStyle="dark-content" />

      {databaseError ? (
        <View style={styles.centeredContainer}>
          <BrandLogo />

          <Text style={styles.errorTitle}>
            Database Initialization Failed
          </Text>

          <Text style={styles.errorMessage}>
            {databaseError}
          </Text>

          <Pressable
            testID="retry-database-button"
            accessibilityRole="button"
            onPress={handleRetry}
            style={({ pressed }) => [
              styles.retryButton,
              pressed && styles.retryButtonPressed,
            ]}
          >
            <Text style={styles.retryButtonText}>
              Retry
            </Text>
          </Pressable>
        </View>
      ) : isDatabaseReady ? (
        <RootNavigator />
      ) : (
        <View style={styles.centeredContainer}>
          <BrandLogo />

          <ActivityIndicator
            size="large"
            color={theme.colors.primary}
            style={styles.loader}
          />

          <Text style={styles.loadingText}>
            Preparing DastakPos...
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
  loader: {
    marginTop: theme.spacing.xxl,
  },
  loadingText: {
    marginTop: theme.spacing.lg,
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.textSecondary,
  },
  errorTitle: {
    marginTop: theme.spacing.xxl,
    fontSize: 18,
    fontWeight: '700',
    color: theme.colors.danger,
    textAlign: 'center',
  },
  errorMessage: {
    marginTop: theme.spacing.md,
    fontSize: 14,
    color: theme.colors.text,
    textAlign: 'center',
  },
  retryButton: {
    minWidth: 140,
    marginTop: theme.spacing.xl,
    paddingHorizontal: theme.spacing.xxl,
    paddingVertical: theme.spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    backgroundColor: theme.colors.primary,
  },
  retryButtonPressed: {
    opacity: 0.8,
  },
  retryButtonText: {
    color: theme.colors.white,
    fontSize: 15,
    fontWeight: '700',
  },
});

export default App;