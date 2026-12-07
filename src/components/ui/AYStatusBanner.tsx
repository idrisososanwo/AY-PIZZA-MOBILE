import React from 'react';
import { StyleProp, StyleSheet, Text, TouchableOpacity, View, ViewStyle } from 'react-native';
import { ComponentMetrics, Palette, Radius, Spacing, Typography } from '../../theme';
import { AYIcon, AYIconName } from './AYIcon';

export type AYStatusBannerVariant = 'info' | 'warning' | 'error' | 'success';

export interface AYStatusBannerProps {
  message: string;
  title?: string;
  variant?: AYStatusBannerVariant;
  icon?: AYIconName;
  actionLabel?: string;
  onActionPress?: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

const VARIANT_CONFIG: Record<
  AYStatusBannerVariant,
  { bg: string; border: string; text: string; defaultIcon: AYIconName }
> = {
  info: {
    bg: Palette.surfaceContainer,
    border: Palette.hairlineWarm,
    text: Palette.chocolateBrown,
    defaultIcon: 'info',
  },
  warning: {
    bg: Palette.successBannerBg,
    border: Palette.borderGold,
    text: Palette.tertiaryText,
    defaultIcon: 'hourglass_top',
  },
  error: {
    bg: Palette.primaryRedSoft,
    border: Palette.borderBrandRed,
    text: Palette.primaryRed,
    defaultIcon: 'error_outline',
  },
  success: {
    bg: Palette.statusSuccessBg,
    border: 'rgba(40, 122, 75, 0.25)',
    text: Palette.statusSuccess,
    defaultIcon: 'check_circle',
  },
};

/**
 * Shared warm editorial banner for validation, payment settlement, recovery, and confirmation feedback.
 */
export const AYStatusBanner: React.FC<AYStatusBannerProps> = ({
  message,
  title,
  variant = 'info',
  icon,
  actionLabel,
  onActionPress,
  style,
  testID,
}) => {
  const cfg = VARIANT_CONFIG[variant];

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: cfg.bg, borderColor: cfg.border },
        style,
      ]}
      accessibilityRole={variant === 'error' ? 'alert' : 'summary'}
      accessibilityLiveRegion="polite"
      testID={testID}
    >
      <View style={styles.row}>
        <View style={styles.iconWrap}>
          <AYIcon name={icon ?? cfg.defaultIcon} size={18} color={cfg.text} />
        </View>
        <View style={styles.copyBlock}>
          {title ? (
            <Text style={[styles.title, { color: cfg.text }]}>{title}</Text>
          ) : null}
          <Text style={[styles.message, { color: cfg.text }]}>{message}</Text>
        </View>
      </View>

      {actionLabel && onActionPress ? (
        <TouchableOpacity
          style={[styles.actionBtn, { borderColor: cfg.border }]}
          onPress={onActionPress}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          testID={testID ? `${testID}-action-btn` : undefined}
        >
          <Text style={[styles.actionText, { color: cfg.text }]}>{actionLabel}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    borderRadius: Radius.md,
    borderWidth: 1,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
  },
  iconWrap: {
    paddingTop: 1,
    flexShrink: 0,
  },
  copyBlock: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  title: {
    ...Typography.labelLg,
  },
  message: {
    ...Typography.body,
    lineHeight: 18,
  },
  actionBtn: {
    alignSelf: 'flex-start',
    minHeight: ComponentMetrics.minTouchTarget,
    paddingHorizontal: Spacing.md,
    justifyContent: 'center',
    borderRadius: Radius.button,
    borderWidth: 1,
    backgroundColor: Palette.cardWarmIvory,
  },
  actionText: {
    ...Typography.labelLg,
  },
});
