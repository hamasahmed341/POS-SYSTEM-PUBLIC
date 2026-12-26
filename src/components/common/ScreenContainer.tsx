import React, { PropsWithChildren } from 'react';
import {
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import theme from '../../theme';

interface ScreenContainerProps extends PropsWithChildren {
  style?: ViewStyle;
}

const ScreenContainer = ({
  children,
  style,
}: ScreenContainerProps) => {
  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={[styles.container, style]}>
        {children}
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },

  container: {
    flex: 1,
    padding: theme.spacing.lg,
  },
});

export default ScreenContainer;