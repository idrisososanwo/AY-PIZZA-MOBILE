import React from 'react';
import { StyleSheet, View, Text, TouchableOpacity, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FontFamilies, Palette, Radius, Spacing } from '../theme';
import { AYIcon, AYIconName } from './ui';

export type CustomerTab = 'home' | 'menu' | 'orders' | 'account';

interface BottomTabBarProps {
  activeTab: CustomerTab;
  onTabChange: (tab: CustomerTab) => void;
  activeOrdersCount?: number;
}

export const BottomTabBar: React.FC<BottomTabBarProps> = ({
  activeTab,
  onTabChange,
  activeOrdersCount = 0,
}) => {
  const insets = useSafeAreaInsets();

  const tabs: { key: CustomerTab; label: string; icon: AYIconName; badge?: number }[] = [
    { key: 'home', label: 'Home', icon: 'home' },
    { key: 'menu', label: 'Menu', icon: 'restaurant_menu' },
    { key: 'orders', label: 'Orders', icon: 'receipt_long', badge: activeOrdersCount },
    { key: 'account', label: 'Account', icon: 'person' },
  ];

  return (
    <View
      style={[
        styles.barContainer,
        {
          paddingBottom: Math.max(insets.bottom, 12),
        },
      ]}
    >
      <View style={styles.tabsRow}>
        {tabs.map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <TouchableOpacity
              key={tab.key}
              style={[styles.tabButton, isActive && styles.tabButtonActive]}
              onPress={() => onTabChange(tab.key)}
              activeOpacity={0.78}
              accessibilityRole="tab"
              accessibilityState={{ selected: isActive }}
              accessibilityLabel={`${tab.label} tab`}
            >
              <View style={styles.iconContainer}>
                <AYIcon
                  name={tab.icon}
                  size={20}
                  color={isActive ? Palette.primaryRed : Palette.textSecondary}
                  strokeWidth={isActive ? 2.2 : 1.8}
                />
                {Boolean(tab.badge && tab.badge > 0) && (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>{tab.badge}</Text>
                  </View>
                )}
              </View>
              <Text
                style={[styles.tabLabel, isActive && styles.tabLabelActive]}
                numberOfLines={1}
              >
                {tab.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  barContainer: {
    backgroundColor: Palette.cardWarmIvory,
    borderTopWidth: 1,
    borderTopColor: Palette.hairlineWarm,
    ...Platform.select({
      ios: {
        shadowColor: Palette.chocolateBrown,
        shadowOffset: { width: 0, height: -2 },
        shadowOpacity: 0.04,
        shadowRadius: 6,
      },
      android: {
        elevation: 6,
      },
      web: {
        boxShadow: '0 -2px 8px rgba(62, 39, 35, 0.04)',
      } as any,
    }),
  },
  tabsRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    paddingHorizontal: Spacing.sm,
  },
  tabButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: Spacing.sm - 1,
    paddingBottom: 3,
    minHeight: 48,
    borderTopWidth: 2,
    borderTopColor: 'transparent',
    position: 'relative',
  },
  tabButtonActive: {
    borderTopColor: Palette.primaryRed,
  },
  iconContainer: {
    position: 'relative',
    height: 24,
    justifyContent: 'center',
    alignItems: 'center',
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -12,
    backgroundColor: Palette.primaryRed,
    borderRadius: Radius.sm + 1,
    minWidth: 18,
    height: 18,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 4,
    borderWidth: 1.5,
    borderColor: Palette.cardWarmIvory,
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
    fontVariant: FontFamilies.tabularVariant,
  },
  tabLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: Palette.textSecondary,
    marginTop: 2,
    letterSpacing: 0.1,
  },
  tabLabelActive: {
    color: Palette.primaryRed,
    fontWeight: '800',
  },
});
