
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import RootNavigator from './navigation/RootNavigator';
import initializeDatabase from '../db/migrations';
import theme from '../theme';

const App = () => {
  const [isDatabaseReady, setIsDatabaseReady] = useState(false);
  const [databaseError, setDatabaseError] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;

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

    setupDatabase();

    return () => {
      isMounted = false;
    };
  }, []);

  return (
    <SafeAreaProvider>
      <StatusBar barStyle="dark-content" />

      {databaseError ? (
        <View style={styles.centeredContainer}>
          <Text style={styles.errorTitle}>
            Database Initialization Failed
          </Text>

          <Text style={styles.errorMessage}>{databaseError}</Text>
        </View>
      ) : isDatabaseReady ? (
        <RootNavigator />
      ) : (
        <View style={styles.centeredContainer}>
          <ActivityIndicator
            size="large"
            color={theme.colors.primary}
          />

          <Text style={styles.loadingText}>
            Preparing DastakPOS...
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
  loadingText: {
    marginTop: theme.spacing.lg,
    fontSize: 15,
    color: theme.colors.textSecondary,
  },
  errorTitle: {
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
});

export default App;
