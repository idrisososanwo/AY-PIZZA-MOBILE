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
import {
  FontFamilies,
  LayoutMetrics,
  Palette,
  Radius,
  Spacing,
  Typography,
} from '../theme';
import { Brand } from '../constants/brand';
import { CATEGORY_FALLBACK_IMAGES, FoodImages, getProductImage } from '../constants/images';
import {
  Product,
  ProductCategory,
  normalizeCategorySlug,
  isProductInCategory,
} from '../types/catalog';
import { CustomerProfile } from '../domains/customer/customer-types';
import { GuestReceiptRecord } from '../domains/order/guest-receipt-store';
import { DeliveryLandmark, FulfillmentType } from '../types/delivery';
import { AYButton, AYIcon, AYIconName, AYSectionHeader } from './ui';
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
    badge: 'STONE-OVEN BAKED',
    secondaryBadge: 'King Jaja',
    title: 'Artisan Oven-Baked Pizza',
    subtitle:
      'Proofed dough rolled daily, rich marinara sauce, and 100% melted mozzarella. Baked fresh right on campus.',
    image: FoodImages.heroBanner,
    actionText: 'Explore Menu',
    actionType: 'menu',
    pills: ['5 Crust Sizes', '•', 'Hostel Delivery'],
  },
  {
    id: 'campus-delivery',
    badge: 'UNILAG DELIVERY',
    secondaryBadge: 'Direct to Hostels',
    title: 'Fast Delivery Across Campus',
    subtitle:
      'Prompt hostel delivery to King Jaja, Moremi, Mariere, Madam Tinubu, Biobaku, El-Kanemi, and all UNILAG faculties.',
    image: FoodImages.bbqChicken,
    actionText: 'Order Delivery',
    actionType: 'menu',
    pills: ['25–35 Mins', '•', 'Live Tracking'],
  },
  {
    id: 'shakes-ice-cream',
    badge: 'DESSERT COUNTER',
    secondaryBadge: 'Real Dairy',
    title: 'Creamy Soft-Serve & Shakes',
    subtitle:
      'Thick, creamy milkshakes crafted with fresh ingredients, plus swirl soft-serve cups with crunchy toppings.',
    image: FoodImages.milkshake,
    actionText: 'View Shakes',
    actionType: 'category',
    categorySlug: 'icecream',
    pills: ['100% Real Dairy', '•', 'Oreo & Vanilla'],
  },
];

export const getCulinaryBadge = (
  product: Product
): { label: string; icon: AYIconName } | null => {
  const name = product.name.toLowerCase();
  const desc = product.description.toLowerCase();
  if (
    name.includes('tikka') ||
    name.includes('sweet chili') ||
    name.includes('chili') ||
    desc.includes('spicy')
  ) {
    return { label: 'Spicy', icon: 'local_pizza' };
  }
  if (name.includes('veggie') || name.includes('margherita')) {
    return { label: 'Vegetarian', icon: 'check_circle' };
  }
  if (product.categorySlug === 'icecream') {
    return { label: 'Real Dairy', icon: 'verified' };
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
  const firstName = customer?.fullName ? customer.fullName.trim().split(/\s+/)[0] || null : null;
  const productCatalog = allProducts && allProducts.length > 0 ? allProducts : popularProducts;

  const displayedProducts =
    selectedCategorySlug && selectedCategorySlug !== 'all'
      ? productCatalog.filter((p) => isProductInCategory(p.categorySlug, selectedCategorySlug)).slice(0, 6)
      : popularProducts.length > 0
        ? popularProducts.slice(0, 6)
        : productCatalog.slice(0, 6);

  const dessertProducts = (allProducts || []).filter(
    (p) => p.categorySlug === 'icecream' && p.isAvailable !== false
  );

  const promoSlides =
    promoSlidesOverride && promoSlidesOverride.length > 0
      ? promoSlidesOverride
      : DEFAULT_PROMO_SLIDES;

  const safeSlideIndex = activeSlideIndex >= 0 ? activeSlideIndex % promoSlides.length : 0;
  const currentSlide = promoSlides[safeSlideIndex] || promoSlides[0] || DEFAULT_PROMO_SLIDES[0];

  const isKitchenOpen =
    typeof isKitchenOpenOverride === 'boolean' ? isKitchenOpenOverride : true;

  const handleSlideAction = (slide: PromoSlide) => {
    if (slide.actionType === 'category' && slide.categorySlug) {
      onSelectCategory(slide.categorySlug);
    } else {
      onExploreMenu();
    }
  };

  // 0. STITCH FULFILLMENT & LANDMARK BAR
  const fulfillmentCard = (
    <View key="fulfillment-card" style={styles.fulfillmentCard} testID="home-fulfillment-card">
      <View style={styles.segmentContainer}>
        <TouchableOpacity
          style={[
            styles.segmentTab,
            isDelivery && styles.segmentTabActive,
          ]}
          onPress={() => onToggleFulfillmentType && onToggleFulfillmentType('delivery')}
          activeOpacity={0.8}
          accessible={true}
          accessibilityRole="button"
          accessibilityLabel="Switch to Delivery mode"
          accessibilityState={{ selected: isDelivery }}
          testID="fulfillment-delivery-btn"
        >
          <AYIcon
            name="local_shipping"
            size={14}
            color={isDelivery ? Palette.warmCream : Palette.textSecondary}
          />
          <Text
            style={[
              styles.segmentLabel,
              isDelivery && styles.segmentLabelActive,
            ]}
          >
            Delivery
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.segmentTab,
            !isDelivery && styles.segmentTabActive,
          ]}
          onPress={() => onToggleFulfillmentType && onToggleFulfillmentType('pickup')}
          activeOpacity={0.8}
          accessible={true}
          accessibilityRole="button"
          accessibilityLabel="Switch to Pickup mode"
          accessibilityState={{ selected: !isDelivery }}
          testID="fulfillment-pickup-btn"
        >
          <AYIcon
            name="storefront"
            size={14}
            color={!isDelivery ? Palette.warmCream : Palette.textSecondary}
          />
          <Text
            style={[
              styles.segmentLabel,
              !isDelivery && styles.segmentLabelActive,
            ]}
          >
            Pickup
          </Text>
        </TouchableOpacity>
      </View>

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
          <View style={styles.locationPinBox}>
            <AYIcon name="near_me" size={15} color={Palette.primaryRed} />
          </View>
          <View style={styles.locationTextContainer}>
            <Text style={styles.locationHeaderTag}>DELIVERY DESTINATION</Text>
            <Text style={styles.locationName} numberOfLines={1}>
              {selectedLandmark ? selectedLandmark.name : 'Select Delivery Landmark'}
            </Text>
            <Text style={styles.locationSubtext} numberOfLines={1}>
              {selectedLandmark
                ? selectedLandmark.isCampus
                  ? `₦${selectedLandmark.fee.toLocaleString()} Flat Campus Delivery • ~25–35 mins`
                  : `₦${selectedLandmark.fee.toLocaleString()} (${selectedLandmark.name}) • ~35–50 mins`
                : 'Select landmark for delivery fee & timing'}
            </Text>
          </View>
          <View style={styles.changeActionBadge}>
            <Text style={styles.changeActionText}>Change</Text>
          </View>
        </TouchableOpacity>
      ) : (
        <View style={styles.locationRow} testID="pickup-location-row">
          <View style={[styles.locationPinBox, styles.locationPinBoxPickup]}>
            <AYIcon name="storefront" size={15} color={Palette.statusSuccess} />
          </View>
          <View style={styles.locationTextContainer}>
            <Text style={[styles.locationHeaderTag, styles.locationHeaderTagPickup]}>
              PICKUP STAND
            </Text>
            <Text style={styles.locationName} numberOfLines={1}>
              {Brand.location.address}
            </Text>
            <Text style={styles.locationSubtext} numberOfLines={1}>
              Free Pickup • Ready for collection at King Jaja in ~15 mins
            </Text>
          </View>
        </View>
      )}
    </View>
  );

  // 1. EDITORIAL GREETING & SEARCH TRIGGER
  const greetingSection = (
    <View key="greeting-section" style={styles.greetingSection}>
      <View style={styles.greetingHeaderRow}>
        <View style={styles.greetingTextColumn}>
          <Text style={styles.greetingSubtitle}>FRESH OVEN-BAKED • UNILAG</Text>
          <Text style={styles.greetingTitle} numberOfLines={1}>
            {firstName ? `Hello, ${firstName}` : 'Welcome to AY Pizza'}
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
        <AYIcon name="search" size={17} color={Palette.textSecondary} />
        <Text style={styles.searchPlaceholder} numberOfLines={1}>
          Search pizzas, shakes, toppings, burgers...
        </Text>
      </TouchableOpacity>
    </View>
  );

  // 2. ACTIVE ORDER LIVE TRACKING STRIP
  const activeOrderCard = latestActiveOrder ? (
    <TouchableOpacity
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
        <View style={styles.activeOrderTextWrap}>
          <Text style={styles.activeOrderTitle} numberOfLines={1}>
            Order #{latestActiveOrder.orderNumber} in Progress
          </Text>
          <Text style={styles.activeOrderSubtitle} numberOfLines={1}>
            Baking fresh at King Jaja oven • Tap to track live
          </Text>
        </View>
      </View>
      <View style={styles.trackBtn}>
        <Text style={styles.trackBtnText}>Track Live</Text>
        <AYIcon name="arrow_forward" size={12} color="#FFFFFF" />
      </View>
    </TouchableOpacity>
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
            const isHorizontal = Math.abs(gestureState.dx) > Math.abs(gestureState.dy);
            const isMovedEnough = Math.abs(gestureState.dx) > 10;
            return isHorizontal && isMovedEnough;
          },
          onPanResponderTerminationRequest: () => false,
          onPanResponderRelease: (_evt, gestureState) => {
            const SWIPE_THRESHOLD = 30;
            if (gestureState.dx < -SWIPE_THRESHOLD) {
              handleNextSlide();
            } else if (gestureState.dx > SWIPE_THRESHOLD) {
              handlePrevSlide();
            }
          },
        })
      : { panHandlers: {} };

  // 3. STITCH TWO-PANE CHOCOLATE HERO BANNER (<= 140dp HEIGHT, FULL PHOTO OPACITY)
  const heroCard = (
    <View
      key="brand-hero-card"
      style={styles.heroCard}
      testID="brand-hero-card"
      {...heroPanResponder.panHandlers}
    >
      <View style={styles.heroSplitRow}>
        <View style={styles.heroLeftPane}>
          <View style={styles.heroBadgeRow}>
            <Text style={styles.heroEyebrowText} numberOfLines={1}>
              {currentSlide.badge}
            </Text>
            {currentSlide.secondaryBadge ? (
              <View style={styles.heroSecondaryBadge}>
                <Text style={styles.heroSecondaryBadgeText} numberOfLines={1}>
                  {currentSlide.secondaryBadge}
                </Text>
              </View>
            ) : null}
          </View>

          <View style={styles.heroCopyBlock}>
            <Text style={styles.heroTitle} numberOfLines={2}>
              {currentSlide.title}
            </Text>
            <Text style={styles.heroSubtitle} numberOfLines={1}>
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
              iconRight={<AYIcon name="arrow_forward" size={12} color="#FFFFFF" strokeWidth={2.2} />}
              onPress={() => handleSlideAction(currentSlide)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              testID="hero-explore-menu-btn"
            />
          </View>
        </View>

        <View style={styles.heroRightPane}>
          <Image
            source={currentSlide.image}
            style={styles.heroImage}
            resizeMode="cover"
          />
        </View>
      </View>

      {promoSlides.length > 1 && (
        <View style={styles.carouselPaginationDots} testID="promo-pagination-dots">
          {promoSlides.map((slide, idx) => (
            <TouchableOpacity
              key={slide.id}
              style={[
                styles.paginationDot,
                idx === safeSlideIndex ? styles.paginationDotActive : styles.paginationDotInactive,
              ]}
              onPress={() => onSelectSlide && onSelectSlide(idx)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel={`View slide ${idx + 1} of ${promoSlides.length}`}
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
      title="Explore by Craving"
      subtitle="Select a section to browse menu items"
      actionText="Full Menu"
      onPressAction={onExploreMenu}
      style={styles.sectionHeaderRow}
    />
  );

  // 5. FOOD CATEGORIES DISCOVERY STRIP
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
          normalizeCategorySlug(selectedCategorySlug) === 'all'
            ? styles.categoryPillActive
            : styles.categoryPillInactive,
        ]}
        onPress={() => onSelectCategory('all')}
        activeOpacity={0.8}
        hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
        accessibilityRole="button"
        accessibilityLabel="All Menu category"
      >
        <View
          style={[
            styles.categoryThumbIconBox,
            normalizeCategorySlug(selectedCategorySlug) === 'all' && styles.categoryThumbIconBoxActive,
          ]}
        >
          <AYIcon
            name="restaurant_menu"
            size={14}
            color={
              normalizeCategorySlug(selectedCategorySlug) === 'all'
                ? Palette.chocolateBrown
                : Palette.primaryRed
            }
          />
        </View>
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
        const norm = normalizeCategorySlug(cat.slug);
        const isSelected = normalizeCategorySlug(selectedCategorySlug) === norm;
        const catThumb = CATEGORY_FALLBACK_IMAGES[norm] || FoodImages.heroBanner;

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
            accessibilityRole="button"
            accessibilityLabel={`${cat.name} category`}
          >
            <Image source={catThumb} style={styles.categoryThumbImg} resizeMode="cover" />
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

  // Shared shelf card builder to avoid duplicating featured & dessert shelf card markup
  const renderShelfCard = (prod: Product, shelfVariant: 'featured' | 'dessert') => {
    const foodImg = getProductImage(prod);
    const hasSizes = prod.sizes && prod.sizes.length > 0;
    const hasCustomizations =
      hasSizes || (prod.customizationGroups && prod.customizationGroups.length > 0);
    const isAvailable = prod.isAvailable;
    const culinaryBadge = getCulinaryBadge(prod);
    const isDessert = shelfVariant === 'dessert';
    const cardKey = isDessert ? `dessert-${prod.id}` : prod.id;
    const cardTestId = isDessert ? `shake-card-${prod.id}` : `product-card-${prod.id}`;
    const btnTestId = isDessert ? `add-shake-btn-${prod.id}` : `add-btn-${prod.id}`;

    return (
      <TouchableOpacity
        key={cardKey}
        style={[
          styles.shelfCard,
          isDessert && styles.shelfCardDessert,
          !isAvailable && styles.shelfCardUnavailable,
        ]}
        onPress={() => onOpenProductDetail(prod)}
        activeOpacity={0.88}
        accessible={true}
        accessibilityRole="button"
        accessibilityLabel={`${prod.name}, ₦${prod.basePrice.toLocaleString()}, ${isAvailable ? 'In stock' : 'Sold out'}. Tap to view details.`}
        accessibilityHint="Opens product details"
        testID={cardTestId}
      >
        <View style={styles.shelfImageContainer}>
          <Image source={foodImg} style={styles.shelfProductImage} resizeMode="cover" />
          <View style={isAvailable ? styles.stockBadge : styles.outOfStockBadge}>
            <Text style={isAvailable ? styles.stockBadgeText : styles.outOfStockBadgeText}>
              {isAvailable ? 'In Stock' : 'Sold Out'}
            </Text>
          </View>
          {culinaryBadge && isAvailable && (
            <View style={styles.culinaryBadge}>
              <AYIcon name={culinaryBadge.icon} size={10} color={Palette.goldenOrange} />
              <Text style={styles.culinaryBadgeText}>{culinaryBadge.label}</Text>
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
                {hasCustomizations ? 'From' : 'Price'}
              </Text>
              <Text style={styles.priceValue} numberOfLines={1}>
                ₦{prod.basePrice.toLocaleString()}
              </Text>
            </View>

            <TouchableOpacity
              style={[
                styles.productActionBtn,
                !isAvailable
                  ? styles.productActionBtnDisabled
                  : hasCustomizations
                  ? styles.productActionBtnCustomize
                  : styles.productActionBtnAdd,
              ]}
              onPress={(e) => {
                e?.stopPropagation?.();
                onOpenCustomizer(prod);
              }}
              disabled={!isAvailable}
              activeOpacity={0.82}
              accessible={true}
              accessibilityRole="button"
              accessibilityLabel={
                !isAvailable
                  ? `${prod.name} is unavailable`
                  : hasCustomizations
                  ? `Customize ${prod.name}`
                  : `Add ${prod.name} to cart`
              }
              accessibilityHint={
                hasCustomizations ? 'Opens customization modal' : 'Adds product to cart'
              }
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              testID={btnTestId}
            >
              {isAvailable && hasCustomizations && (
                <AYIcon name="tune" size={12} color="#FFFFFF" strokeWidth={2.2} />
              )}
              {isAvailable && !hasCustomizations && (
                <AYIcon name="add" size={12} color={Palette.brandCharcoal} strokeWidth={2.4} />
              )}
              <Text
                style={[
                  styles.productActionBtnText,
                  !isAvailable
                    ? styles.productActionBtnTextMuted
                    : hasCustomizations
                    ? styles.productActionBtnTextLight
                    : styles.productActionBtnTextDark,
                ]}
              >
                {!isAvailable ? 'Unavailable' : hasCustomizations ? 'Customize' : 'Add'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  // 6. FEATURED MENU / CAMPUS BESTSELLERS SECTION HEADER
  const featuredHeader = (
    <AYSectionHeader
      key="featured-header"
      title={
        selectedCategorySlug === 'all'
          ? 'Campus Bestsellers'
          : categories.find((c) => c.slug === selectedCategorySlug)?.name || 'Featured Items'
      }
      subtitle="Freshly prepared to order at King Jaja stand"
      actionText="View All"
      onPressAction={onExploreMenu}
      style={[styles.sectionHeaderRow, { marginTop: Spacing.md }]}
    />
  );

  // 7. SHELF 1: CAMPUS BESTSELLERS
  const productGrid = (
    <ScrollView
      key="home-product-grid"
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.horizontalShelfContent}
      testID="home-product-grid"
    >
      {displayedProducts.length > 0 ? (
        displayedProducts.map((prod) => renderShelfCard(prod, 'featured'))
      ) : (
        <View style={styles.emptyShelfCard} testID="home-empty-products">
          <AYIcon name="local_pizza" size={26} color={Palette.primaryRed} />
          <Text style={styles.emptyShelfTitle}>No products found in this category</Text>
          <TouchableOpacity
            style={styles.emptyShelfBtn}
            onPress={onExploreMenu}
            activeOpacity={0.82}
            accessibilityRole="button"
            accessibilityLabel="Explore Full Menu"
          >
            <Text style={styles.emptyShelfBtnText}>Explore Full Menu</Text>
            <AYIcon name="arrow_forward" size={12} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
      )}
    </ScrollView>
  );

  // 8. SHELF 2: CREAMY SHAKES & CONES (DESSERT COUNTER WARM AMBER)
  const hasDessertShelf = dessertProducts.length > 0 && selectedCategorySlug === 'all';
  const dessertShelf = hasDessertShelf ? (
    <View key="dessert-shelf-container" style={styles.dessertShelfContainer}>
      <AYSectionHeader
        title="Creamy Shakes & Cones"
        subtitle="Dessert Counter • Thick shakes & 100% real dairy soft-serve"
        actionText="View Bar"
        onPressAction={() => onSelectCategory('icecream')}
        style={[styles.sectionHeaderRow, { marginTop: Spacing.lg }]}
      />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.horizontalShelfContent}
        testID="home-shakes-shelf"
      >
        {dessertProducts.map((prod) => renderShelfCard(prod, 'dessert'))}
      </ScrollView>
    </View>
  ) : null;

  // 9. UNILAG CAMPUS TRUST & OPERATIONAL INFO
  const campusTrustCard = (
    <View key="campus-trust-card" style={styles.campusTrustCard} testID="campus-trust-card">
      <View style={styles.campusTrustHeader}>
        <View style={styles.campusTrustIconBox}>
          <AYIcon name="storefront" size={20} color={Palette.warmCream} />
        </View>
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
          <View style={styles.campusInfoIconBox}>
            <AYIcon name="location_on" size={14} color={Palette.primaryRed} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.campusInfoLabel}>Location</Text>
            <Text style={styles.campusInfoValue}>{Brand.location.address}</Text>
          </View>
        </View>

        <View style={styles.campusInfoItem}>
          <View style={styles.campusInfoIconBox}>
            <AYIcon name="hourglass_top" size={14} color={Palette.chocolateBrown} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.campusInfoLabel}>Hours</Text>
            <Text style={styles.campusInfoValue}>10:00 AM – 9:00 PM WAT (Daily)</Text>
          </View>
        </View>

        <View style={styles.campusInfoItem}>
          <View style={styles.campusInfoIconBox}>
            <AYIcon name="call" size={14} color={Palette.chocolateBrown} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.campusInfoLabel}>Direct Line / WhatsApp</Text>
            <Text style={styles.campusInfoValue}>{Brand.contact.phone}</Text>
          </View>
        </View>
      </View>

      <View style={styles.hostelNoticeBox}>
        <AYIcon name="local_shipping" size={15} color={Palette.chocolateBrown} />
        <Text style={styles.hostelNoticeText}>
          Prompt hostel delivery across King Jaja, Mariere, Moremi, Madam Tinubu, Biobaku, El-Kanemi, and all UNILAG faculties.
        </Text>
      </View>
    </View>
  );

  // Bottom spacer keeps scroll child indices predictable with zero trailing void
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
        { paddingBottom: cartItemCount > 0 ? 100 : 24 },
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
    paddingBottom: 24,
  },

  // 0. COMPACT STITCH FULFILLMENT BAR
  fulfillmentCard: {
    backgroundColor: Palette.cardWarmIvory,
    borderRadius: Radius.md,
    padding: Spacing.sm,
    marginBottom: Spacing.sm,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
  },
  segmentContainer: {
    flexDirection: 'row',
    backgroundColor: Palette.surfaceContainer,
    borderRadius: Radius.sm,
    padding: 3,
    marginBottom: Spacing.xs + 2,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    gap: 3,
  },
  segmentTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    minHeight: LayoutMetrics.minTouchTarget,
    borderRadius: Radius.smTight,
    gap: Spacing.xs + 1,
  },
  segmentTabActive: {
    backgroundColor: Palette.chocolateBrown,
  },
  segmentLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.textSecondary,
  },
  segmentLabelActive: {
    color: Palette.warmCream,
    fontWeight: '700',
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.canvasCream,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    paddingVertical: 6,
    paddingHorizontal: Spacing.sm,
    minHeight: LayoutMetrics.minTouchTarget,
  },
  locationPinBox: {
    width: 28,
    height: 28,
    borderRadius: Radius.smTight,
    backgroundColor: Palette.primaryRedSoft,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: Spacing.sm,
  },
  locationPinBoxPickup: {
    backgroundColor: Palette.statusSuccessBg,
  },
  locationTextContainer: {
    flex: 1,
    minWidth: 0,
    marginRight: Spacing.xs,
  },
  locationHeaderTag: {
    fontSize: 9,
    fontWeight: '800',
    color: Palette.primaryRed,
    letterSpacing: 0.5,
  },
  locationHeaderTagPickup: {
    color: Palette.statusSuccess,
  },
  locationName: {
    fontSize: 12.5,
    fontWeight: '700',
    color: Palette.chocolateBrown,
    marginTop: 1,
  },
  locationSubtext: {
    fontSize: 10.5,
    color: Palette.textSecondary,
    marginTop: 1,
    fontWeight: '500',
    fontVariant: FontFamilies.tabularVariant,
  },
  changeActionBadge: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    borderRadius: Radius.smTight,
    backgroundColor: Palette.cardWarmIvory,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    justifyContent: 'center',
    alignItems: 'center',
  },
  changeActionText: {
    fontSize: 11,
    fontWeight: '700',
    color: Palette.primaryRed,
  },

  // 1. GREETING & SEARCH
  greetingSection: {
    marginBottom: Spacing.sm,
  },
  greetingHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.xs + 2,
  },
  greetingTextColumn: {
    flex: 1,
    minWidth: 0,
    marginRight: Spacing.sm,
  },
  greetingSubtitle: {
    ...Typography.labelSm,
    color: Palette.primaryRed,
  },
  greetingTitle: {
    fontFamily: FontFamilies.displaySemiBold,
    fontSize: 20,
    lineHeight: 25,
    color: Palette.chocolateBrown,
    letterSpacing: -0.2,
    includeFontPadding: false,
    marginTop: 1,
  },
  kitchenStatusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.statusSuccessBg,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: Radius.smTight,
    borderWidth: 1,
    borderColor: 'rgba(40, 122, 75, 0.25)',
    flexShrink: 0,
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
    fontWeight: '700',
    color: Palette.statusSuccess,
  },
  kitchenStatusClosedText: {
    color: Palette.textMuted,
  },
  searchBarButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Palette.cardWarmIvory,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    minHeight: LayoutMetrics.minTouchTarget,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
  },
  searchPlaceholder: {
    fontSize: 12.5,
    color: Palette.textMuted,
    fontWeight: '500',
    flex: 1,
  },

  // 2. ACTIVE ORDER BANNER
  activeOrderCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: Palette.chocolateBrown,
    borderRadius: Radius.md,
    padding: Spacing.sm + 2,
    marginBottom: Spacing.sm,
    minHeight: 48,
    borderWidth: 1,
    borderColor: Palette.chocolateBrown,
    gap: Spacing.sm,
  },
  activeOrderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    minWidth: 0,
  },
  pulsingIndicator: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Palette.goldenOrange,
    marginRight: Spacing.sm,
  },
  activeOrderTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  activeOrderTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    color: Palette.warmCream,
    fontVariant: FontFamilies.tabularVariant,
  },
  activeOrderSubtitle: {
    fontSize: 10.5,
    color: 'rgba(255, 247, 230, 0.8)',
    marginTop: 1,
  },
  trackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Palette.primaryRed,
    paddingVertical: 6,
    paddingHorizontal: Spacing.sm + 2,
    borderRadius: Radius.smTight,
    flexShrink: 0,
  },
  trackBtnText: {
    color: '#FFFFFF',
    fontSize: 10.5,
    fontWeight: '700',
  },

  // 3. STITCH TWO-PANE EDITORIAL HERO
  heroCard: {
    width: '100%',
    alignSelf: 'stretch',
    height: 138,
    borderRadius: Radius.lg,
    overflow: 'hidden',
    marginBottom: Spacing.md,
    backgroundColor: Palette.chocolateBrown,
    borderWidth: 1,
    borderColor: Palette.chocolateBrown,
    position: 'relative',
  },
  heroSplitRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  heroLeftPane: {
    flex: 7,
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.sm + 2,
    paddingBottom: Spacing.md,
    justifyContent: 'space-between',
    minWidth: 0,
  },
  heroRightPane: {
    flex: 5,
    position: 'relative',
    backgroundColor: Palette.surfaceContainer,
  },
  heroImage: {
    width: '100%',
    height: '100%',
    opacity: 1,
  },
  heroBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  heroEyebrowText: {
    fontSize: 9,
    fontWeight: '800',
    color: Palette.goldenOrange,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    flexShrink: 1,
  },
  heroSecondaryBadge: {
    backgroundColor: 'rgba(255, 247, 230, 0.14)',
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: Radius.xs,
  },
  heroSecondaryBadgeText: {
    fontSize: 8,
    fontWeight: '700',
    color: Palette.warmCream,
  },
  heroCopyBlock: {
    marginVertical: 2,
  },
  heroTitle: {
    fontFamily: FontFamilies.displaySemiBold,
    fontSize: 16,
    lineHeight: 20,
    color: Palette.warmCream,
    letterSpacing: -0.2,
    includeFontPadding: false,
  },
  heroSubtitle: {
    fontSize: 10.5,
    color: 'rgba(255, 247, 230, 0.85)',
    lineHeight: 13.5,
    fontWeight: '400',
    marginTop: 2,
  },
  heroFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
  },
  heroActionBtn: {
    backgroundColor: Palette.primaryRed,
    paddingHorizontal: Spacing.sm + 3,
    paddingVertical: 5,
    minHeight: 30,
    borderRadius: Radius.smTight,
    shadowOpacity: 0,
    elevation: 0,
  },
  heroActionText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  carouselPaginationDots: {
    position: 'absolute',
    bottom: 4,
    left: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    zIndex: 10,
  },
  paginationDot: {
    height: 3,
    borderRadius: 2,
    backgroundColor: Palette.warmCream,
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

  // 4. CATEGORIES
  sectionHeaderRow: {
    marginBottom: Spacing.xs + 2,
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
    paddingVertical: 6,
    paddingHorizontal: Spacing.sm + 2,
    minHeight: 40,
    borderRadius: Radius.sm,
    gap: 6,
  },
  categoryPillInactive: {
    backgroundColor: Palette.cardWarmIvory,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
  },
  categoryPillActive: {
    backgroundColor: Palette.chocolateBrown,
    borderWidth: 1,
    borderColor: Palette.chocolateBrown,
  },
  categoryThumbIconBox: {
    width: 24,
    height: 24,
    borderRadius: Radius.smTight,
    backgroundColor: Palette.surfaceContainer,
    justifyContent: 'center',
    alignItems: 'center',
  },
  categoryThumbIconBoxActive: {
    backgroundColor: Palette.warmCream,
  },
  categoryThumbImg: {
    width: 24,
    height: 24,
    borderRadius: Radius.smTight,
  },
  categoryLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.chocolateBrown,
  },
  categoryLabelActive: {
    color: Palette.warmCream,
    fontWeight: '700',
  },

  // 5. HORIZONTAL PRODUCT DISCOVERY SHELVES
  horizontalShelfContent: {
    gap: Spacing.md,
    paddingVertical: 2,
    paddingRight: Spacing.sm + 2,
  },
  shelfCard: {
    width: 224,
    backgroundColor: Palette.cardWarmIvory,
    borderRadius: Radius.md,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
  },
  shelfCardDessert: {
    backgroundColor: Palette.amberSoft,
  },
  shelfCardUnavailable: {
    opacity: 0.62,
  },
  shelfImageContainer: {
    width: '100%',
    height: 124,
    position: 'relative',
    backgroundColor: Palette.surfaceContainer,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(211, 195, 192, 0.5)',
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
    fontSize: 8.5,
    fontWeight: '800',
    color: '#FFFFFF',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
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
    fontSize: 8.5,
    fontWeight: '800',
    color: '#FFFFFF',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  culinaryBadge: {
    position: 'absolute',
    bottom: 6,
    left: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(62, 39, 35, 0.9)',
    paddingHorizontal: 6,
    paddingVertical: 2.5,
    borderRadius: Radius.xs,
  },
  culinaryBadgeText: {
    fontSize: 9,
    fontWeight: '700',
    color: Palette.warmCream,
  },
  shelfCardBody: {
    padding: Spacing.sm + 2,
    justifyContent: 'space-between',
    minHeight: 88,
  },
  shelfProductTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: Palette.chocolateBrown,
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
    color: Palette.chocolateBrown,
    fontSize: 13.5,
    fontWeight: '700',
  },
  productActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 6,
    minHeight: 36,
    borderRadius: Radius.smTight,
  },
  productActionBtnCustomize: {
    backgroundColor: Palette.primaryRed,
  },
  productActionBtnAdd: {
    backgroundColor: Palette.goldenOrange,
  },
  productActionBtnDisabled: {
    backgroundColor: Palette.surfaceContainerHigh,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
  },
  productActionBtnText: {
    fontSize: 11,
    fontWeight: '700',
  },
  productActionBtnTextLight: {
    color: '#FFFFFF',
  },
  productActionBtnTextDark: {
    color: Palette.brandCharcoal,
    fontWeight: '800',
  },
  productActionBtnTextMuted: {
    color: Palette.textMuted,
  },
  emptyShelfCard: {
    width: 240,
    backgroundColor: Palette.cardWarmIvory,
    borderRadius: Radius.md,
    padding: Spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    minHeight: 124,
    gap: Spacing.xs + 2,
  },
  emptyShelfTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.textSecondary,
    textAlign: 'center',
  },
  emptyShelfBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Palette.primaryRed,
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    minHeight: 38,
    borderRadius: Radius.smTight,
  },
  emptyShelfBtnText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },

  // 6. DESSERT SHELF CONTAINER
  dessertShelfContainer: {
    marginBottom: Spacing.sm,
  },

  // 7. CAMPUS TRUST CARD
  campusTrustCard: {
    backgroundColor: Palette.cardWarmIvory,
    borderRadius: Radius.md,
    padding: Spacing.md,
    marginTop: Spacing.md,
    marginBottom: Spacing.sm,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
  },
  campusTrustHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm + 2,
  },
  campusTrustIconBox: {
    width: 38,
    height: 38,
    borderRadius: Radius.sm,
    backgroundColor: Palette.chocolateBrown,
    justifyContent: 'center',
    alignItems: 'center',
  },
  campusTrustTitle: {
    fontFamily: FontFamilies.displaySemiBold,
    fontSize: 16,
    lineHeight: 21,
    color: Palette.chocolateBrown,
    includeFontPadding: false,
  },
  campusTrustSubtitle: {
    fontSize: 11.5,
    color: Palette.textSecondary,
    marginTop: 2,
  },
  campusDivider: {
    height: 1,
    backgroundColor: Palette.hairlineWarm,
    marginVertical: Spacing.sm + 2,
  },
  campusInfoGrid: {
    gap: 8,
  },
  campusInfoItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  campusInfoIconBox: {
    width: 28,
    height: 28,
    borderRadius: Radius.smTight,
    backgroundColor: Palette.surfaceContainer,
    justifyContent: 'center',
    alignItems: 'center',
  },
  campusInfoLabel: {
    fontSize: 9.5,
    fontWeight: '700',
    color: Palette.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  campusInfoValue: {
    fontSize: 11.5,
    fontWeight: '700',
    color: Palette.chocolateBrown,
    marginTop: 1,
    fontVariant: FontFamilies.tabularVariant,
  },
  hostelNoticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Palette.surfaceContainer,
    borderRadius: Radius.sm,
    padding: Spacing.sm,
    marginTop: Spacing.sm + 2,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
  },
  hostelNoticeText: {
    flex: 1,
    fontSize: 10.5,
    color: Palette.chocolateBrown,
    lineHeight: 14,
    fontWeight: '600',
  },
});
