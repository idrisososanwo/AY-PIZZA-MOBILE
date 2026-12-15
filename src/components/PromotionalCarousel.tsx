/**
 * AY Pizza — Home Screen Promotional Carousel (Carousel B)
 *
 * Independent promotional banner/carousel showcasing authentic campus ordering perks
 * and everyday benefits (UNILAG flat delivery, Half & Half pizza customization, zero-fee pickup).
 */

import React from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  PanResponder,
} from 'react-native';
import { FontFamilies, Palette, Radius, Spacing, Typography } from '../theme';
import { AYIcon, AYIconName } from './ui';

export interface PromotionalBenefit {
  id: string;
  badge: string;
  badgeColor?: string;
  badgeTextColor?: string;
  title: string;
  subtitle: string;
  highlightText: string;
  actionText: string;
  actionType: 'delivery' | 'pickup' | 'category' | 'menu';
  categorySlug?: string;
  icon: string;
}

/**
 * Authoritative campus value offerings & everyday ordering benefits.
 * No fabricated discounts, expiration dates, or countdown clocks.
 */
export const DEFAULT_PROMOTIONAL_BENEFITS: PromotionalBenefit[] = [
  {
    id: 'unilag-hostel-delivery',
    badge: 'EVERYDAY CAMPUS PERK',
    badgeColor: Palette.statusSuccess,
    badgeTextColor: '#FFFFFF',
    title: 'Flat ₦500 UNILAG Hostel Delivery',
    subtitle: 'Direct dispatch to all UNILAG residential halls, hostels & campus faculties.',
    highlightText: 'Guaranteed flat rate across campus',
    actionText: 'Order Delivery',
    actionType: 'delivery',
    icon: 'local_shipping',
  },
  {
    id: 'half-and-half-pizza',
    badge: 'SIGNATURE CRAFT',
    badgeColor: Palette.goldenOrange,
    badgeTextColor: Palette.brandCharcoal,
    title: 'Two Flavors in One Pizza',
    subtitle: 'Split your pizza between two distinct recipe toppings on stone oven crust.',
    highlightText: 'Half & Half on any size pizza',
    actionText: 'Explore Pizzas',
    actionType: 'category',
    categorySlug: 'pizza',
    icon: 'local_pizza',
  },
  {
    id: 'free-counter-pickup',
    badge: 'ALWAYS ZERO FEE',
    badgeColor: Palette.chocolateBrown,
    badgeTextColor: Palette.warmCream,
    title: 'Zero-Fee Kitchen Counter Pickup',
    subtitle: 'Collect piping hot directly from our stand opposite King Jaja Hall.',
    highlightText: '₦0 Delivery fee · Instant handover',
    actionText: 'Switch to Pickup',
    actionType: 'pickup',
    icon: 'storefront',
  },
];

function resolveOfferIcon(offer: PromotionalBenefit): AYIconName {
  if (offer.actionType === 'delivery' || offer.icon === 'local_shipping') {
    return 'local_shipping';
  }
  if (offer.actionType === 'pickup' || offer.icon === 'storefront') {
    return 'storefront';
  }
  return 'local_pizza';
}

export interface PromotionalCarouselProps {
  offers?: PromotionalBenefit[];
  activeSlideIndex?: number;
  onSelectSlide?: (index: number) => void;
  onSelectOffer?: (offer: PromotionalBenefit) => void;
  autoRotateIntervalMs?: number;
  testID?: string;
}

const SWIPE_THRESHOLD = 20;

export const PromotionalCarousel: React.FC<PromotionalCarouselProps> = ({
  offers = DEFAULT_PROMOTIONAL_BENEFITS,
  activeSlideIndex = 0,
  onSelectSlide,
  onSelectOffer,
  testID = 'home-promotional-carousel',
}) => {
  // Empty content handling: cleanly render nothing when no offers exist
  if (!offers || offers.length === 0) {
    return null;
  }

  const offerCount = offers.length;
  const safeIndex = activeSlideIndex >= 0 ? activeSlideIndex % offerCount : 0;
  const currentOffer = offers[safeIndex] || offers[0];
  const accentColor = currentOffer.badgeColor || Palette.primaryRed;
  const badgeTextColor = currentOffer.badgeTextColor || '#FFFFFF';
  const offerIconName = resolveOfferIcon(currentOffer);

  const handleNext = () => {
    if (onSelectSlide && offerCount > 1) {
      onSelectSlide((safeIndex + 1) % offerCount);
    }
  };

  const handlePrev = () => {
    if (onSelectSlide && offerCount > 1) {
      onSelectSlide((safeIndex - 1 + offerCount) % offerCount);
    }
  };

  // Gesture handling: PanResponder captures horizontal swipes while releasing vertical scrolling
  const panResponder =
    typeof PanResponder !== 'undefined' && PanResponder?.create
      ? PanResponder.create({
          onStartShouldSetPanResponder: () => false,
          onMoveShouldSetPanResponder: (_evt, gestureState) => {
            return (
              Math.abs(gestureState.dx) > Math.abs(gestureState.dy) &&
              Math.abs(gestureState.dx) > 10
            );
          },
          onPanResponderTerminationRequest: () => false,
          onPanResponderRelease: (_evt, gestureState) => {
            if (gestureState.dx < -SWIPE_THRESHOLD) {
              handleNext();
            } else if (gestureState.dx > SWIPE_THRESHOLD) {
              handlePrev();
            }
          },
        })
      : { panHandlers: {} };

  return (
    <View
      style={styles.container}
      testID={testID}
      accessible={true}
      accessibilityRole="summary"
      accessibilityLabel={`Promotional offer ${safeIndex + 1} of ${offerCount}: ${currentOffer.title}. ${currentOffer.subtitle}`}
      {...panResponder.panHandlers}
    >
      <View
        style={[
          styles.card,
          { borderLeftColor: accentColor },
        ]}
        testID={`promotional-card-${currentOffer.id}`}
      >
        {/* Top Header Row: Category Badge & Operational Highlight */}
        <View style={styles.topRow}>
          <View
            style={[
              styles.badgePill,
              { backgroundColor: accentColor },
            ]}
          >
            <AYIcon name={offerIconName} size={12} color={badgeTextColor} strokeWidth={2.1} />
            <Text
              style={[
                styles.badgeText,
                { color: badgeTextColor },
              ]}
              numberOfLines={1}
            >
              {currentOffer.badge}
            </Text>
          </View>

          <Text style={styles.highlightText} numberOfLines={1}>
            {currentOffer.highlightText}
          </Text>
        </View>

        {/* Content Section: Title & Everyday Benefit Description */}
        <View style={styles.contentBlock}>
          <Text style={styles.title} numberOfLines={2}>
            {currentOffer.title}
          </Text>
          <Text style={styles.subtitle} numberOfLines={2}>
            {currentOffer.subtitle}
          </Text>
        </View>

        {/* Bottom Action & Pagination Row */}
        <View style={styles.bottomRow}>
          {offerCount > 1 ? (
            <View
              style={styles.paginationContainer}
              testID="promotional-pagination-dots"
              accessible={true}
              accessibilityRole="tablist"
            >
              {offers.map((offer, idx) => {
                const isActive = idx === safeIndex;
                return (
                  <TouchableOpacity
                    key={offer.id}
                    style={[
                      styles.paginationDot,
                      isActive
                        ? [styles.paginationDotActive, { backgroundColor: accentColor }]
                        : styles.paginationDotInactive,
                    ]}
                    onPress={() => onSelectSlide && onSelectSlide(idx)}
                    hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
                    accessible={true}
                    accessibilityRole="button"
                    accessibilityLabel={`Go to promotion ${idx + 1} of ${offerCount}`}
                    testID={`promotional-dot-${idx}`}
                  />
                );
              })}
            </View>
          ) : (
            <View style={{ flex: 1 }} />
          )}

          {/* Compact Rectangular Action CTA */}
          <TouchableOpacity
            style={styles.actionButton}
            onPress={() => onSelectOffer && onSelectOffer(currentOffer)}
            activeOpacity={0.85}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessible={true}
            accessibilityRole="button"
            accessibilityLabel={`${currentOffer.actionText}: ${currentOffer.title}`}
            testID={`promotional-action-btn-${currentOffer.id}`}
          >
            <Text style={styles.actionButtonText}>
              {currentOffer.actionText}
            </Text>
            <AYIcon name="arrow_forward" size={13} color="#FFFFFF" strokeWidth={2.2} />
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: '100%',
    alignSelf: 'stretch',
    marginVertical: Spacing.xs,
  },
  card: {
    backgroundColor: Palette.cardWarmIvory,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    borderLeftWidth: 4,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm + 3,
  },
  topRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.xs + 2,
    marginBottom: Spacing.xs + 2,
  },
  badgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 3,
    borderRadius: Radius.smTight,
    flexShrink: 0,
  },
  badgeText: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  highlightText: {
    fontSize: 10.5,
    fontWeight: '600',
    color: Palette.tertiaryText,
    flexShrink: 1,
    textAlign: 'right',
    fontVariant: FontFamilies.tabularVariant,
  },
  contentBlock: {
    marginVertical: 2,
  },
  title: {
    fontFamily: FontFamilies.displaySemiBold,
    fontSize: 16,
    lineHeight: 21,
    color: Palette.chocolateBrown,
    letterSpacing: -0.2,
    includeFontPadding: false,
    marginBottom: 3,
  },
  subtitle: {
    ...Typography.body,
    fontSize: 12,
    color: Palette.textSecondary,
    lineHeight: 17,
  },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: Spacing.sm,
    paddingTop: Spacing.xs,
    gap: Spacing.sm,
  },
  paginationContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  paginationDot: {
    height: 6,
    borderRadius: 3,
    marginRight: 5,
  },
  paginationDotActive: {
    width: 16,
  },
  paginationDotInactive: {
    width: 6,
    backgroundColor: Palette.hairlineWarm,
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: Palette.primaryRed,
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    borderRadius: Radius.smTight,
    minHeight: 38,
  },
  actionButtonText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },
});
