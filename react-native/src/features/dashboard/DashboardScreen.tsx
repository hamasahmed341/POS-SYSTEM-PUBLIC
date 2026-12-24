import React from 'react';
import {
  StyleSheet,
  Text,
  View,
} from 'react-native';

import ScreenContainer from '../../components/common/ScreenContainer';
import theme from '../../theme';

const DashboardScreen = () => {
  return (
    <ScreenContainer>
      <View style={styles.header}>
        <View>
          <Text style={styles.greeting}>
            Welcome to
          </Text>

          <Text style={styles.title}>
            DastakPOS
          </Text>
        </View>
      </View>

      <View style={styles.content}>
        <Text style={styles.sectionTitle}>
          Dashboard
        </Text>

        <Text style={styles.description}>
          Your business overview will appear here.
        </Text>
      </View>
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  header: {
    paddingVertical: theme.spacing.xl,
  },

  greeting: {
    fontSize: 14,
    color: theme.colors.textSecondary,
  },

  title: {
    fontSize: 28,
    fontWeight: '700',
    color: theme.colors.text,
    marginTop: theme.spacing.xs,
  },

  content: {
    marginTop: theme.spacing.xl,
  },

  sectionTitle: {
    fontSize: 20,
    fontWeight: '600',
    color: theme.colors.text,
  },

  description: {
    fontSize: 14,
    color: theme.colors.textSecondary,
    marginTop: theme.spacing.sm,
  },
});

export default DashboardScreen;