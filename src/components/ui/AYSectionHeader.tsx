import React from 'react';
import { StyleSheet, Text, View, TouchableOpacity, ViewStyle, StyleProp } from 'react-native';
import { Palette, Spacing, Typography, LayoutMetrics } from '../../theme';

export interface AYSectionHeaderProps {
  title: string;
  subtitle?: string;
  actionText?: string;
  onPressAction?: () => void;
  style?: StyleProp<ViewStyle>;
}

export const AYSectionHeader: React.FC<AYSectionHeaderProps> = ({
  title,
  subtitle,
  actionText,
  onPressAction,
  style,
}) => {
  return (
    <View style={[styles.container, style]}>
      <View style={styles.titleColumn}>
        <Text style={styles.title}>{title}</Text>
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      </View>
      {actionText && onPressAction ? (
        <TouchableOpacity
          style={styles.actionBtn}
          onPress={onPressAction}
          activeOpacity={0.7}
          accessible={true}
          accessibilityRole="button"
          accessibilityLabel={actionText.replace(/[→🍨🔥]/g, '').trim() || actionText}
          accessibilityHint={`Navigates to ${title}`}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Text style={styles.actionText}>{actionText}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    marginBottom: Spacing.sm,
  },
  titleColumn: {
    flex: 1,
    marginRight: Spacing.md,
  },
  title: {
    ...Typography.sectionTitle,
    color: Palette.brandCharcoal,
  },
  subtitle: {
    ...Typography.sectionSubtitle,
  },
  actionBtn: {
    minHeight: LayoutMetrics.minTouchTarget, // 44dp visible minimum height
    justifyContent: 'center',
    alignItems: 'flex-end',
    paddingVertical: 4,
    paddingHorizontal: 2,
  },
  actionText: {
    fontSize: 13,
    fontWeight: '800',
    color: Palette.primaryRed,
    letterSpacing: -0.1,
  },
});

