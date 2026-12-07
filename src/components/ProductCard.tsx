import React from 'react';
import {
  StyleSheet,
  Text,
  View,
  Image,
  GestureResponderEvent,
  StyleProp,
  ViewStyle,
} from 'react-native';
import { Palette, Radius, Typography, Spacing } from '../theme';
import { Colors } from '../constants/colors';
import { Product } from '../types/catalog';
import { getProductImage } from '../constants/images';
import { AYCard, AYBadge, AYButton } from './ui';

export const getCulinaryBadge = (
  product: Product
): { label: string; icon: string } | null => {
  const name = product.name.toLowerCase();
  const desc = product.description.toLowerCase();
  if (
    name.includes('tikka') ||
    name.includes('sweet chili') ||
    name.includes('chili') ||
    desc.includes('spicy')
  ) {
    return { label: 'Spicy', icon: '🌶️' };
  }
  if (name.includes('veggie') || name.includes('margherita')) {
    return { label: 'Vegetarian', icon: '🌱' };
  }
  if (product.categorySlug === 'icecream') {
    return { label: 'Real Dairy', icon: '🍨' };
  }
  return null;
};

export interface ProductCardProps {
  product: Product;
  onPress: (product: Product) => void;
  onPressCustomize: (product: Product) => void;
  variant?: 'grid' | 'row';
  style?: StyleProp<ViewStyle>;
}

export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  onPress,
  onPressCustomize,
  variant = 'grid',
  style,
}) => {
  const isAvailable = product.isAvailable;
  const isRow = variant === 'row';
  const hasCustomizations =
    (product.sizes && product.sizes.length > 0) ||
    (product.customizationGroups && product.customizationGroups.length > 0);

  const formattedPrice = `₦${product.basePrice.toLocaleString()}`;
  const foodImage = getProductImage(product);
  const culinaryBadge = getCulinaryBadge(product);

  const handleCardPress = () => {
    onPress(product);
  };

  const handleActionPress = (e?: GestureResponderEvent) => {
    e?.stopPropagation?.();
    if (isAvailable) {
      onPressCustomize(product);
    }
  };

  return (
    <AYCard
      style={[
        styles.card,
        isRow ? styles.cardRow : styles.cardGrid,
        !isAvailable && styles.cardUnavailable,
        style,
      ]}
      onPress={handleCardPress}
      activeOpacity={0.88}
      testID={`product-card-${product.id}`}
      accessible={true}
      accessibilityRole="button"
      accessibilityLabel={`${product.name}, ${formattedPrice}, ${isAvailable ? 'In stock' : 'Out of stock'}${culinaryBadge ? `, ${culinaryBadge.label}` : ''}. Tap to view details.`}
      accessibilityHint="Opens product details"
    >
      <View style={isRow ? styles.cardHeaderRow : styles.cardHeaderGrid}>
        {/* 4:3 Appetizing Food Imagery (Grid) or 88x88 Thumbnail (Row) */}
        <View style={isRow ? styles.imageContainerRow : styles.imageContainerGrid}>
          <Image
            source={foodImage}
            style={[styles.productImage, !isAvailable && styles.productImageUnavailable]}
            resizeMode="cover"
          />
          {!isAvailable && (
            <View style={styles.unavailableImageOverlay}>
              <Text style={styles.unavailableImageText}>Unavailable</Text>
            </View>
          )}
          {culinaryBadge && isAvailable && (
            <AYBadge
              label={culinaryBadge.label}
              icon={culinaryBadge.icon}
              variant="culinary"
              style={styles.culinaryBadge}
            />
          )}
        </View>

        {/* Content Hierarchy */}
        <View style={isRow ? styles.headerInfoRow : styles.headerInfoGrid}>
          {/* Title and Stock Status Row */}
          <View style={styles.titleContainer}>
            <Text
              style={[
                styles.productName,
                isRow ? styles.productNameRow : styles.productNameGrid,
                !isAvailable && styles.productNameUnavailable,
              ]}
              numberOfLines={2}
              ellipsizeMode="tail"
            >
              {product.name}
            </Text>
            <View style={styles.stockRow}>
              <AYBadge
                label={isAvailable ? 'In Stock' : 'Out of Stock'}
                variant={isAvailable ? 'stock' : 'outOfStock'}
                style={isAvailable ? styles.badgeInStock : styles.badgeOutOfStock}
                textStyle={isAvailable ? styles.badgeInStockText : styles.badgeOutOfStockText}
              />
            </View>
          </View>

          {/* Product Description */}
          <Text style={styles.description} numberOfLines={1} ellipsizeMode="tail">
            {product.description}
          </Text>

          {/* Pricing & Differentiated CTA Footer */}
          <View style={styles.cardFooter}>
            <View style={isRow ? styles.priceContainerRow : styles.priceContainerGrid}>
              {hasCustomizations && (
                <Text style={styles.priceLabel}>From</Text>
              )}
              <Text style={styles.priceValue}>
                {formattedPrice}
              </Text>
            </View>

            <AYButton
              title={
                !isAvailable
                  ? 'Unavailable'
                  : hasCustomizations
                  ? 'Customize'
                  : '+ Add'
              }
              variant={hasCustomizations ? 'primary' : 'gold'}
              size="sm"
              onPress={handleActionPress}
              disabled={!isAvailable}
              accessibilityLabel={
                !isAvailable
                  ? `${product.name} is unavailable`
                  : hasCustomizations
                  ? `Customize ${product.name}, starts from ${formattedPrice}`
                  : `Add ${product.name} to cart, ${formattedPrice}`
              }
              accessibilityHint={
                hasCustomizations
                  ? 'Opens customization options'
                  : 'Adds one item to your cart'
              }
              style={[
                styles.actionButton,
                !isAvailable && styles.actionButtonDisabled,
                hasCustomizations ? styles.actionButtonCustomize : styles.actionButtonAdd,
              ]}
              textStyle={[
                styles.actionButtonText,
                !hasCustomizations && isAvailable && styles.actionButtonTextAdd,
              ]}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            />
          </View>
        </View>
      </View>
    </AYCard>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: Palette.cardWarmIvory,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    overflow: 'hidden',
  },
  cardGrid: {
    padding: 0,
    flex: 1,
    shadowOpacity: 0,
    elevation: 0,
  },
  cardRow: {
    padding: 12,
    marginBottom: Spacing.md,
  },
  cardUnavailable: {
    opacity: 0.65,
  },
  cardHeaderGrid: {
    flexDirection: 'column',
    flex: 1,
    justifyContent: 'space-between',
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  imageContainerGrid: {
    width: '100%',
    aspectRatio: 4 / 3,
    backgroundColor: Palette.surfaceContainer,
    overflow: 'hidden',
    position: 'relative',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(211, 195, 192, 0.5)',
  },
  imageContainerRow: {
    width: 88,
    height: 88,
    borderRadius: Radius.md,
    overflow: 'hidden',
    backgroundColor: Palette.surfaceContainer,
    marginRight: 12,
    position: 'relative',
    borderWidth: 1,
    borderColor: 'rgba(62, 39, 35, 0.06)',
    alignSelf: 'flex-start',
  },
  productImage: {
    width: '100%',
    height: '100%',
  },
  productImageUnavailable: {
    opacity: 0.6,
  },
  unavailableImageOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(31, 31, 31, 0.52)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 4,
  },
  unavailableImageText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  culinaryBadge: {
    position: 'absolute',
    bottom: 6,
    left: 6,
  },
  headerInfoGrid: {
    flex: 1,
    padding: Spacing.sm + 2, // 10dp padding optimizes 158dp width on 360dp viewports
    justifyContent: 'space-between',
    minWidth: 0,
  },
  headerInfoRow: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'space-between',
    minHeight: 88,
  },
  titleContainer: {
    marginBottom: 3,
  },
  productName: {
    ...Typography.productName,
    color: Palette.chocolateBrown,
  },
  productNameGrid: {
    fontSize: 13.5,
    fontWeight: '700',
    lineHeight: 17.5,
    marginBottom: 3,
  },
  productNameRow: {
    fontSize: 15,
    fontWeight: '800',
    lineHeight: 19,
    marginBottom: 2,
  },
  productNameUnavailable: {
    color: Palette.textSecondary,
  },
  stockRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 2,
  },
  badgeInStock: {
    backgroundColor: Palette.statusSuccessBg,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: Radius.xs,
  },
  badgeInStockText: {
    fontSize: 9,
    fontWeight: '700',
    color: Palette.statusSuccess,
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  badgeOutOfStock: {
    backgroundColor: Palette.primaryRedSoft,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: Radius.xs,
  },
  badgeOutOfStockText: {
    fontSize: 9,
    fontWeight: '700',
    color: Palette.primaryRed,
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  description: {
    ...Typography.body,
    fontSize: 11,
    lineHeight: 15,
    color: Palette.textSecondary,
    marginBottom: Spacing.sm,
  },
  cardFooter: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 'auto',
    minHeight: 36,
    rowGap: Spacing.xs + 2,
    columnGap: Spacing.xs,
  },
  priceContainerGrid: {
    flexDirection: 'column',
    alignItems: 'flex-start',
    justifyContent: 'center',
    flexShrink: 0,
    maxWidth: '100%',
  },
  priceContainerRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
    flexShrink: 0,
    maxWidth: '100%',
  },
  priceLabel: {
    fontSize: 9.5,
    lineHeight: 11,
    color: Palette.textMuted,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  priceValue: {
    ...Typography.pricePrimary,
    color: Palette.chocolateBrown,
    fontWeight: '700',
    fontSize: 13.5,
    lineHeight: 17,
  },
  actionButton: {
    paddingHorizontal: 9,
    paddingVertical: 8,
    minHeight: 38, // minHeight: 36 legacy baseline + 12dp hitSlop = 50dp accessible target
    maxWidth: '100%',
    flexShrink: 1,
    borderRadius: Radius.smTight,
    justifyContent: 'center',
    alignItems: 'center',
  },
  actionButtonCustomize: {
    backgroundColor: Palette.primaryRed,
    shadowOpacity: 0,
    elevation: 0,
  },
  actionButtonAdd: {
    backgroundColor: Palette.goldenOrange,
    shadowOpacity: 0,
    elevation: 0,
  },
  actionButtonDisabled: {
    backgroundColor: Palette.surfaceContainerHigh,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    shadowOpacity: 0,
    elevation: 0,
  },
  actionButtonText: {
    ...Typography.button,
    fontSize: 11.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  actionButtonTextAdd: {
    color: Colors.charcoal,
    fontWeight: '800',
  },
});
