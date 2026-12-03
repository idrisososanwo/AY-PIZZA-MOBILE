import React from 'react';
import { StyleSheet, Text, View, ViewStyle, TextStyle, StyleProp } from 'react-native';
import { Palette, Radius, Spacing, Typography } from '../../theme';

export type AYBadgeVariant = 'stock' | 'outOfStock' | 'culinary' | 'promo' | 'neutral';

export interface AYBadgeProps {
  label: string;
  icon?: string;
  variant?: AYBadgeVariant;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  testID?: string;
  accessible?: boolean;
  accessibilityLabel?: string;
}

export const AYBadge: React.FC<AYBadgeProps> = ({
  label,
  icon,
  variant = 'neutral',
  style,
  textStyle,
  testID,
  accessible = false,
  accessibilityLabel,
}) => {
  const getContainerStyle = (): ViewStyle[] => {
    const list: ViewStyle[] = [styles.badge];
    switch (variant) {
      case 'stock':
        list.push(styles.variantStock);
        break;
      case 'outOfStock':
        list.push(styles.variantOutOfStock);
        break;
      case 'culinary':
        list.push(styles.variantCulinary);
        break;
      case 'promo':
        list.push(styles.variantPromo);
        break;
      case 'neutral':
      default:
        list.push(styles.variantNeutral);
        break;
    }
    return list;
  };

  const getTextStyle = (): TextStyle[] => {
    const list: TextStyle[] = [styles.text];
    switch (variant) {
      case 'stock':
        list.push(styles.textStock);
        break;
      case 'outOfStock':
        list.push(styles.textOutOfStock);
        break;
      case 'culinary':
        list.push(styles.textCulinary);
        break;
      case 'promo':
        list.push(styles.textPromo);
        break;
      case 'neutral':
      default:
        list.push(styles.textNeutral);
        break;
    }
    return list;
  };

  return (
    <View
      style={[getContainerStyle(), style]}
      testID={testID}
      accessible={accessible}
      accessibilityRole="text"
      accessibilityLabel={accessibilityLabel || (icon ? `${label}` : label)}
    >
      <Text style={[getTextStyle(), textStyle]}>
        {icon ? `${icon} ` : ''}
        {label}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.sm,
    paddingVertical: 3,
    borderRadius: Radius.xs,
  },
  text: {
    ...Typography.badge,
    fontSize: 10,
    textTransform: 'uppercase',
  },

  // Stock (Green)
  variantStock: {
    backgroundColor: Palette.statusSuccessBg,
  },
  textStock: {
    color: Palette.statusSuccess,
  },

  // Out of Stock (Red)
  variantOutOfStock: {
    backgroundColor: Palette.statusDangerBg,
  },
  textOutOfStock: {
    color: Palette.statusDanger,
  },

  // Culinary (Dark Frosted Glass on Image)
  variantCulinary: {
    backgroundColor: 'rgba(31, 31, 31, 0.86)',
    borderRadius: Radius.sm,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  textCulinary: {
    color: Palette.warmCream,
    fontWeight: '800',
    fontSize: 9,
    textTransform: 'none',
  },

  // Promo / Gold
  variantPromo: {
    backgroundColor: 'rgba(245, 158, 11, 0.15)',
    borderRadius: Radius.sm,
  },
  textPromo: {
    color: '#996500',
  },

  // Neutral
  variantNeutral: {
    backgroundColor: Palette.surfaceCream,
  },
  textNeutral: {
    color: Palette.chocolateBrown,
  },
});
