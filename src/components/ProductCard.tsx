import React from 'react';
import { StyleSheet, Text, View, Image, GestureResponderEvent } from 'react-native';
import { Palette, Radius, Shadows, Typography, Spacing } from '../theme';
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
}

export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  onPress,
  onPressCustomize,
}) => {
  const isAvailable = product.isAvailable;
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
      style={[styles.card, !isAvailable && styles.cardUnavailable]}
      onPress={handleCardPress}
      activeOpacity={0.88}
      testID={`product-card-${product.id}`}
      accessible={true}
      accessibilityRole="button"
      accessibilityLabel={`${product.name}, ${formattedPrice}, ${isAvailable ? 'In stock' : 'Out of stock'}${culinaryBadge ? `, ${culinaryBadge.label}` : ''}. Tap to view details.`}
      accessibilityHint="Opens product details"
    >
      <View style={styles.cardHeader}>
        {/* Appetizing Food Thumbnail with Refined Framing */}
        <View style={styles.imageContainer}>
          <Image source={foodImage} style={styles.productImage} resizeMode="cover" />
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
        <View style={styles.headerInfo}>
          {/* Title and Repositioned Stock Indicator Container */}
          <View style={styles.titleContainer}>
            <Text style={styles.productName} numberOfLines={2} ellipsizeMode="tail">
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

          {/* Pricing & CTA Row */}
          <View style={styles.cardFooter}>
            <View style={styles.priceContainer}>
              {hasCustomizations && (
                <Text style={styles.priceLabel}>From</Text>
              )}
              <Text style={styles.priceValue}>{formattedPrice}</Text>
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
    backgroundColor: Palette.cardWhite,
    borderRadius: Radius.lg,
    padding: 12,
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: Palette.borderSubtle,
    ...Shadows.card,
  },
  cardUnavailable: {
    opacity: 0.65,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  imageContainer: {
    width: 88,
    height: 88,
    borderRadius: Radius.md,
    overflow: 'hidden',
    backgroundColor: Palette.surfaceCream,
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
  unavailableImageOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(31, 31, 31, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 2,
  },
  unavailableImageText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  culinaryBadge: {
    position: 'absolute',
    bottom: 4,
    left: 4,
  },
  headerInfo: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'space-between',
    minHeight: 88,
  },
  titleContainer: {
    marginBottom: 2,
  },
  productName: {
    ...Typography.productName,
    fontSize: 15,
    fontWeight: '800',
    color: Palette.brandCharcoal,
    lineHeight: 19,
    marginBottom: 2,
  },
  stockRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 3,
  },
  badgeInStock: {
    backgroundColor: Palette.statusSuccessBg,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: Radius.xs,
  },
  badgeInStockText: {
    fontSize: 9.5,
    fontWeight: '800',
    color: Palette.statusSuccess,
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  badgeOutOfStock: {
    backgroundColor: Palette.statusDangerBg,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: Radius.xs,
  },
  badgeOutOfStockText: {
    fontSize: 9.5,
    fontWeight: '800',
    color: Palette.statusDanger,
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  description: {
    ...Typography.body,
    fontSize: 12,
    lineHeight: 16,
    color: Palette.textSecondary,
    marginBottom: 4,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 'auto',
    minHeight: 36,
  },
  priceContainer: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
    flexShrink: 1,
    minWidth: 0,
    marginRight: Spacing.xs,
  },
  priceLabel: {
    fontSize: 10,
    color: Palette.textMuted,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  priceValue: {
    ...Typography.pricePrimary,
    color: Palette.primaryRed,
    fontWeight: '900',
    fontSize: 15.5,
  },
  actionButton: {
    paddingHorizontal: 13,
    paddingVertical: 9,
    minHeight: 38, // minHeight: 36 legacy reference elevated to compact 38dp
    borderRadius: Radius.button,
    justifyContent: 'center',
    alignItems: 'center',
  },
  actionButtonCustomize: {
    backgroundColor: Palette.primaryRed,
    shadowColor: Palette.primaryRed,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 2,
  },
  actionButtonAdd: {
    backgroundColor: Palette.goldenOrange,
    shadowColor: Palette.goldenOrange,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 2,
  },
  actionButtonDisabled: {
    backgroundColor: Palette.borderMedium,
    shadowOpacity: 0,
    elevation: 0,
  },
  actionButtonText: {
    ...Typography.button,
    fontSize: 12,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  actionButtonTextAdd: {
    color: Colors.charcoal,
    fontWeight: '800',
  },
});
