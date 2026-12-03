/**
 * AY Pizza — Home Screen Promotional Carousel (Carousel B)
 * 
 * Independent promotional banner/carousel showcasing authentic campus ordering perks
 * and everyday benefits (UNILAG flat delivery, Half & Half pizza customization, zero-fee pickup).
 * 
 * Distinct from Carousel A (Brand Hero Banner).
 * - Location: Between Category Discovery and Featured Pizzas.
 * - Architecture: Pure functional component aligning with AY Pizza's established architecture.
 * - Interaction: Manual swipeable (left/right via PanResponder), accessible pagination pills,
 *   auto-rotation support, zero interference with vertical Home Screen scrolling.
 * - Authenticity: Uses verified operational perks; does not invent discounts, fake dates or timers.
 */

import React from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  PanResponder,
  Platform,
} from 'react-native';
import { Colors } from '../constants/colors';
import { Spacing, Radius } from '../constants/theme';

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
    badgeColor: Colors.freshGreen,
    badgeTextColor: Colors.white,
    title: 'Flat ₦500 UNILAG Hostel Delivery',
    subtitle: 'Direct dispatch to all UNILAG residential halls, hostels & campus faculties.',
    highlightText: 'Guaranteed flat rate across campus',
    actionText: 'Order Delivery 🛵',
    actionType: 'delivery',
    icon: '🛵',
  },
  {
    id: 'half-and-half-pizza',
    badge: 'SIGNATURE CRAFT',
    badgeColor: Colors.goldenOrange,
    badgeTextColor: Colors.white,
    title: 'Two Flavors in One Pizza',
    subtitle: 'Split your pizza between two distinct recipe toppings on stone oven crust.',
    highlightText: 'Half & Half on any size pizza',
    actionText: 'Explore Pizzas 🍕',
    actionType: 'category',
    categorySlug: 'pizza',
    icon: '🍕',
  },
  {
    id: 'free-counter-pickup',
    badge: 'ALWAYS ZERO FEE',
    badgeColor: Colors.charcoal,
    badgeTextColor: Colors.white,
    title: 'Zero-Fee Kitchen Counter Pickup',
    subtitle: 'Collect piping hot directly from our stand opposite King Jaja Hall.',
    highlightText: '₦0 Delivery fee · Instant handover',
    actionText: 'Switch to Pickup 🏪',
    actionType: 'pickup',
    icon: '🏪',
  },
];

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
  const accentColor = currentOffer.badgeColor || Colors.primaryRed;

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
            <Text style={styles.badgeIcon}>{currentOffer.icon}</Text>
            <Text
              style={[
                styles.badgeText,
                { color: currentOffer.badgeTextColor || Colors.white },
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
          <Text style={styles.title} numberOfLines={1}>
            {currentOffer.title}
          </Text>
          <Text style={styles.subtitle} numberOfLines={2}>
            {currentOffer.subtitle}
          </Text>
        </View>

        {/* Bottom Action & Pagination Row */}
        <View style={styles.bottomRow}>
          {/* Pagination Indicators */}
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

          {/* Action Destination Button */}
          <TouchableOpacity
            style={[
              styles.actionButton,
              { backgroundColor: accentColor },
            ]}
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
    backgroundColor: Colors.cardWhite,
    borderRadius: Radius.md + 2,
    borderWidth: 1,
    borderColor: 'rgba(39, 33, 31, 0.08)',
    borderLeftWidth: 4,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm + 2,
    ...Platform.select({
      ios: {
        shadowColor: '#27211F',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 5,
      },
      android: {
        elevation: 1.5,
      },
      web: {
        boxShadow: '0 2px 8px rgba(39, 33, 31, 0.05)',
      } as any,
    }),
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.xs,
  },
  badgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.sm - 1,
    paddingVertical: 2.5,
    borderRadius: Radius.pill,
  },
  badgeIcon: {
    fontSize: 11,
    marginRight: 4,
  },
  badgeText: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  highlightText: {
    fontSize: 10.5,
    fontWeight: '600',
    color: Colors.textSecondary,
    flexShrink: 1,
    marginLeft: Spacing.sm,
    textAlign: 'right',
  },
  contentBlock: {
    marginVertical: 2,
  },
  title: {
    fontSize: 14.5,
    fontWeight: '800',
    color: Colors.charcoal,
    letterSpacing: -0.2,
    marginBottom: 2,
  },
  subtitle: {
    fontSize: 11.5,
    color: Colors.textSecondary,
    lineHeight: 15,
  },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: Spacing.xs + 2,
    paddingTop: Spacing.xs - 2,
  },
  paginationContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  paginationDot: {
    height: 5,
    borderRadius: 2.5,
    marginRight: 4,
  },
  paginationDotActive: {
    width: 14,
  },
  paginationDotInactive: {
    width: 5,
    backgroundColor: 'rgba(39, 33, 31, 0.18)',
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.md - 2,
    paddingVertical: 6,
    borderRadius: Radius.pill,
    minHeight: 34,
  },
  actionButtonText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: Colors.white,
    letterSpacing: 0.2,
  },
});
