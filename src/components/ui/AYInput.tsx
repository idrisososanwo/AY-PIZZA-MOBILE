import React, { useState } from 'react';
import {
  StyleSheet,
  View,
  TextInput,
  TextInputProps,
  Text,
  TouchableOpacity,
  ViewStyle,
  StyleProp,
  NativeSyntheticEvent,
  TargetedEvent,
} from 'react-native';
import { Palette, Radius, Spacing, Typography, LayoutMetrics } from '../../theme';

export interface AYInputProps extends TextInputProps {
  label?: string;
  error?: string;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  containerStyle?: StyleProp<ViewStyle>;
  inputRef?: React.Ref<any>;
  onClear?: () => void;
}

export const AYInput: React.FC<AYInputProps> = ({
  label,
  error,
  leftIcon,
  rightIcon,
  containerStyle,
  inputRef,
  onClear,
  value,
  style,
  onFocus,
  onBlur,
  ...restProps
}) => {
  const [isFocused, setIsFocused] = useState(false);
  const { onFocus: _ignoredFocus, onBlur: _ignoredBlur, ...rest } = restProps as any;

  const handleFocus = (e: NativeSyntheticEvent<TargetedEvent>) => {
    setIsFocused(true);
    if (onFocus) {
      onFocus(e);
    }
  };

  const handleBlur = (e: NativeSyntheticEvent<TargetedEvent>) => {
    setIsFocused(false);
    if (onBlur) {
      onBlur(e);
    }
  };

  return (
    <View style={[styles.wrapper, containerStyle]}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <View
        style={[
          styles.inputContainer,
          isFocused && styles.inputFocused,
          Boolean(error) && styles.inputError,
        ]}
      >
        {leftIcon ? <View style={styles.iconLeft}>{leftIcon}</View> : null}
        <TextInput
          ref={inputRef}
          placeholderTextColor={Palette.textSecondary}
          selectionColor={Palette.primaryRed}
          returnKeyType="done"
          {...rest}
          style={[styles.input, style]}
          value={value}
          onFocus={handleFocus}
          onBlur={handleBlur}
          accessible={rest.accessible ?? true}
          accessibilityLabel={
            rest.accessibilityLabel || label || rest.placeholder || 'Text input'
          }
          accessibilityHint={
            rest.accessibilityHint || (error ? `Error: ${error}` : undefined)
          }
        />
        {value && onClear ? (
          <TouchableOpacity
            onPress={onClear}
            style={styles.clearBtn}
            accessible={true}
            accessibilityRole="button"
            accessibilityLabel="Clear input"
            accessibilityHint="Clears current input text"
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Text style={styles.clearText}>✕</Text>
          </TouchableOpacity>
        ) : null}
        {rightIcon ? <View style={styles.iconRight}>{rightIcon}</View> : null}
      </View>
      {error ? (
        <Text style={styles.errorText} accessible={true} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    marginBottom: Spacing.sm,
  },
  label: {
    ...Typography.caption,
    fontWeight: '700',
    color: Palette.textPrimary,
    marginBottom: Spacing.xs,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.cardWhite,
    borderRadius: Radius.md,
    borderWidth: 1.5,
    borderColor: Palette.borderLight,
    paddingHorizontal: Spacing.md,
    minHeight: LayoutMetrics.minTouchTarget,
  },
  inputFocused: {
    borderColor: Palette.primaryRed,
    backgroundColor: '#FFFFFF',
  },
  inputError: {
    borderColor: Palette.statusDanger,
  },
  input: {
    flex: 1,
    fontSize: 14,
    color: Palette.textPrimary,
    paddingVertical: Spacing.sm,
  },
  iconLeft: {
    marginRight: Spacing.sm,
  },
  iconRight: {
    marginLeft: Spacing.sm,
  },
  clearBtn: {
    minHeight: LayoutMetrics.minTouchTarget, // 44dp visible touch target
    minWidth: LayoutMetrics.minTouchTarget,  // 44dp visible touch target
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.xs,
  },
  clearText: {
    fontSize: 14,
    color: Palette.textMuted,
  },
  errorText: {
    ...Typography.caption,
    color: Palette.statusDanger,
    marginTop: 3,
  },
});

