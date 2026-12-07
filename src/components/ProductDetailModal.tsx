import React from 'react';
import { StyleSheet, Text, View, Modal, ScrollView, TouchableOpacity, Image } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Product } from '../types/catalog';
import { Brand } from '../constants/brand';
import { Palette, Radius, Shadows, Typography, Spacing } from '../theme';
import { getProductImage } from '../constants/images';
import { AYBadge } from './ui/AYBadge';
import { AYIcon } from './ui/AYIcon';
import { AYModalCloseButton } from './common/AYModalCloseButton';

interface ProductDetailModalProps {
  product: Product | null;
  visible: boolean;
  onClose: () => void;
  onCustomize: (product: Product) => void;
}

export const ProductDetailModal: React.FC<ProductDetailModalProps> = ({
  product,
  visible,
  onClose,
  onCustomize,
}) => {
  const insets = useSafeAreaInsets();
  if (!product) return null;

  const hasCustomizations =
    (product.sizes && product.sizes.length > 0) ||
    (product.customizationGroups && product.customizationGroups.length > 0);

  const foodImage = getProductImage(product);

  return (
    <Modal visible={visible} animationType="slide" transparent={true} onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <View style={[styles.modalContent, { paddingBottom: Math.max(insets.bottom, 20) }]}>
          {/* Subtle Sheet Grab Handle */}
          <View style={styles.sheetHandleBar} />

          {/* Hero Image with Close Button Overlay & Stitch Framing */}
          <View style={styles.imageHeroContainer}>
            <Image source={foodImage} style={styles.imageHero} resizeMode="cover" />
            <AYModalCloseButton
              onPress={onClose}
              variant="overImage"
              accessibilityRole="button"
              accessibilityLabel="Close product details modal"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              testID="product-detail-close-btn"
              style={styles.closeButton}
            />

            <View style={styles.categoryBadgeContainer}>
              <AYBadge
                label={product.categorySlug.toUpperCase()}
                variant="culinary"
              />
            </View>

            <View style={styles.freshBadgeContainer}>
              <AYBadge
                label={product.isAvailable ? 'Available' : 'Out of Stock'}
                variant={product.isAvailable ? 'promo' : 'outOfStock'}
              />
            </View>
          </View>

          <ScrollView style={styles.scrollBody} showsVerticalScrollIndicator={false}>
            {/* Title & Price Header */}
            <View style={styles.titlePriceRow}>
              <View style={styles.titleColumn}>
                <Text style={styles.categorySubtitle}>
                  AY Campus Gourmet • {product.categorySlug}
                </Text>
                <Text style={styles.productTitle}>{product.name}</Text>
              </View>
              <View style={styles.priceColumn}>
                <Text style={styles.pricePrefix}>
                  {hasCustomizations ? 'Starting at' : 'Price'}
                </Text>
                <Text style={styles.priceValue}>₦{product.basePrice.toLocaleString()}</Text>
              </View>
            </View>

            {/* Description */}
            <Text style={styles.descriptionText}>{product.description}</Text>

            {/* Sizes Preview */}
            {product.sizes && product.sizes.length > 0 && (
              <View style={styles.sectionContainer}>
                <View style={styles.sectionHeaderRow}>
                  <Text style={styles.sectionTitle}>Available Sizes</Text>
                  <Text style={styles.sectionHint}>Select size during customisation</Text>
                </View>
                <View style={styles.chipsContainer}>
                  {product.sizes.map((s) => (
                    <View key={s.id} style={styles.sizeChip}>
                      <Text style={styles.sizeChipName}>{s.name}</Text>
                      {s.sizeMultiplierPrice > 0 ? (
                        <Text style={styles.sizeChipPrice}>
                          +₦{s.sizeMultiplierPrice.toLocaleString()}
                        </Text>
                      ) : (
                        <Text style={styles.sizeChipBase}>Standard</Text>
                      )}
                    </View>
                  ))}
                </View>
              </View>
            )}

            {/* Verified Preparation & Campus Note (Zero Allergen Placeholders) */}
            <View style={styles.locationNote}>
              <View style={styles.locationNoteIconCircle}>
                <AYIcon name="local_pizza" size={18} color={Palette.primaryRed} />
              </View>
              <View style={styles.locationNoteContent}>
                <Text style={styles.locationNoteHeading}>Made to Order at UNILAG</Text>
                <Text style={styles.locationNoteText}>
                  Freshly prepared at AY Pizza, {Brand.location.address}. Rapid delivery to campus hostels and faculty offices.
                </Text>
              </View>
            </View>
          </ScrollView>

          {/* Action Footer */}
          <View style={styles.modalFooter}>
            <TouchableOpacity
              style={[styles.ctaButton, !product.isAvailable && styles.ctaButtonDisabled]}
              onPress={() => {
                onClose();
                onCustomize(product);
              }}
              disabled={!product.isAvailable}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel={
                !product.isAvailable
                  ? 'Product out of stock'
                  : hasCustomizations
                    ? `Configure and customize ${product.name}`
                    : `Add ${product.name} to order for ₦${product.basePrice.toLocaleString()}`
              }
            >
              <AYIcon
                name={hasCustomizations ? 'tune' : 'shopping_bag'}
                size={18}
                color="#FFFFFF"
              />
              <Text style={styles.ctaButtonText}>
                {!product.isAvailable
                  ? 'Currently Out of Stock'
                  : hasCustomizations
                    ? 'Configure & Customize'
                    : `Add to Order • ₦${product.basePrice.toLocaleString()}`}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(31, 31, 31, 0.72)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: Palette.canvasCream,
    borderTopLeftRadius: Radius.xxl,
    borderTopRightRadius: Radius.xxl,
    maxHeight: '92%',
    paddingBottom: Spacing.xl,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    ...Shadows.modal,
  },
  sheetHandleBar: {
    width: 40,
    height: 4,
    borderRadius: Radius.xs,
    backgroundColor: 'rgba(62, 39, 35, 0.22)',
    alignSelf: 'center',
    marginTop: Spacing.sm,
    marginBottom: Spacing.xs,
  },
  imageHeroContainer: {
    width: '100%',
    height: 220,
    position: 'relative',
    backgroundColor: Palette.surfaceContainer,
    borderBottomWidth: 1,
    borderBottomColor: Palette.hairlineWarm,
  },
  imageHero: {
    width: '100%',
    height: '100%',
  },
  closeButton: {
    position: 'absolute',
    top: 10,
    right: 10,
    zIndex: 10,
    ...Shadows.subtle,
  },
  categoryBadgeContainer: {
    position: 'absolute',
    bottom: 12,
    left: 14,
  },
  freshBadgeContainer: {
    position: 'absolute',
    top: 14,
    left: 14,
  },
  scrollBody: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.lg,
  },
  titlePriceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: Spacing.md,
  },
  titleColumn: {
    flex: 1,
    minWidth: 0,
    marginRight: Spacing.md,
  },
  productTitle: {
    ...Typography.headlineMd,
    color: Palette.brandCharcoal,
    fontSize: 22,
    lineHeight: 28,
  },
  categorySubtitle: {
    ...Typography.labelSm,
    color: Palette.primaryRed,
    letterSpacing: 0.6,
    marginBottom: 2,
  },
  priceColumn: {
    alignItems: 'flex-end',
    flexShrink: 0,
  },
  pricePrefix: {
    ...Typography.pricePrefix,
    color: Palette.textMuted,
    letterSpacing: 0.5,
  },
  priceValue: {
    ...Typography.priceLarge,
    fontSize: 21,
    fontWeight: '700',
    color: Palette.primaryRed,
  },
  descriptionText: {
    ...Typography.body,
    fontSize: 14,
    lineHeight: 21,
    color: Palette.textSecondary,
    marginBottom: Spacing.lg,
  },
  sectionContainer: {
    marginBottom: Spacing.lg,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.sm,
  },
  sectionTitle: {
    ...Typography.headlineMd,
    fontSize: 16,
    lineHeight: 22,
    color: Palette.chocolateBrown,
  },
  sectionHint: {
    fontSize: 11,
    fontWeight: '500',
    color: Palette.textMuted,
  },
  chipsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  sizeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.cardWarmIvory,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: Radius.button,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
  },
  sizeChipName: {
    fontSize: 13,
    fontWeight: '700',
    color: Palette.chocolateBrown,
    marginRight: 6,
  },
  sizeChipPrice: {
    ...Typography.monoSm,
    fontSize: 12,
    fontWeight: '700',
    color: Palette.primaryRed,
  },
  sizeChipBase: {
    fontSize: 11,
    fontWeight: '700',
    color: Palette.statusSuccess,
  },
  locationNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: Palette.cardWarmIvory,
    borderRadius: Radius.lg,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    marginBottom: Spacing.lg,
  },
  locationNoteIconCircle: {
    width: 34,
    height: 34,
    borderRadius: Radius.pill,
    backgroundColor: Palette.primaryRedSoft,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: Spacing.sm,
  },
  locationNoteContent: {
    flex: 1,
    minWidth: 0,
  },
  locationNoteHeading: {
    fontSize: 12.5,
    fontWeight: '700',
    color: Palette.chocolateBrown,
    marginBottom: 2,
  },
  locationNoteText: {
    fontSize: 12,
    color: Palette.textSecondary,
    lineHeight: 18,
  },
  modalFooter: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.sm,
    backgroundColor: Palette.cardWarmIvory,
    borderTopWidth: 1,
    borderTopColor: Palette.hairlineWarm,
  },
  ctaButton: {
    backgroundColor: Palette.primaryRed,
    borderRadius: Radius.button,
    minHeight: 52,
    paddingVertical: 14,
    flexDirection: 'row',
    gap: Spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
    ...Shadows.elevated,
  },
  ctaButtonDisabled: {
    backgroundColor: Palette.surfaceContainerHigh,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    elevation: 0,
    shadowOpacity: 0,
  },
  ctaButtonText: {
    ...Typography.button,
    fontVariant: ['tabular-nums'],
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.3,
  },
});
