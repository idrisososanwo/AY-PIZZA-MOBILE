import React from 'react';
import { Image, ImageSourcePropType, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { Palette, Radius, Spacing, Typography } from '../../theme';

export interface HalfHalfSplitPreviewProps {
  primaryName: string;
  primaryImage: ImageSourcePropType;
  secondaryName?: string | null;
  secondaryImage?: ImageSourcePropType | null;
  surchargeAmount?: number;
  sizeLabel?: string;
  variant?: 'lg' | 'thumb';
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Shared rectangular 2-pane Half & Half visual split component aligned with Stitch design references:
 * - 'lg': 2-column food split card with #3E2723 summary bar & tabular Naira surcharge pill
 * - 'thumb': 64x64 dual-half thumbnail for Cart, Order Details, and Receipt item rows
 */
export const HalfHalfSplitPreview: React.FC<HalfHalfSplitPreviewProps> = ({
  primaryName,
  primaryImage,
  secondaryName,
  secondaryImage,
  surchargeAmount,
  sizeLabel,
  variant = 'lg',
  style,
  testID = 'half-half-split-preview',
}) => {
  const hasSecondary = Boolean(secondaryName && secondaryImage);

  if (variant === 'thumb') {
    return (
      <View
        style={[styles.thumbContainer, style]}
        accessible={true}
        accessibilityRole="image"
        accessibilityLabel={
          hasSecondary
            ? `Half and Half pizza: ${primaryName} and ${secondaryName}`
            : primaryName
        }
        testID={testID}
      >
        <View style={styles.thumbPaneLeft}>
          <Image source={primaryImage} style={styles.paneImage} resizeMode="cover" />
        </View>
        <View style={styles.thumbDivider} />
        <View style={styles.thumbPaneRight}>
          {hasSecondary && secondaryImage ? (
            <Image source={secondaryImage} style={styles.paneImage} resizeMode="cover" />
          ) : (
            <View style={styles.thumbPlaceholder}>
              <Text style={styles.thumbPlaceholderText}>+</Text>
            </View>
          )}
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.lgCard, style]} testID={testID}>
      <View style={styles.lgSplitRow}>
        <View style={styles.lgPane}>
          <Image source={primaryImage} style={styles.paneImage} resizeMode="cover" />
          <View style={styles.halfTag}>
            <Text style={styles.halfTagText} numberOfLines={1}>
              LEFT HALF
            </Text>
          </View>
        </View>

        <View style={styles.lgDivider} />

        <View style={styles.lgPane}>
          {hasSecondary && secondaryImage ? (
            <Image source={secondaryImage} style={styles.paneImage} resizeMode="cover" />
          ) : (
            <View style={styles.lgEmptyRight}>
              <Text style={styles.lgEmptyPrompt}>Select 2nd Half</Text>
            </View>
          )}
          <View style={[styles.halfTag, styles.halfTagRight]}>
            <Text style={styles.halfTagText} numberOfLines={1}>
              RIGHT HALF
            </Text>
          </View>
        </View>
      </View>

      <View style={styles.lgSummaryBar}>
        <View style={styles.lgSummaryCopy}>
          <Text style={styles.lgSummaryTitle} numberOfLines={1} ellipsizeMode="tail">
            {hasSecondary ? `${primaryName} + ${secondaryName}` : `${primaryName} + Choose Half`}
          </Text>
          {sizeLabel ? (
            <Text style={styles.lgSummaryMeta} numberOfLines={1}>
              {sizeLabel} Half & Half
            </Text>
          ) : null}
        </View>
        {typeof surchargeAmount === 'number' && surchargeAmount > 0 ? (
          <View style={styles.surchargePill}>
            <Text style={styles.surchargePillText}>
              +₦{surchargeAmount.toLocaleString()}
            </Text>
          </View>
        ) : null}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  thumbContainer: {
    width: 64,
    height: 64,
    borderRadius: Radius.md,
    overflow: 'hidden',
    flexDirection: 'row',
    backgroundColor: Palette.surfaceContainer,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
  },
  thumbPaneLeft: {
    flex: 1,
    height: '100%',
  },
  thumbPaneRight: {
    flex: 1,
    height: '100%',
  },
  thumbDivider: {
    width: 1.5,
    backgroundColor: Palette.cardWarmIvory,
  },
  thumbPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.surfaceContainer,
  },
  thumbPlaceholderText: {
    fontSize: 16,
    fontWeight: '700',
    color: Palette.textMuted,
  },
  lgCard: {
    borderRadius: Radius.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    backgroundColor: Palette.cardWarmIvory,
  },
  lgSplitRow: {
    flexDirection: 'row',
    height: 136,
  },
  lgPane: {
    flex: 1,
    position: 'relative',
    backgroundColor: Palette.surfaceContainer,
  },
  lgDivider: {
    width: 2,
    backgroundColor: Palette.cardWarmIvory,
  },
  paneImage: {
    width: '100%',
    height: '100%',
  },
  lgEmptyRight: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.sm,
    backgroundColor: Palette.surfaceContainer,
  },
  lgEmptyPrompt: {
    ...Typography.labelMd,
    color: Palette.textSecondary,
    textAlign: 'center',
  },
  halfTag: {
    position: 'absolute',
    top: Spacing.sm,
    left: Spacing.sm,
    backgroundColor: 'rgba(31, 31, 31, 0.72)',
    paddingHorizontal: Spacing.sm,
    paddingVertical: 3,
    borderRadius: Radius.xs,
  },
  halfTagRight: {
    left: undefined,
    right: Spacing.sm,
  },
  halfTagText: {
    ...Typography.labelSm,
    color: Palette.textLight,
    fontSize: 9,
  },
  lgSummaryBar: {
    backgroundColor: Palette.chocolateBrown,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm + 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  lgSummaryCopy: {
    flex: 1,
    minWidth: 0,
  },
  lgSummaryTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: Palette.warmCream,
  },
  lgSummaryMeta: {
    fontSize: 11,
    color: Palette.hairlineWarm,
    marginTop: 1,
  },
  surchargePill: {
    backgroundColor: Palette.goldenOrange,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: Radius.xs,
    flexShrink: 0,
  },
  surchargePillText: {
    ...Typography.monoSm,
    fontWeight: '800',
    color: Palette.brandCharcoal,
  },
});
