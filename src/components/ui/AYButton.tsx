import React from 'react';
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  TouchableOpacityProps,
  ActivityIndicator,
  ViewStyle,
  TextStyle,
  StyleProp,
  GestureResponderEvent,
} from 'react-native';
import { Palette, Radius, Spacing, Typography } from '../../theme';

export type AYButtonVariant =
  | 'primary'
  | 'secondary'
  | 'outline'
  | 'destructive'
  | 'gold'
  | 'ghost';

export type AYButtonSize = 'sm' | 'md' | 'lg';

export interface AYButtonProps extends TouchableOpacityProps {
  title?: string;
  children?: React.ReactNode;
  variant?: AYButtonVariant;
  size?: AYButtonSize;
  fullWidth?: boolean;
  loading?: boolean;
  icon?: React.ReactNode;
  iconRight?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
}

export const AYButton: React.FC<AYButtonProps> = ({
  title,
  children,
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  loading = false,
  icon,
  iconRight,
  style,
  textStyle,
  disabled,
  onPress,
  hitSlop,
  ...restProps
}) => {
  const { onPress: _ignoredOnPress, ...rest } = restProps as any;

  const getContainerStyle = (): ViewStyle[] => {
    const list: ViewStyle[] = [styles.base];

    if (fullWidth) {
      list.push(styles.fullWidth);
    }

    // Size
    if (size === 'sm') list.push(styles.sizeSm);
    else if (size === 'lg') list.push(styles.sizeLg);
    else list.push(styles.sizeMd);

    // Variant
    switch (variant) {
      case 'primary':
        list.push(styles.variantPrimary);
        break;
      case 'secondary':
        list.push(styles.variantSecondary);
        break;
      case 'gold':
        list.push(styles.variantGold);
        break;
      case 'outline':
        list.push(styles.variantOutline);
        break;
      case 'destructive':
        list.push(styles.variantDestructive);
        break;
      case 'ghost':
        list.push(styles.variantGhost);
        break;
    }

    if (disabled || loading) {
      list.push(styles.disabled);
    }

    return list;
  };

  const getTextStyle = (): TextStyle[] => {
    const list: TextStyle[] = [styles.textBase];

    if (size === 'sm') list.push(styles.textSm);
    else if (size === 'lg') list.push(styles.textLg);
    else list.push(styles.textMd);

    switch (variant) {
      case 'primary':
        list.push(styles.textPrimary);
        break;
      case 'secondary':
        list.push(styles.textSecondary);
        break;
      case 'gold':
        list.push(styles.textGold);
        break;
      case 'outline':
        list.push(styles.textOutline);
        break;
      case 'destructive':
        list.push(styles.textDestructive);
        break;
      case 'ghost':
        list.push(styles.textGhost);
        break;
    }

    return list;
  };

  const spinnerColor =
    variant === 'primary'
      ? '#FFFFFF'
      : variant === 'secondary'
      ? Palette.chocolateBrown
      : variant === 'gold'
      ? Palette.brandCharcoal
      : Palette.primaryRed;

  const handlePress = (e: GestureResponderEvent) => {
    e?.stopPropagation?.();
    if (!disabled && !loading && onPress) {
      onPress(e);
    }
  };

  const resolvedHitSlop =
    hitSlop ||
    (size === 'sm'
      ? { top: 6, bottom: 6, left: 6, right: 6 }
      : { top: 4, bottom: 4, left: 4, right: 4 });

  return (
    <TouchableOpacity
      {...rest}
      style={[getContainerStyle(), style]}
      disabled={disabled || loading}
      activeOpacity={0.82}
      onPress={handlePress}
      accessible={true}
      accessibilityRole={rest.accessibilityRole || 'button'}
      accessibilityLabel={
        rest.accessibilityLabel ||
        (typeof title === 'string'
          ? title
          : typeof children === 'string'
          ? children
          : undefined)
      }
      accessibilityState={{
        disabled: Boolean(disabled || loading),
        busy: Boolean(loading),
        ...rest.accessibilityState,
      }}
      hitSlop={resolvedHitSlop}
    >
      {loading ? (
        <ActivityIndicator color={spinnerColor} size="small" />
      ) : (
        <>
          {icon}
          {title ? (
            <Text style={[getTextStyle(), textStyle]}>{title}</Text>
          ) : typeof children === 'string' ? (
            <Text style={[getTextStyle(), textStyle]}>{children}</Text>
          ) : (
            children
          )}
          {iconRight}
        </>
      )}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.button, // 10dp compact softly rounded rectangle
    gap: Spacing.xs,
    alignSelf: 'flex-start', // Content-based width by default
  },
  fullWidth: {
    alignSelf: 'stretch',
    width: '100%',
  },
  sizeSm: {
    paddingHorizontal: 13,
    paddingVertical: 9,
    minHeight: 38,
    borderRadius: Radius.button, // 10dp
  },
  sizeMd: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    minHeight: 42,
    borderRadius: Radius.button, // 10dp
  },
  sizeLg: {
    paddingHorizontal: 20,
    paddingVertical: 13,
    minHeight: 48,
    borderRadius: Radius.md, // 12dp
  },

  // Variants
  variantPrimary: {
    backgroundColor: Palette.primaryRed,
    shadowColor: Palette.primaryRed,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.18,
    shadowRadius: 4,
    elevation: 2,
  },
  variantSecondary: {
    backgroundColor: 'rgba(62, 39, 35, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(62, 39, 35, 0.12)',
  },
  variantGold: {
    backgroundColor: Palette.goldenOrange,
    shadowColor: Palette.goldenOrange,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.18,
    shadowRadius: 3,
    elevation: 2,
  },
  variantOutline: {
    backgroundColor: 'transparent',
    borderWidth: 1.5,
    borderColor: Palette.primaryRed,
  },
  variantDestructive: {
    backgroundColor: Palette.statusDangerBg,
    borderWidth: 1,
    borderColor: 'rgba(185, 28, 28, 0.25)',
  },
  variantGhost: {
    backgroundColor: 'transparent',
  },
  disabled: {
    backgroundColor: Palette.borderMedium,
    opacity: 0.6,
    elevation: 0,
    shadowOpacity: 0,
  },

  // Text
  textBase: {
    ...Typography.button,
    textAlign: 'center',
  },
  textSm: {
    fontSize: 12,
    fontWeight: '700',
  },
  textMd: {
    fontSize: 14,
    fontWeight: '700',
  },
  textLg: {
    fontSize: 15,
    fontWeight: '800',
  },
  textPrimary: {
    color: '#FFFFFF',
  },
  textSecondary: {
    color: Palette.chocolateBrown,
    fontWeight: '700',
  },
  textGold: {
    color: Palette.brandCharcoal,
    fontWeight: '800',
  },
  textOutline: {
    color: Palette.primaryRed,
    fontWeight: '700',
  },
  textDestructive: {
    color: Palette.primaryRed,
    fontWeight: '700',
  },
  textGhost: {
    color: Palette.primaryRed,
    fontWeight: '700',
  },
});
