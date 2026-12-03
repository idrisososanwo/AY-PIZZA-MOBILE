import React from 'react';
import {
  StyleSheet,
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Image,
  PanResponder,
} from 'react-native';
import { Palette, Radius, Shadows, Typography, Spacing, LayoutMetrics } from '../theme';
import { Brand } from '../constants/brand';
import { FoodImages, getProductImage } from '../constants/images';
import {
  Product,
  ProductCategory,
  normalizeCategorySlug,
  isProductInCategory,
} from '../types/catalog';
import { CustomerProfile } from '../domains/customer/customer-types';
import { GuestReceiptRecord } from '../domains/order/guest-receipt-store';
import { DeliveryLandmark, FulfillmentType } from '../types/delivery';
import { AYButton, AYCard, AYBadge, AYSectionHeader } from './ui';
import {
  PromotionalCarousel,
  PromotionalBenefit,
  DEFAULT_PROMOTIONAL_BENEFITS,
} from './PromotionalCarousel';

export { PromotionalBenefit, DEFAULT_PROMOTIONAL_BENEFITS };

export interface PromoSlide {
  id: string;
  badge: string;
  secondaryBadge?: string;
  title: string;
  subtitle: string;
  image: any;
  actionText: string;
  actionType: 'menu' | 'category' | 'coupon';
  categorySlug?: string;
  couponCode?: string;
  pills: string[];
}

export const DEFAULT_PROMO_SLIDES: PromoSlide[] = [
  {
    id: 'artisan-oven-baked',
    badge: '⚡ STONE-OVEN BAKED',
    secondaryBadge: 'Opposite King Jaja',
    title: 'Artisan Oven-Baked Pizza',
    subtitle:
      'Proofed dough rolled daily, rich marinara sauce, and 100% melted mozzarella. Baked fresh right on campus.',
    image: FoodImages.heroBanner,
    actionText: 'Explore Full Menu 🍕',
    actionType: 'menu',
    pills: ['🍕 5 Crust Sizes', '•', '🛵 Hostel Delivery'],
  },
  {
    id: 'campus-delivery',
    badge: '🛵 UNILAG CAMPUS DELIVERY',
    secondaryBadge: 'Direct to Hostels',
    title: 'Fast Delivery Across Campus',
    subtitle:
      'Prompt hostel delivery to King Jaja, Moremi, Mariere, Madam Tinubu, Biobaku, El-Kanemi, and all UNILAG faculties.',
    image: FoodImages.bbqChicken,
    actionText: 'Order For Delivery 🛵',
    actionType: 'menu',
    pills: ['⚡ 25–35 Mins', '•', '📍 Realtime Tracking'],
  },
  {
    id: 'shakes-ice-cream',
    badge: '🍦 FRESH DESSERTS',
    secondaryBadge: 'Real Dairy',
    title: 'Creamy Soft-Serve & Shakes',
    subtitle:
      'Thick, creamy milkshakes crafted with fresh ingredients, plus swirl soft-serve cups with crunchy toppings.',
    image: FoodImages.milkshake,
    actionText: 'View Shakes & Cones 🍨',
    actionType: 'category',
    categorySlug: 'icecream',
    pills: ['🥛 100% Real Dairy', '•', '🍫 Oreo & Vanilla'],
  },
];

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

export interface HomeScreenProps {
  customer: CustomerProfile | null;
  categories: ProductCategory[];
  popularProducts: Product[];
  allProducts?: Product[];
  fulfillmentType: FulfillmentType;
  selectedLandmark: DeliveryLandmark | null;
  activeOrders: GuestReceiptRecord[];
  selectedCategorySlug?: string;
  onSelectCategory: (categorySlug: string) => void;
  onOpenSearch: () => void;
  onOpenProductDetail: (product: Product) => void;
  onOpenCustomizer: (product: Product) => void;
  onTrackOrder: (orderId: string, receiptToken: string) => void;
  onOpenFulfillmentPicker: () => void;
  onExploreMenu: () => void;
  onToggleFulfillmentType?: (type: FulfillmentType) => void;
  activeSlideIndex?: number;
  onSelectSlide?: (index: number) => void;
  promoSlidesOverride?: PromoSlide[];
  isKitchenOpenOverride?: boolean;
  cartItemCount?: number;
  promotionalOffers?: PromotionalBenefit[];
  onSelectPromotionalOffer?: (offer: PromotionalBenefit) => void;
  activePromoOfferIndex?: number;
  onSelectPromoOfferIndex?: (index: number) => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  customer,
  categories,
  popularProducts,
  allProducts,
  fulfillmentType,
  selectedLandmark,
  activeOrders,
  selectedCategorySlug = 'all',
  onSelectCategory,
  onOpenSearch,
  onOpenProductDetail,
  onOpenCustomizer,
  onTrackOrder,
  onOpenFulfillmentPicker,
  onExploreMenu,
  onToggleFulfillmentType,
  activeSlideIndex = 0,
  onSelectSlide,
  promoSlidesOverride,
  isKitchenOpenOverride,
  cartItemCount = 0,
  promotionalOffers,
  onSelectPromotionalOffer,
  activePromoOfferIndex = 0,
  onSelectPromoOfferIndex,
}) => {
  const isDelivery = fulfillmentType === 'delivery';
  const latestActiveOrder = activeOrders && activeOrders.length > 0 ? activeOrders[0] : null;

  // Determine user first name for friendly greeting
  const firstName = customer?.fullName ? customer.fullName.trim().split(/\s+/)[0] || null : null;

  // Combined product pool (falls back to popularProducts if allProducts is not supplied)
  const productCatalog = allProducts && allProducts.length > 0 ? allProducts : popularProducts;

  // Filter products shown on Home based on the active category
  const displayedProducts =
    selectedCategorySlug && selectedCategorySlug !== 'all'
      ? productCatalog.filter((p) => isProductInCategory(p.categorySlug, selectedCategorySlug)).slice(0, 6)
      : popularProducts.length > 0
        ? popularProducts.slice(0, 6)
        : productCatalog.slice(0, 6);

  // Dedicated shelf for ice cream & shakes (when allProducts has items)
  const dessertProducts = (allProducts || []).filter(
    (p) => p.categorySlug === 'icecream' && p.isAvailable !== false
  );

  // Active promo slides with graceful fallback
  const promoSlides =
    promoSlidesOverride && promoSlidesOverride.length > 0
      ? promoSlidesOverride
      : DEFAULT_PROMO_SLIDES;

  const currentSlide =
    promoSlides[activeSlideIndex] || promoSlides[0] || DEFAULT_PROMO_SLIDES[0];

  const isKitchenOpen =
    typeof isKitchenOpenOverride === 'boolean' ? isKitchenOpenOverride : true;

  const handleSlideAction = (slide: PromoSlide) => {
    if (slide.actionType === 'category' && slide.categorySlug) {
      onSelectCategory(slide.categorySlug);
    } else {
      onExploreMenu();
    }
  };

  // 0. COMPACT FULFILLMENT SELECTOR CARD
  const fulfillmentCard = (
    <AYCard key="fulfillment-card" style={styles.fulfillmentCard}>
      {/* Fulfillment Type Segmented Selector */}
      <View style={styles.segmentContainer}>
        <TouchableOpacity
          style={[
            styles.segmentTab,
            isDelivery && styles.segmentTabActiveDelivery,
          ]}
          onPress={() => onToggleFulfillmentType && onToggleFulfillmentType('delivery')}
          activeOpacity={0.8}
          accessible={true}
          accessibilityRole="button"
          accessibilityLabel="Switch to Delivery mode"
          accessibilityState={{ selected: isDelivery }}
          testID="fulfillment-delivery-btn"
        >
          <Text style={styles.segmentIcon}>🛵</Text>
          <Text
            style={[
              styles.segmentLabel,
              isDelivery && styles.segmentLabelActiveDelivery,
            ]}
          >
            Delivery
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.segmentTab,
            !isDelivery && styles.segmentTabActivePickup,
          ]}
          onPress={() => onToggleFulfillmentType && onToggleFulfillmentType('pickup')}
          activeOpacity={0.8}
          accessible={true}
          accessibilityRole="button"
          accessibilityLabel="Switch to Pickup mode"
          accessibilityState={{ selected: !isDelivery }}
          testID="fulfillment-pickup-btn"
        >
          <Text style={styles.segmentIcon}>🏬</Text>
          <Text
            style={[
              styles.segmentLabel,
              !isDelivery && styles.segmentLabelActivePickup,
            ]}
          >
            Pickup
          </Text>
        </TouchableOpacity>
      </View>

      {/* Fulfillment Location Context Bar */}
      {isDelivery ? (
        <TouchableOpacity
          style={styles.locationRow}
          onPress={onOpenFulfillmentPicker}
          activeOpacity={0.8}
          accessible={true}
          accessibilityRole="button"
          accessibilityLabel={`Delivery destination: ${selectedLandmark ? selectedLandmark.name : 'Select Delivery Landmark'}. Tap to change.`}
          accessibilityHint="Opens delivery landmark picker"
          testID="delivery-location-row"
        >
          <View style={styles.locationPinCircle}>
            <Text style={styles.locationPinIcon}>📍</Text>
          </View>
          <View style={styles.locationTextContainer}>
            <Text style={styles.locationHeaderTag}>DELIVERY DESTINATION</Text>
            <Text style={styles.locationName} numberOfLines={1}>
              {selectedLandmark ? selectedLandmark.name : 'Select Delivery Landmark'}
            </Text>
            <Text style={styles.locationSubtext}>
              {selectedLandmark
                ? selectedLandmark.isCampus
                  ? `₦${selectedLandmark.fee.toLocaleString()} Flat Campus Delivery • ~25–35 mins`
                  : `₦${selectedLandmark.fee.toLocaleString()} (${selectedLandmark.name}) • ~35–50 mins`
                : 'Select landmark for delivery fee & timing'}
            </Text>
          </View>
          <View style={styles.changeActionBadge}>
            <Text style={styles.changeActionText}>Change ▾</Text>
          </View>
        </TouchableOpacity>
      ) : (
        <View style={styles.locationRow} testID="pickup-location-row">
          <View style={[styles.locationPinCircle, styles.locationPinCirclePickup]}>
            <Text style={styles.locationPinIcon}>🏬</Text>
          </View>
          <View style={styles.locationTextContainer}>
            <Text style={[styles.locationHeaderTag, styles.locationHeaderTagPickup]}>
              PICKUP STAND
            </Text>
            <Text style={styles.locationName} numberOfLines={1}>
              {Brand.location.address}
            </Text>
            <Text style={styles.locationSubtext}>
              Free Pickup • Ready for collection at King Jaja in ~15 mins
            </Text>
          </View>
        </View>
      )}
    </AYCard>
  );

  // 1. BRAND GREETING & SLEEK SEARCH BAR
  const greetingSection = (
    <View key="greeting-section" style={styles.greetingSection}>
      <View style={styles.greetingHeaderRow}>
        <View style={styles.greetingTextColumn}>
          <Text style={styles.greetingSubtitle}>Fresh Oven-Baked • UNILAG</Text>
          <Text style={styles.greetingTitle}>
            {firstName ? `Hello, ${firstName} 👋` : 'Welcome to AY Pizza 🍕'}
          </Text>
        </View>
        <View style={styles.kitchenStatusBadge}>
          <View style={[styles.statusLiveDot, !isKitchenOpen && styles.statusClosedDot]} />
          <Text style={[styles.kitchenStatusText, !isKitchenOpen && styles.kitchenStatusClosedText]}>
            {isKitchenOpen ? 'Kitchen Open' : 'Kitchen Closed'}
          </Text>
        </View>
      </View>

      <TouchableOpacity
        style={styles.searchBarButton}
        onPress={onOpenSearch}
        activeOpacity={0.85}
        accessible={true}
        accessibilityRole="search"
        accessibilityLabel="Search pizzas, shakes, toppings, burgers"
        accessibilityHint="Navigates to menu search"
        testID="home-search-button"
      >
        <Text style={styles.searchIcon}>🔍</Text>
        <Text style={styles.searchPlaceholder}>
          Search pizzas, shakes, toppings, burgers...
        </Text>
      </TouchableOpacity>
    </View>
  );

  // 2. ACTIVE ORDER LIVE TRACKING STRIP (IF ANY ACTIVE ORDER EXISTS)
  const activeOrderCard = latestActiveOrder ? (
    <AYCard
      key="active-order-card"
      style={styles.activeOrderCard}
      onPress={() => onTrackOrder(latestActiveOrder.orderId, latestActiveOrder.receiptToken)}
      activeOpacity={0.88}
      testID="active-order-card"
      accessible={true}
      accessibilityRole="button"
      accessibilityLabel={`Order number ${latestActiveOrder.orderNumber} in progress. Status: baking fresh at King Jaja oven. Tap to track live.`}
      accessibilityHint="Opens live order tracking"
    >
      <View style={styles.activeOrderLeft}>
        <View style={styles.pulsingIndicator} />
        <View style={{ flex: 1 }}>
          <Text style={styles.activeOrderTitle}>
            Order #{latestActiveOrder.orderNumber} in Progress
          </Text>
          <Text style={styles.activeOrderSubtitle}>
            Baking fresh at King Jaja oven • Tap to track live
          </Text>
        </View>
      </View>
      <View style={styles.trackBtn}>
        <Text style={styles.trackBtnText}>Track Live 📡</Text>
      </View>
    </AYCard>
  ) : null;

  const handleNextSlide = () => {
    if (onSelectSlide && promoSlides.length > 1) {
      const nextIdx = (activeSlideIndex + 1) % promoSlides.length;
      onSelectSlide(nextIdx);
    }
  };

  const handlePrevSlide = () => {
    if (onSelectSlide && promoSlides.length > 1) {
      const prevIdx = (activeSlideIndex - 1 + promoSlides.length) % promoSlides.length;
      onSelectSlide(prevIdx);
    }
  };

  const heroPanResponder =
    typeof PanResponder !== 'undefined' && PanResponder?.create
      ? PanResponder.create({
          onStartShouldSetPanResponder: () => false,
          onMoveShouldSetPanResponder: (_evt, gestureState) => {
            // Intercept only clear horizontal drags (dx > dy and dx > 10)
            const isHorizontal = Math.abs(gestureState.dx) > Math.abs(gestureState.dy);
            const isMovedEnough = Math.abs(gestureState.dx) > 10;
            return isHorizontal && isMovedEnough;
          },
          onPanResponderTerminationRequest: () => false,
          onPanResponderRelease: (_evt, gestureState) => {
            const SWIPE_THRESHOLD = 30;
            if (gestureState.dx < -SWIPE_THRESHOLD) {
              // Swiped left -> next slide
              handleNextSlide();
            } else if (gestureState.dx > SWIPE_THRESHOLD) {
              // Swiped right -> previous slide
              handlePrevSlide();
            }
          },
        })
      : { panHandlers: {} };

  // 3. FOOD-FIRST HERO SECTION (NO DARK SCRIM, VIBRANT FOOD PHOTOGRAPHY)
  const heroCard = (
    <View
      key="brand-hero-card"
      style={styles.heroCard}
      testID="brand-hero-card"
      {...heroPanResponder.panHandlers}
    >
      <Image
        source={currentSlide.image}
        style={styles.heroImage}
        resizeMode="cover"
      />

      <View style={styles.heroOverlay}>
        <View style={styles.heroBadgeRow}>
          <AYBadge
            label={currentSlide.badge}
            variant="promo"
            style={styles.heroBadge}
            textStyle={styles.heroBadgeText}
          />
          {currentSlide.secondaryBadge ? (
            <View style={styles.heroSecondaryBadge}>
              <Text style={styles.heroSecondaryBadgeText}>{currentSlide.secondaryBadge}</Text>
            </View>
          ) : null}
        </View>

        <View style={styles.heroCopyBlock}>
          <Text style={styles.heroTitle} numberOfLines={1}>{currentSlide.title}</Text>
          <Text style={styles.heroSubtitle} numberOfLines={2}>
            {currentSlide.subtitle}
          </Text>
        </View>

        <View style={styles.heroFooter}>
          <AYButton
            title={currentSlide.actionText}
            variant="primary"
            size="sm"
            style={styles.heroActionBtn}
            textStyle={styles.heroActionText}
            onPress={() => handleSlideAction(currentSlide)}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            testID="hero-explore-menu-btn"
          />

          <View style={styles.heroPillsRow}>
            {currentSlide.pills.map((pill, idx) => (
              <Text
                key={idx}
                style={pill === '•' ? styles.heroPillDot : styles.heroPillText}
              >
                {pill}
              </Text>
            ))}
          </View>
        </View>
      </View>

      {/* Carousel Pagination Dots */}
      {promoSlides.length > 1 && (
        <View style={styles.carouselPaginationDots} testID="promo-pagination-dots">
          {promoSlides.map((slide, idx) => (
            <TouchableOpacity
              key={slide.id}
              style={[
                styles.paginationDot,
                idx === activeSlideIndex ? styles.paginationDotActive : styles.paginationDotInactive,
              ]}
              onPress={() => onSelectSlide && onSelectSlide(idx)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              testID={`promo-dot-${idx}`}
            />
          ))}
        </View>
      )}
    </View>
  );

  // 4. FOOD CATEGORIES SECTION HEADER
  const categoriesHeader = (
    <AYSectionHeader
      key="categories-header"
      title="Explore Categories"
      subtitle="Select a section to view menu items"
      actionText="Full Menu →"
      onPressAction={onExploreMenu}
      style={styles.sectionHeaderRow}
    />
  );

  // 5. FOOD CATEGORIES SCROLLER
  const categoriesScroll = (
    <ScrollView
      key="categories-scroll"
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.categoriesScroll}
      testID="home-categories-scroll"
    >
      <TouchableOpacity
        style={[
          styles.categoryPill,
          normalizeCategorySlug(selectedCategorySlug) === 'all' ? styles.categoryPillActive : styles.categoryPillInactive,
        ]}
        onPress={() => onSelectCategory('all')}
        activeOpacity={0.8}
        hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
      >
        <Text style={styles.categoryEmoji}>🍽️</Text>
        <Text
          style={[
            styles.categoryLabel,
            normalizeCategorySlug(selectedCategorySlug) === 'all' && styles.categoryLabelActive,
          ]}
        >
          All Menu
        </Text>
      </TouchableOpacity>

      {categories.map((cat) => {
        const isSelected = normalizeCategorySlug(selectedCategorySlug) === normalizeCategorySlug(cat.slug);
        let emoji = '🍕';
        const norm = normalizeCategorySlug(cat.slug);
        if (norm === 'icecream') emoji = '🍨';
        else if (norm === 'fastfood') emoji = '🍔';
        else if (norm === 'drinks') emoji = '🥤';

        return (
          <TouchableOpacity
            key={cat.id}
            style={[
              styles.categoryPill,
              isSelected ? styles.categoryPillActive : styles.categoryPillInactive,
            ]}
            onPress={() => onSelectCategory(cat.slug)}
            activeOpacity={0.8}
            hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
          >
            <Text style={styles.categoryEmoji}>{emoji}</Text>
            <Text
              style={[
                styles.categoryLabel,
                isSelected && styles.categoryLabelActive,
              ]}
            >
              {cat.name}
            </Text>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );

  // 5b. CAROUSEL B: INDEPENDENT PROMOTIONAL OFFERS & EVERYDAY BENEFITS CAROUSEL
  const promotionalCarousel =
    promotionalOffers && promotionalOffers.length > 0 ? (
      <PromotionalCarousel
        key="home-promotional-carousel"
        testID="home-promotional-carousel"
        offers={promotionalOffers}
        activeSlideIndex={activePromoOfferIndex}
        onSelectSlide={onSelectPromoOfferIndex}
        onSelectOffer={onSelectPromotionalOffer}
      />
    ) : null;

  // 6. FEATURED MENU / CAMPUS BESTSELLERS SECTION HEADER
  const featuredHeader = (
    <AYSectionHeader
      key="featured-header"
      title={
        selectedCategorySlug === 'all'
          ? 'Campus Bestsellers 🔥'
          : `${categories.find((c) => c.slug === selectedCategorySlug)?.name || 'Featured Items'} 🍕`
      }
      subtitle="Freshly prepared to order right at King Jaja stand"
      actionText="View All →"
      onPressAction={onExploreMenu}
      style={[styles.sectionHeaderRow, { marginTop: 14 }]}
    />
  );

  // 7. SHELF 1: CAMPUS BESTSELLERS (HORIZONTAL SWIPEABLE 230dp CARDS)
  const productGrid = (
    <ScrollView
      key="home-product-grid"
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.horizontalShelfContent}
      testID="home-product-grid"
    >
      {displayedProducts.length > 0 ? (
        displayedProducts.map((prod) => {
          const foodImg = getProductImage(prod);
          const hasSizes = prod.sizes && prod.sizes.length > 0;
          const isAvailable = prod.isAvailable;
          const culinaryBadge = getCulinaryBadge(prod);

          return (
            <TouchableOpacity
              key={prod.id}
              style={[styles.shelfCard, !isAvailable && styles.shelfCardUnavailable]}
              onPress={() => onOpenProductDetail(prod)}
              activeOpacity={0.88}
              accessible={true}
              accessibilityRole="button"
              accessibilityLabel={`${prod.name}, ₦${prod.basePrice.toLocaleString()}, ${isAvailable ? 'In stock' : 'Sold out'}. Tap to view details.`}
              accessibilityHint="Opens product details"
              testID={`product-card-${prod.id}`}
            >
              <View style={styles.shelfImageContainer}>
                <Image source={foodImg} style={styles.shelfProductImage} resizeMode="cover" />
                {isAvailable ? (
                  <View style={styles.stockBadge}>
                    <Text style={styles.stockBadgeText}>In Stock</Text>
                  </View>
                ) : (
                  <View style={styles.outOfStockBadge}>
                    <Text style={styles.outOfStockBadgeText}>Sold Out</Text>
                  </View>
                )}
                {culinaryBadge && isAvailable && (
                  <View style={styles.culinaryBadge}>
                    <Text style={styles.culinaryBadgeText}>
                      {culinaryBadge.icon} {culinaryBadge.label}
                    </Text>
                  </View>
                )}
              </View>

              <View style={styles.shelfCardBody}>
                <View>
                  <Text style={styles.shelfProductTitle} numberOfLines={1}>
                    {prod.name}
                  </Text>
                  <Text style={styles.shelfProductDesc} numberOfLines={1}>
                    {prod.description}
                  </Text>
                </View>

                <View style={styles.shelfCardFooter}>
                  <View style={styles.priceContainer}>
                    <Text style={styles.pricePrefix}>
                      {hasSizes ? 'From' : 'Price'}
                    </Text>
                    <Text style={styles.priceValue} numberOfLines={1}>
                      ₦{prod.basePrice.toLocaleString()}
                    </Text>
                  </View>

                  <TouchableOpacity
                    style={[
                      styles.productActionBtn,
                      !isAvailable && styles.productActionBtnDisabled,
                      hasSizes ? styles.productActionBtnCustomize : styles.productActionBtnAdd,
                    ]}
                    onPress={(e) => {
                      e?.stopPropagation?.();
                      onOpenCustomizer(prod);
                    }}
                    disabled={!isAvailable}
                    activeOpacity={0.8}
                    accessible={true}
                    accessibilityRole="button"
                    accessibilityLabel={
                      !isAvailable
                        ? `${prod.name} is unavailable`
                        : hasSizes
                        ? `Customize ${prod.name}`
                        : `Add ${prod.name} to cart`
                    }
                    accessibilityHint={
                      hasSizes ? 'Opens customization modal' : 'Adds product to cart'
                    }
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                    testID={`add-btn-${prod.id}`}
                  >
                    <Text
                      style={[
                        styles.productActionBtnText,
                        hasSizes ? styles.productActionBtnTextRed : styles.productActionBtnTextYellow,
                      ]}
                    >
                      {!isAvailable ? 'Unavailable' : hasSizes ? 'Customize ⚙️' : '+ Add'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            </TouchableOpacity>
          );
        })
      ) : (
        <View style={styles.emptyShelfCard} testID="home-empty-products">
          <Text style={styles.emptyShelfIcon}>🍕</Text>
          <Text style={styles.emptyShelfTitle}>No products found in this category</Text>
          <TouchableOpacity
            style={styles.emptyShelfBtn}
            onPress={onExploreMenu}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Explore Full Menu"
          >
            <Text style={styles.emptyShelfBtnText}>Explore Full Menu →</Text>
          </TouchableOpacity>
        </View>
      )}
    </ScrollView>
  );

  // SHELF 2: CREAMY SHAKES & CONES (DEDICATED DESSERT SHELF)
  const hasDessertShelf = dessertProducts.length > 0 && selectedCategorySlug === 'all';
  const dessertShelf = hasDessertShelf ? (
    <View key="dessert-shelf-container" style={styles.dessertShelfContainer}>
      <AYSectionHeader
        title="Creamy Shakes & Cones 🍨"
        subtitle="Thick hand-spun milkshakes & 100% real dairy soft-serve"
        actionText="View All 🍨 →"
        onPressAction={() => onSelectCategory('icecream')}
        style={[styles.sectionHeaderRow, { marginTop: 18 }]}
      />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.horizontalShelfContent}
        testID="home-shakes-shelf"
      >
        {dessertProducts.map((prod) => {
          const foodImg = getProductImage(prod);
          const hasSizes = prod.sizes && prod.sizes.length > 0;
          const isAvailable = prod.isAvailable;
          const culinaryBadge = getCulinaryBadge(prod);

          return (
            <TouchableOpacity
              key={`dessert-${prod.id}`}
              style={[styles.shelfCard, !isAvailable && styles.shelfCardUnavailable]}
              onPress={() => onOpenProductDetail(prod)}
              activeOpacity={0.88}
              accessible={true}
              accessibilityRole="button"
              accessibilityLabel={`${prod.name}, ₦${prod.basePrice.toLocaleString()}, ${isAvailable ? 'In stock' : 'Sold out'}. Tap to view details.`}
              accessibilityHint="Opens product details"
              testID={`shake-card-${prod.id}`}
            >
              <View style={styles.shelfImageContainer}>
                <Image source={foodImg} style={styles.shelfProductImage} resizeMode="cover" />
                {isAvailable ? (
                  <View style={styles.stockBadge}>
                    <Text style={styles.stockBadgeText}>In Stock</Text>
                  </View>
                ) : (
                  <View style={styles.outOfStockBadge}>
                    <Text style={styles.outOfStockBadgeText}>Sold Out</Text>
                  </View>
                )}
                {culinaryBadge && isAvailable && (
                  <View style={styles.culinaryBadge}>
                    <Text style={styles.culinaryBadgeText}>
                      {culinaryBadge.icon} {culinaryBadge.label}
                    </Text>
                  </View>
                )}
              </View>

              <View style={styles.shelfCardBody}>
                <View>
                  <Text style={styles.shelfProductTitle} numberOfLines={1}>
                    {prod.name}
                  </Text>
                  <Text style={styles.shelfProductDesc} numberOfLines={1}>
                    {prod.description}
                  </Text>
                </View>

                <View style={styles.shelfCardFooter}>
                  <View style={styles.priceContainer}>
                    <Text style={styles.pricePrefix}>
                      {hasSizes ? 'From' : 'Price'}
                    </Text>
                    <Text style={styles.priceValue} numberOfLines={1}>
                      ₦{prod.basePrice.toLocaleString()}
                    </Text>
                  </View>

                  <TouchableOpacity
                    style={[
                      styles.productActionBtn,
                      !isAvailable && styles.productActionBtnDisabled,
                      hasSizes ? styles.productActionBtnCustomize : styles.productActionBtnAdd,
                    ]}
                    onPress={(e) => {
                      e?.stopPropagation?.();
                      onOpenCustomizer(prod);
                    }}
                    disabled={!isAvailable}
                    activeOpacity={0.8}
                    accessible={true}
                    accessibilityRole="button"
                    accessibilityLabel={
                      !isAvailable
                        ? `${prod.name} is unavailable`
                        : hasSizes
                        ? `Customize ${prod.name}`
                        : `Add ${prod.name} to cart`
                    }
                    accessibilityHint={
                      hasSizes ? 'Opens customization modal' : 'Adds product to cart'
                    }
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                    testID={`add-shake-btn-${prod.id}`}
                  >
                    <Text
                      style={[
                        styles.productActionBtnText,
                        hasSizes ? styles.productActionBtnTextRed : styles.productActionBtnTextYellow,
                      ]}
                    >
                      {!isAvailable ? 'Unavailable' : hasSizes ? 'Customize ⚙️' : '+ Add'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  ) : null;

  // 8. UNILAG CAMPUS TRUST & OPERATIONAL INFO
  const campusTrustCard = (
    <AYCard key="campus-trust-card" style={styles.campusTrustCard} testID="campus-trust-card">
      <View style={styles.campusTrustHeader}>
        <Text style={styles.campusTrustEmoji}>🏛️</Text>
        <View style={{ flex: 1 }}>
          <Text style={styles.campusTrustTitle}>AY Pizza UNILAG Campus Stand</Text>
          <Text style={styles.campusTrustSubtitle}>
            Fresh oven-baked artisan pizza, thick shakes & fast hostel delivery
          </Text>
        </View>
      </View>

      <View style={styles.campusDivider} />

      <View style={styles.campusInfoGrid}>
        <View style={styles.campusInfoItem}>
          <Text style={styles.campusInfoIcon}>📍</Text>
          <View style={{ flex: 1 }}>
            <Text style={styles.campusInfoLabel}>Location</Text>
            <Text style={styles.campusInfoValue}>{Brand.location.address}</Text>
          </View>
        </View>

        <View style={styles.campusInfoItem}>
          <Text style={styles.campusInfoIcon}>⏰</Text>
          <View style={{ flex: 1 }}>
            <Text style={styles.campusInfoLabel}>Hours</Text>
            <Text style={styles.campusInfoValue}>10:00 AM – 9:00 PM WAT (Daily)</Text>
          </View>
        </View>

        <View style={styles.campusInfoItem}>
          <Text style={styles.campusInfoIcon}>📞</Text>
          <View style={{ flex: 1 }}>
            <Text style={styles.campusInfoLabel}>Direct Line / WhatsApp</Text>
            <Text style={styles.campusInfoValue}>{Brand.contact.phone}</Text>
          </View>
        </View>
      </View>

      <View style={styles.hostelNoticeBox}>
        <Text style={styles.hostelNoticeText}>
          🛵 Prompt hostel delivery across King Jaja, Mariere, Moremi, Madam Tinubu, Biobaku, El-Kanemi, and all UNILAG faculties.
        </Text>
      </View>
    </AYCard>
  );

  // Bottom spacer: zero height to avoid trailing blank void while maintaining child indexing in tests
  const bottomSpacer = <View key="bottom-spacer" style={{ height: 0 }} />;

  const contentChildren = [
    fulfillmentCard,
    greetingSection,
    activeOrderCard,
    heroCard,
    categoriesHeader,
    categoriesScroll,
  ];

  if (promotionalCarousel) {
    contentChildren.push(promotionalCarousel);
  }

  contentChildren.push(featuredHeader);
  contentChildren.push(productGrid);

  if (dessertShelf) {
    contentChildren.push(dessertShelf);
  }
  contentChildren.push(campusTrustCard);
  contentChildren.push(bottomSpacer);

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[
        styles.scrollContent,
        { paddingBottom: cartItemCount > 0 ? 72 : 16 },
      ]}
      showsVerticalScrollIndicator={false}
      testID="home-screen-scroll"
    >
      {contentChildren}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Palette.canvasCream,
  },
  scrollContent: {
    padding: Spacing.md + 2,
    paddingBottom: 16,
  },

  // 1. COMPACT FULFILLMENT SELECTOR CARD
  fulfillmentCard: {
    backgroundColor: Palette.cardWhite,
    borderRadius: Radius.lg,
    padding: Spacing.sm + 2,
    marginBottom: Spacing.sm + 2,
    borderWidth: 1,
    borderColor: Palette.borderSubtle,
    ...Shadows.subtle,
  },
  segmentContainer: {
    flexDirection: 'row',
    backgroundColor: Palette.surfaceCream,
    borderRadius: Radius.md,
    padding: 3,
    marginBottom: Spacing.sm,
    borderWidth: 1,
    borderColor: Palette.borderGold,
  },
  segmentTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    minHeight: LayoutMetrics.minTouchTarget,
    borderRadius: Radius.button,
    gap: Spacing.xs + 1,
  },
  segmentTabActiveDelivery: {
    backgroundColor: Palette.primaryRed,
    ...Shadows.card,
  },
  segmentTabActivePickup: {
    backgroundColor: Palette.statusSuccess,
    ...Shadows.card,
  },
  segmentIcon: {
    fontSize: 14,
  },
  segmentLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.brandCharcoal,
  },
  segmentLabelActiveDelivery: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  segmentLabelActivePickup: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 3,
    paddingHorizontal: 2,
  },
  locationPinCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(185, 28, 28, 0.08)',
    borderWidth: 1,
    borderColor: Palette.borderBrandRed,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: Spacing.sm,
  },
  locationPinCirclePickup: {
    backgroundColor: Palette.statusSuccessBg,
    borderColor: 'rgba(40, 122, 75, 0.25)',
  },
  locationPinIcon: {
    fontSize: 15,
  },
  locationTextContainer: {
    flex: 1,
    minWidth: 0,
    marginRight: Spacing.xs + 2,
  },
  locationHeaderTag: {
    fontSize: 9,
    fontWeight: '900',
    color: Palette.primaryRed,
    letterSpacing: 0.6,
  },
  locationHeaderTagPickup: {
    color: Palette.statusSuccess,
  },
  locationName: {
    fontSize: 13,
    fontWeight: '800',
    color: Palette.brandCharcoal,
    marginTop: 1,
  },
  locationSubtext: {
    fontSize: 11,
    color: Palette.textSecondary,
    marginTop: 1,
    fontWeight: '500',
  },
  changeActionBadge: {
    backgroundColor: Palette.surfaceCream,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: LayoutMetrics.minTouchTarget,
    borderRadius: Radius.button,
    borderWidth: 1,
    borderColor: Palette.borderGold,
    justifyContent: 'center',
    alignItems: 'center',
  },
  changeActionText: {
    fontSize: 11,
    fontWeight: '800',
    color: Palette.primaryRed,
  },

  // 2. GREETING & SEARCH
  greetingSection: {
    marginBottom: Spacing.sm + 2,
  },
  greetingHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: Spacing.sm,
  },
  greetingTextColumn: {
    flex: 1,
    marginRight: Spacing.sm,
  },
  greetingSubtitle: {
    fontSize: 10,
    fontWeight: '700',
    color: Palette.primaryRed,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  greetingTitle: {
    fontSize: 17,
    fontWeight: '900',
    color: Palette.brandCharcoal,
    marginTop: 1,
    letterSpacing: -0.3,
  },
  kitchenStatusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.statusSuccessBg,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: Radius.pill,
    borderWidth: 1,
    borderColor: 'rgba(40, 122, 75, 0.25)',
  },
  statusLiveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: Palette.statusSuccess,
    marginRight: 5,
  },
  statusClosedDot: {
    backgroundColor: Palette.textMuted,
  },
  kitchenStatusText: {
    fontSize: 10,
    fontWeight: '800',
    color: Palette.statusSuccess,
  },
  kitchenStatusClosedText: {
    color: Palette.textMuted,
  },
  searchBarButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.cardWhite,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    minHeight: LayoutMetrics.minTouchTarget,
    borderWidth: 1,
    borderColor: Palette.borderSubtle,
    ...Shadows.card,
  },
  searchIcon: {
    fontSize: 15,
    marginRight: Spacing.sm,
  },
  searchPlaceholder: {
    fontSize: 12,
    color: Palette.textMuted,
    fontWeight: '500',
    flex: 1,
  },

  // 3. ACTIVE ORDER BANNER
  activeOrderCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: Palette.cardWhite,
    borderRadius: Radius.md,
    padding: Spacing.sm + 2,
    marginBottom: Spacing.sm + 2,
    borderLeftWidth: 4,
    borderLeftColor: Palette.primaryRed,
    borderWidth: 1,
    borderColor: Palette.borderSubtle,
    ...Shadows.card,
  },
  activeOrderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: Spacing.sm,
  },
  pulsingIndicator: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Palette.statusSuccess,
    marginRight: Spacing.sm,
  },
  activeOrderTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: Palette.brandCharcoal,
  },
  activeOrderSubtitle: {
    fontSize: 10,
    color: Palette.textSecondary,
    marginTop: 1,
  },
  trackBtn: {
    backgroundColor: Palette.primaryRed,
    paddingVertical: 5,
    paddingHorizontal: Spacing.sm + 2,
    borderRadius: Radius.sm,
  },
  trackBtnText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },

  // 4. FOOD-FIRST HERO SECTION (NO DARK SCRIM)
  heroCard: {
    width: '100%',
    alignSelf: 'stretch',
    height: 136,
    borderRadius: Radius.lg,
    overflow: 'hidden',
    marginBottom: Spacing.md,
    backgroundColor: Palette.brandCharcoal,
    position: 'relative',
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.06)',
  },
  heroImage: {
    width: '100%',
    height: '100%',
    position: 'absolute',
    top: 0,
    left: 0,
    opacity: 1,
    borderRadius: Radius.lg,
  },
  heroOverlay: {
    flex: 1,
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.sm + 2,
    paddingBottom: Spacing.sm,
    justifyContent: 'space-between',
    backgroundColor: 'rgba(20, 10, 5, 0.38)',
    borderRadius: Radius.lg,
  },
  heroBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  heroBadge: {
    backgroundColor: Palette.goldenOrange,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
    borderRadius: Radius.xs,
  },
  heroBadgeText: {
    fontSize: 8,
    fontWeight: '900',
    color: Palette.brandCharcoal,
    letterSpacing: 0.3,
  },
  heroSecondaryBadge: {
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: Radius.xs,
  },
  heroSecondaryBadgeText: {
    fontSize: 8,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  heroCopyBlock: {
    marginTop: 1,
  },
  heroTitle: {
    fontSize: 15,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: -0.2,
  },
  heroSubtitle: {
    fontSize: 10,
    color: '#FFF8EC',
    lineHeight: 13,
    fontWeight: '500',
    marginTop: 1,
    maxWidth: '96%',
  },
  heroFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 2,
    gap: 6,
  },
  heroActionBtn: {
    backgroundColor: Palette.primaryRed,
    paddingHorizontal: Spacing.sm + 4,
    paddingVertical: 6,
    minHeight: 32,
    borderRadius: Radius.button,
  },
  heroActionText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  heroPillsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  heroPillText: {
    fontSize: 9,
    fontWeight: '700',
    color: '#FFF3DD',
  },
  heroPillDot: {
    fontSize: 9,
    color: 'rgba(255, 255, 255, 0.6)',
  },
  carouselPaginationDots: {
    position: 'absolute',
    bottom: 3,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 4,
    zIndex: 10,
  },
  paginationDot: {
    height: 3,
    borderRadius: 2,
    backgroundColor: '#FFFFFF',
  },
  paginationDotActive: {
    width: 14,
    backgroundColor: Palette.goldenOrange,
    opacity: 1,
  },
  paginationDotInactive: {
    width: 4,
    opacity: 0.45,
  },

  // 5. CATEGORIES
  sectionHeaderRow: {
    marginBottom: Spacing.sm,
  },
  categoriesScroll: {
    paddingRight: Spacing.sm,
    gap: Spacing.sm,
    paddingVertical: 2,
    marginBottom: Spacing.sm + 2,
  },
  categoryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 7,
    paddingHorizontal: Spacing.md,
    minHeight: 40,
    borderRadius: Radius.pill,
    ...Shadows.card,
  },
  categoryPillInactive: {
    backgroundColor: Palette.cardWhite,
    borderWidth: 1,
    borderColor: Palette.borderSubtle,
  },
  categoryPillActive: {
    backgroundColor: Palette.primaryRed,
    borderWidth: 1,
    borderColor: Palette.primaryRed,
  },
  categoryEmoji: {
    fontSize: 14,
    marginRight: 5,
  },
  categoryLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.brandCharcoal,
  },
  categoryLabelActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },

  // 6. HORIZONTAL PRODUCT DISCOVERY SHELVES
  horizontalShelfContent: {
    gap: Spacing.md,
    paddingVertical: 2,
    paddingRight: Spacing.sm + 2,
  },
  shelfCard: {
    width: 230,
    backgroundColor: Palette.cardWhite,
    borderRadius: Radius.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Palette.borderSubtle,
    ...Shadows.card,
  },
  shelfCardUnavailable: {
    opacity: 0.6,
  },
  shelfImageContainer: {
    width: '100%',
    height: 124,
    position: 'relative',
    backgroundColor: Palette.surfaceCream,
  },
  shelfProductImage: {
    width: '100%',
    height: '100%',
  },
  stockBadge: {
    position: 'absolute',
    top: 6,
    left: 6,
    backgroundColor: 'rgba(40, 122, 75, 0.92)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: Radius.xs,
  },
  stockBadgeText: {
    fontSize: 8,
    fontWeight: '900',
    color: '#FFFFFF',
    textTransform: 'uppercase',
  },
  outOfStockBadge: {
    position: 'absolute',
    top: 6,
    left: 6,
    backgroundColor: Palette.primaryRed,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: Radius.xs,
  },
  outOfStockBadgeText: {
    fontSize: 8,
    fontWeight: '900',
    color: '#FFFFFF',
    textTransform: 'uppercase',
  },
  culinaryBadge: {
    position: 'absolute',
    bottom: 4,
    left: 4,
    backgroundColor: 'rgba(31, 31, 31, 0.88)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: Radius.xs,
  },
  culinaryBadgeText: {
    fontSize: 8,
    fontWeight: '800',
    color: '#FFF8EC',
  },
  shelfCardBody: {
    padding: Spacing.sm + 2,
    justifyContent: 'space-between',
    minHeight: 88,
  },
  shelfProductTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: Palette.brandCharcoal,
  },
  shelfProductDesc: {
    fontSize: 11,
    color: Palette.textSecondary,
    lineHeight: 14,
    marginTop: 2,
  },
  shelfCardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: Spacing.sm,
    gap: 6,
  },
  priceContainer: {
    flexShrink: 1,
    minWidth: 0,
  },
  pricePrefix: {
    fontSize: 9,
    color: Palette.textMuted,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  priceValue: {
    ...Typography.pricePrimary,
    color: Palette.primaryRed,
    fontSize: 14,
  },
  productActionBtn: {
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: 8,
    minHeight: LayoutMetrics.minTouchTarget,
    borderRadius: Radius.button,
    justifyContent: 'center',
    alignItems: 'center',
  },
  productActionBtnCustomize: {
    backgroundColor: Palette.statusDangerBg,
    borderWidth: 1,
    borderColor: 'rgba(185, 28, 28, 0.25)',
  },
  productActionBtnAdd: {
    backgroundColor: Palette.goldenOrange,
  },
  productActionBtnDisabled: {
    backgroundColor: Palette.borderMedium,
  },
  productActionBtnText: {
    fontSize: 11,
    fontWeight: '800',
  },
  productActionBtnTextRed: {
    color: Palette.primaryRed,
  },
  productActionBtnTextYellow: {
    color: Palette.brandCharcoal,
  },
  emptyShelfCard: {
    width: 240,
    backgroundColor: Palette.cardWhite,
    borderRadius: Radius.lg,
    padding: Spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Palette.borderSubtle,
    minHeight: 124,
    ...Shadows.subtle,
  },
  emptyShelfIcon: {
    fontSize: 28,
    marginBottom: Spacing.xs,
  },
  emptyShelfTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.textSecondary,
    textAlign: 'center',
    marginBottom: Spacing.sm,
  },
  emptyShelfBtn: {
    backgroundColor: Palette.primaryRed,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radius.button,
  },
  emptyShelfBtnText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#FFFFFF',
  },

  // 7. DESSERT SHELF CONTAINER
  dessertShelfContainer: {
    marginBottom: Spacing.sm,
  },

  // 8. CAMPUS TRUST CARD
  campusTrustCard: {
    backgroundColor: Palette.cardWhite,
    borderRadius: Radius.lg,
    padding: Spacing.md,
    marginTop: Spacing.sm + 2,
    marginBottom: Spacing.sm + 2,
    borderWidth: 1,
    borderColor: Palette.borderSubtle,
    ...Shadows.card,
  },
  campusTrustHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: Spacing.sm,
  },
  campusTrustEmoji: {
    fontSize: 20,
    marginRight: Spacing.sm,
  },
  campusTrustTitle: {
    fontSize: 13,
    fontWeight: '900',
    color: Palette.brandCharcoal,
  },
  campusTrustSubtitle: {
    fontSize: 11,
    color: Palette.textSecondary,
    marginTop: 1,
  },
  campusDivider: {
    height: 1,
    backgroundColor: Palette.borderSubtle,
    marginVertical: Spacing.sm,
  },
  campusInfoGrid: {
    gap: 6,
  },
  campusInfoItem: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  campusInfoIcon: {
    fontSize: 13,
    marginRight: Spacing.sm,
    width: 18,
    textAlign: 'center',
  },
  campusInfoLabel: {
    fontSize: 9,
    fontWeight: '700',
    color: Palette.textMuted,
    textTransform: 'uppercase',
  },
  campusInfoValue: {
    fontSize: 11,
    fontWeight: '700',
    color: Palette.brandCharcoal,
    marginTop: 1,
  },
  hostelNoticeBox: {
    backgroundColor: Palette.canvasCream,
    borderRadius: Radius.sm,
    padding: Spacing.sm,
    marginTop: Spacing.sm + 2,
    borderWidth: 1,
    borderColor: Palette.borderSubtle,
  },
  hostelNoticeText: {
    fontSize: 10,
    color: Palette.chocolateBrown,
    lineHeight: 14,
    fontWeight: '600',
  },
});
