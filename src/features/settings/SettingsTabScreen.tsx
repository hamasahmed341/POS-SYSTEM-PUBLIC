import React from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import type {
  NativeStackScreenProps,
} from '@react-navigation/native-stack';

import ScreenContainer from '../../components/common/ScreenContainer';
import type {
  RootStackParamList,
} from '../../app/navigation/types';
import theme from '../../theme';

type Props = NativeStackScreenProps<
  RootStackParamList,
  'Settings'
>;

interface SettingsItemProps {
  title: string;
  description: string;
  icon: string;
  onPress: () => void;
}

const SettingsItem = ({
  title,
  description,
  icon,
  onPress,
}: SettingsItemProps) => (
  <TouchableOpacity
    style={styles.item}
    onPress={onPress}
    activeOpacity={0.75}
    accessibilityRole="button"
    accessibilityLabel={`${title}. ${description}`}
  >
    <View style={styles.itemIcon}>
      <Text style={styles.itemIconText}>{icon}</Text>
    </View>

    <View style={styles.itemContent}>
      <Text style={styles.itemTitle}>{title}</Text>
      <Text style={styles.itemDescription}>
        {description}
      </Text>
    </View>

    <Text style={styles.arrow}>›</Text>
  </TouchableOpacity>
);

const SettingsTabScreen = ({ navigation }: Props) => {
  return (
    <ScreenContainer style={styles.screen}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        <View style={styles.header}>
          <Text style={styles.eyebrow}>PREFERENCES</Text>
          <Text style={styles.title}>Settings</Text>
          <Text style={styles.subtitle}>
            Configure your business and manage application data.
          </Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>
            Shop management
          </Text>

          <SettingsItem
            title="Categories"
            description="Create, edit and manage product categories."
            icon="▤"
            onPress={() => navigation.navigate('Categories')}
          />

          <SettingsItem
            title="Business profile"
            description="Business name, contact details and tax settings."
            icon="▣"
            onPress={() => navigation.navigate('BusinessProfile')}
          />
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>
            Business reports
          </Text>

          <SettingsItem
            title="Reports"
            description="Revenue, estimated profit and top-selling products."
            icon="▥"
            onPress={() => navigation.navigate('Reports')}
          />
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>
            Data management
          </Text>

          <SettingsItem
            title="Backup & Restore"
            description="Export your business data or restore a backup."
            icon="↻"
            onPress={() => navigation.navigate('BackupRestore')}
          />
        </View>

        <View style={styles.versionCard}>
          <Text style={styles.versionBrand}>DastakPOS</Text>
          <Text style={styles.versionText}>
            Point of Sale Management
          </Text>
        </View>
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
    paddingBottom: 35,
  },
  header: {
    marginBottom: theme.spacing.xxl,
  },
  eyebrow: {
    color: theme.colors.primary,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.5,
  },
  title: {
    color: theme.colors.text,
    fontSize: 27,
    fontWeight: '800',
    marginTop: 5,
  },
  subtitle: {
    color: theme.colors.textSecondary,
    fontSize: 12,
    lineHeight: 19,
    marginTop: 6,
  },
  section: {
    marginBottom: theme.spacing.xxl,
  },
  sectionTitle: {
    color: theme.colors.text,
    fontSize: 15,
    fontWeight: '800',
    marginBottom: theme.spacing.sm,
  },
  item: {
    minHeight: 78,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 14,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.md,
    marginTop: theme.spacing.sm,
  },
  itemIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: theme.colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemIconText: {
    color: theme.colors.primary,
    fontSize: 21,
    fontWeight: '700',
  },
  itemContent: {
    flex: 1,
    marginLeft: theme.spacing.md,
    paddingRight: theme.spacing.sm,
  },
  itemTitle: {
    color: theme.colors.text,
    fontSize: 13,
    fontWeight: '700',
  },
  itemDescription: {
    color: theme.colors.textSecondary,
    fontSize: 10,
    lineHeight: 15,
    marginTop: 4,
  },
  arrow: {
    color: theme.colors.textSecondary,
    fontSize: 23,
  },
  versionCard: {
    alignItems: 'center',
    paddingVertical: theme.spacing.xl,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  versionBrand: {
    color: theme.colors.text,
    fontSize: 15,
    fontWeight: '800',
  },
  versionText: {
    color: theme.colors.textSecondary,
    fontSize: 10,
    marginTop: 4,
  },
});

export default SettingsTabScreen;