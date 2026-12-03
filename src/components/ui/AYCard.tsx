import React from 'react';
import {
  StyleSheet,
  View,
  TouchableOpacity,
  ViewStyle,
  StyleProp,
  GestureResponderEvent,
  AccessibilityRole,
  AccessibilityState,
} from 'react-native';
import { Palette, Radius, Spacing, Shadows } from '../../theme';

export interface AYCardProps {
  children?: React.ReactNode;
  onPress?: (event: GestureResponderEvent) => void;
  style?: StyleProp<ViewStyle>;
  elevated?: boolean;
  bordered?: boolean;
  testID?: string;
  activeOpacity?: number;
  accessible?: boolean;
  accessibilityRole?: AccessibilityRole;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  accessibilityState?: AccessibilityState;
}

export const AYCard: React.FC<AYCardProps> = ({
  children,
  onPress,
  style,
  elevated = true,
  bordered = true,
  testID,
  activeOpacity = 0.88,
  accessible,
  accessibilityRole,
  accessibilityLabel,
  accessibilityHint,
  accessibilityState,
}) => {
  const cardStyle: ViewStyle[] = [
    styles.card,
    elevated && Shadows.card,
    bordered && styles.bordered,
  ];

  if (onPress) {
    return (
      <TouchableOpacity
        style={[cardStyle, style]}
        onPress={onPress}
        activeOpacity={activeOpacity}
        testID={testID}
        accessible={accessible ?? true}
        accessibilityRole={accessibilityRole ?? 'button'}
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={accessibilityHint}
        accessibilityState={accessibilityState}
      >
        {children}
      </TouchableOpacity>
    );
  }

  return (
    <View
      style={[cardStyle, style]}
      testID={testID}
      accessible={accessible ?? false}
      accessibilityLabel={accessibilityLabel}
    >
      {children}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: Palette.cardWhite,
    borderRadius: Radius.lg,
    padding: Spacing.md,
  },
  bordered: {
    borderWidth: 1,
    borderColor: Palette.borderSubtle,
  },
});

