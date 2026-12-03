/**
 * AY Pizza — Reusable Modal Close Button Component (Phase 2 Standard)
 * 
 * Standardizes close-button touch targets (>= 44x44dp) and visible visual surfaces
 * (36x36dp) across modal, sheet, and drawer experiences.
 * 
 * Supports three authoritative variants:
 * 1. 'neutral':   Subtle chocolate tint on warm light/cream modal headers.
 * 2. 'overImage': Translucent dark overlay with crisp white icon for hero food photography.
 * 3. 'light':     Light translucent surface with crisp white icon for dark sheets.
 */

import React from 'react';
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  TouchableOpacityProps,
  View,
  ViewStyle,
  StyleProp,
} from 'react-native';
import { Palette, Radius, LayoutMetrics } from '../../theme';

export type AYModalCloseButtonVariant = 'neutral' | 'overImage' | 'light';

export interface AYModalCloseButtonProps extends Omit<TouchableOpacityProps, 'style'> {
  onPress: () => void;
  variant?: AYModalCloseButtonVariant;
  accessibilityLabel?: string;
  testID?: string;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

export const AYModalCloseButton: React.FC<AYModalCloseButtonProps> = ({
  onPress,
  variant = 'neutral',
  accessibilityLabel = 'Close modal',
  testID = 'modal-close-btn',
  disabled = false,
  style,
  ...restProps
}) => {
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.75}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      testID={testID}
      hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
      style={[styles.touchTarget, style]}
      {...restProps}
    >
      <View
        style={[
          styles.surface,
          variant === 'neutral' && styles.surfaceNeutral,
          variant === 'overImage' && styles.surfaceOverImage,
          variant === 'light' && styles.surfaceLight,
          disabled && styles.surfaceDisabled,
        ]}
      >
        <Text
          style={[
            styles.icon,
            variant === 'neutral' && styles.iconNeutral,
            variant === 'overImage' && styles.iconOverImage,
            variant === 'light' && styles.iconLight,
            disabled && styles.iconDisabled,
          ]}
        >
          ✕
        </Text>
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  touchTarget: {
    minWidth: LayoutMetrics.minTouchTarget, // 44dp
    minHeight: LayoutMetrics.minTouchTarget, // 44dp
    justifyContent: 'center',
    alignItems: 'center',
  },
  surface: {
    width: 36,
    height: 36,
    borderRadius: Radius.pill,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
  },
  surfaceNeutral: {
    backgroundColor: 'rgba(62, 39, 35, 0.08)',
    borderColor: 'rgba(62, 39, 35, 0.12)',
  },
  surfaceOverImage: {
    backgroundColor: 'rgba(31, 31, 31, 0.70)',
    borderColor: 'rgba(255, 255, 255, 0.20)',
  },
  surfaceLight: {
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    borderColor: 'rgba(255, 255, 255, 0.25)',
  },
  surfaceDisabled: {
    opacity: 0.5,
  },
  icon: {
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
    includeFontPadding: false,
  },
  iconNeutral: {
    color: Palette.chocolateBrown, // #3E2723
  },
  iconOverImage: {
    color: '#FFFFFF',
  },
  iconLight: {
    color: '#FFFFFF',
  },
  iconDisabled: {
    opacity: 0.6,
  },
});
