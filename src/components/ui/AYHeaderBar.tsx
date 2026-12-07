import React from 'react';
import { StyleProp, StyleSheet, Text, TouchableOpacity, View, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ComponentMetrics, Palette, Radius, Spacing, Typography } from '../../theme';
import { AYIcon, AYIconName } from './AYIcon';

export interface AYHeaderBarProps {
  title: string;
  eyebrow?: string;
  onBack?: () => void;
  backIcon?: Extract<AYIconName, 'arrow_back' | 'close'>;
  backAccessibilityLabel?: string;
  rightSlot?: React.ReactNode;
  includeSafeTop?: boolean;
  centerTitle?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Standardized contextual header aligned with Stitch batches:
 * - Warm ivory card surface (#FFFBF2) + crisp #D3C3C0 bottom hairline
 * - 44dp bordered Back/Close trigger using AYIcon
 * - Uppercase eyebrow + PlayfairDisplay-SemiBold title stack
 */
export const AYHeaderBar: React.FC<AYHeaderBarProps> = ({
  title,
  eyebrow,
  onBack,
  backIcon = 'arrow_back',
  backAccessibilityLabel = 'Go back',
  rightSlot,
  includeSafeTop = false,
  centerTitle = false,
  style,
  testID,
}) => {
  const insets = useSafeAreaInsets();
  const topPadding = includeSafeTop ? Math.max(insets.top, Spacing.sm) : Spacing.sm;

  return (
    <View
      style={[
        styles.container,
        { paddingTop: topPadding },
        style,
      ]}
      testID={testID}
    >
      <View style={styles.leftSlot}>
        {onBack ? (
          <TouchableOpacity
            style={styles.backButton}
            onPress={onBack}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={backAccessibilityLabel}
            hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
            testID={testID ? `${testID}-back-btn` : 'header-back-btn'}
          >
            <AYIcon
              name={backIcon}
              size={20}
              color={Palette.chocolateBrown}
            />
          </TouchableOpacity>
        ) : null}
      </View>

      <View style={[styles.titleBlock, centerTitle && styles.titleBlockCentered]}>
        {eyebrow ? (
          <Text style={styles.eyebrow} numberOfLines={1} ellipsizeMode="tail">
            {eyebrow}
          </Text>
        ) : null}
        <Text
          style={[styles.title, centerTitle && styles.titleCentered]}
          numberOfLines={1}
          ellipsizeMode="tail"
        >
          {title}
        </Text>
      </View>

      <View style={styles.rightSlot}>
        {rightSlot ? rightSlot : <View style={styles.rightSpacer} />}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Palette.cardWarmIvory,
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.sm + 2,
    minHeight: ComponentMetrics.headerBarHeight,
    borderBottomWidth: 1,
    borderBottomColor: Palette.hairlineWarm,
    gap: Spacing.sm,
  },
  leftSlot: {
    minWidth: ComponentMetrics.minTouchTarget,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  backButton: {
    width: ComponentMetrics.minTouchTarget,
    height: ComponentMetrics.minTouchTarget,
    borderRadius: Radius.md,
    backgroundColor: Palette.surfaceContainer,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleBlock: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
  },
  titleBlockCentered: {
    alignItems: 'center',
  },
  eyebrow: {
    ...Typography.labelSm,
    color: Palette.primaryRed,
    marginBottom: 1,
  },
  title: {
    ...Typography.headlineMd,
    color: Palette.chocolateBrown,
  },
  titleCentered: {
    textAlign: 'center',
  },
  rightSlot: {
    minWidth: ComponentMetrics.minTouchTarget,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  rightSpacer: {
    width: ComponentMetrics.minTouchTarget,
  },
});
