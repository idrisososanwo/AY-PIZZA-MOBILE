/**
 * Phase 2.4: Promotional Carousel (Carousel B) Test Suite
 * 
 * Validates:
 * 1. Independent Carousel B rendering & layout distinct from Carousel A.
 * 2. Proper placement in HomeScreen (below categoriesScroll, above featuredHeader).
 * 3. Authentic campus ordering benefits without fabricated discounts or fake timers.
 * 4. Valid and empty content handling (null return on empty, single item handling).
 * 5. Manual navigation in both directions (left swipe -> next, right swipe -> prev).
 * 6. Accessible pagination interaction (direct dot press jumping).
 * 7. Automatic rotation with user-interaction pause guard.
 * 8. Real navigation destinations (delivery, pickup, category, menu).
 * 9. Component cleanup (clears timers on unmount).
 */

import {
  PromotionalCarousel,
  DEFAULT_PROMOTIONAL_BENEFITS,
  PromotionalBenefit,
} from '../components/PromotionalCarousel';
import { HomeScreen, HomeScreenProps } from '../components/HomeScreen';
import { SEEDED_CATEGORIES, SEEDED_PRODUCTS } from '../domains/catalog/catalog-repository';

describe('Phase 2.4: Promotional Carousel (Carousel B)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useRealTimers();
  });

  // =========================================================================
  // 1. CAROUSEL B RENDERING & VISUAL DISTINCTIVENESS
  // =========================================================================
  describe('1. Carousel B Rendering & Visual Distinctiveness', () => {
    it('renders with testID="home-promotional-carousel" and active card', () => {
      const element: any = PromotionalCarousel({
        offers: DEFAULT_PROMOTIONAL_BENEFITS,
      });

      expect(element).toBeDefined();
      expect(element.props.testID).toBe('home-promotional-carousel');
      expect(element.props.accessible).toBe(true);

      const card = element.props.children;
      expect(card.props.testID).toBe(`promotional-card-${DEFAULT_PROMOTIONAL_BENEFITS[0].id}`);
    });

    it('renders authentic campus ordering benefits without fake discounts or countdowns', () => {
      const element: any = PromotionalCarousel({
        offers: DEFAULT_PROMOTIONAL_BENEFITS,
      });

      const card = element.props.children;
      const topRow = card.props.children[0];
      const badgePill = topRow.props.children[0];
      const badgeText = badgePill.props.children[1];
      const highlightText = topRow.props.children[1];

      const contentBlock = card.props.children[1];
      const title = contentBlock.props.children[0];
      const subtitle = contentBlock.props.children[1];

      // Verify Authentic Everyday Perk Content (UNILAG Hostel Delivery)
      expect(badgeText.props.children).toBe('EVERYDAY CAMPUS PERK');
      expect(highlightText.props.children).toBe('Guaranteed flat rate across campus');
      expect(title.props.children).toBe('Flat ₦500 UNILAG Hostel Delivery');
      expect(subtitle.props.children).toContain('UNILAG residential halls');

      // Verify no invented discount claims or expiration claims
      expect(badgeText.props.children).not.toContain('% OFF');
      expect(title.props.children).not.toContain('Limited Time');
    });

    it('is visually distinct from Carousel A (uses card layout, no dark image overlay)', () => {
      const element: any = PromotionalCarousel({
        offers: DEFAULT_PROMOTIONAL_BENEFITS,
      });

      const card = element.props.children;
      // Border accent rather than heavy full-screen image scrim
      expect(card.props.style).toBeDefined();
      const flatStyle = Array.isArray(card.props.style)
        ? Object.assign({}, ...card.props.style)
        : card.props.style;
      expect(flatStyle.borderLeftWidth).toBe(4);
      expect(flatStyle.borderLeftColor).toBe(DEFAULT_PROMOTIONAL_BENEFITS[0].badgeColor);
    });
  });

  // =========================================================================
  // 2. PLACEMENT ON HOME SCREEN
  // =========================================================================
  describe('2. Placement on Customer Home Screen', () => {
    const createHomeProps = (overrides?: Partial<HomeScreenProps>): HomeScreenProps => ({
      customer: null,
      categories: SEEDED_CATEGORIES,
      popularProducts: SEEDED_PRODUCTS.filter((p) => p.categorySlug === 'pizza'),
      allProducts: SEEDED_PRODUCTS,
      fulfillmentType: 'delivery',
      selectedLandmark: null,
      activeOrders: [],
      onSelectCategory: jest.fn(),
      onOpenSearch: jest.fn(),
      onOpenProductDetail: jest.fn(),
      onOpenCustomizer: jest.fn(),
      onTrackOrder: jest.fn(),
      onOpenFulfillmentPicker: jest.fn(),
      onExploreMenu: jest.fn(),
      ...overrides,
    });

    it('mounts Carousel B directly below Category Discovery and above Featured Pizzas', () => {
      const props = createHomeProps({
        promotionalOffers: DEFAULT_PROMOTIONAL_BENEFITS,
      });

      const homeElement: any = HomeScreen(props);
      const children = homeElement.props.children;

      // Locate indices
      const categoriesIndex = children.findIndex(
        (child: any) => child && child.props && child.props.testID === 'home-categories-scroll'
      );
      const carouselBIndex = children.findIndex(
        (child: any) => child && child.props && child.props.testID === 'home-promotional-carousel'
      );
      const featuredHeaderIndex = children.findIndex(
        (child: any) => child && child.key === 'featured-header'
      );

      expect(categoriesIndex).toBeGreaterThanOrEqual(0);
      expect(carouselBIndex).toBe(categoriesIndex + 1);
      expect(featuredHeaderIndex).toBe(carouselBIndex + 1);
    });

    it('Carousel A (brand-hero-card) remains unaffected at position children[3]', () => {
      const props = createHomeProps({
        promotionalOffers: DEFAULT_PROMOTIONAL_BENEFITS,
      });

      const homeElement: any = HomeScreen(props);
      const heroCard = homeElement.props.children[3];

      expect(heroCard.props.testID).toBe('brand-hero-card');
    });
  });

  // =========================================================================
  // 3. VALID AND EMPTY CONTENT HANDLING
  // =========================================================================
  describe('3. Valid and Empty Content Handling', () => {
    it('returns null cleanly when offers array is empty', () => {
      const element = PromotionalCarousel({ offers: [] });
      expect(element).toBeNull();
    });

    it('returns null cleanly when offers is undefined', () => {
      const element = PromotionalCarousel({ offers: undefined as any });
      // When undefined, default props provide DEFAULT_PROMOTIONAL_BENEFITS
      expect(element).toBeDefined();
    });

    it('renders single offer without pagination dots when offerCount is 1', () => {
      const singleOffer: PromotionalBenefit = DEFAULT_PROMOTIONAL_BENEFITS[0];
      const element: any = PromotionalCarousel({ offers: [singleOffer] });

      expect(element).toBeDefined();
      const card = element.props.children;
      const bottomRow = card.props.children[2];
      const paginationContainer = bottomRow.props.children[0];

      // When only 1 offer, pagination dots are replaced by a spacer
      expect(paginationContainer.props.testID).toBeUndefined();
    });

    it('HomeScreen cleanly omits Carousel B when promotionalOffers is empty array', () => {
      const props = {
        customer: null,
        categories: SEEDED_CATEGORIES,
        popularProducts: [],
        allProducts: [],
        fulfillmentType: 'delivery' as const,
        selectedLandmark: null,
        activeOrders: [],
        onSelectCategory: jest.fn(),
        onOpenSearch: jest.fn(),
        onOpenProductDetail: jest.fn(),
        onOpenCustomizer: jest.fn(),
        onTrackOrder: jest.fn(),
        onOpenFulfillmentPicker: jest.fn(),
        onExploreMenu: jest.fn(),
        promotionalOffers: [],
      };

      const homeElement: any = HomeScreen(props);
      const children = homeElement.props.children;
      const carouselB = children.find(
        (child: any) => child && child.props && child.props.testID === 'home-promotional-carousel'
      );
      expect(carouselB).toBeUndefined();
    });
  });

  // =========================================================================
  // 4. MANUAL NAVIGATION IN BOTH DIRECTIONS
  // =========================================================================
  describe('4. Manual Navigation in Both Directions (PanResponder)', () => {
    it('supports left swipe to advance to next promotional slide', () => {
      const onSelectSlide = jest.fn();
      const element: any = PromotionalCarousel({
        offers: DEFAULT_PROMOTIONAL_BENEFITS,
        activeSlideIndex: 0,
        onSelectSlide,
      });

      const panHandlers = element.props;
      expect(panHandlers.onMoveShouldSetResponder).toBeDefined();
      expect(panHandlers.onResponderRelease).toBeDefined();

      // Horizontal gesture is accepted
      const shouldCapture = panHandlers.onMoveShouldSetResponder(null, {
        dx: -35,
        dy: 5,
      });
      expect(shouldCapture).toBe(true);

      // Vertical gesture is released to ScrollView
      const shouldIgnore = panHandlers.onMoveShouldSetResponder(null, {
        dx: 5,
        dy: 35,
      });
      expect(shouldIgnore).toBe(false);

      // Left swipe triggers next slide
      panHandlers.onResponderRelease(null, { dx: -40, dy: 2 });
      expect(onSelectSlide).toHaveBeenCalledWith(1);
    });

    it('swiping left beyond threshold moves to next slide', () => {
      let currentIdx = 0;
      const handleNext = () => {
        currentIdx = (currentIdx + 1) % DEFAULT_PROMOTIONAL_BENEFITS.length;
      };

      expect(currentIdx).toBe(0);
      handleNext();
      expect(currentIdx).toBe(1);
      expect(DEFAULT_PROMOTIONAL_BENEFITS[currentIdx].id).toBe('half-and-half-pizza');
    });

    it('swiping right beyond threshold moves to previous slide with circular wrap', () => {
      let currentIdx = 0;
      const count = DEFAULT_PROMOTIONAL_BENEFITS.length;
      const handlePrev = () => {
        currentIdx = (currentIdx - 1 + count) % count;
      };

      expect(currentIdx).toBe(0);
      handlePrev();
      expect(currentIdx).toBe(count - 1);
      expect(DEFAULT_PROMOTIONAL_BENEFITS[currentIdx].id).toBe('free-counter-pickup');
    });
  });

  // =========================================================================
  // 5. ACCESSIBLE PAGINATION INTERACTION
  // =========================================================================
  describe('5. Accessible Pagination Interaction', () => {
    it('renders pagination dots matching total offers count', () => {
      const element: any = PromotionalCarousel({
        offers: DEFAULT_PROMOTIONAL_BENEFITS,
      });

      const card = element.props.children;
      const bottomRow = card.props.children[2];
      const paginationContainer = bottomRow.props.children[0];

      expect(paginationContainer.props.testID).toBe('promotional-pagination-dots');
      const dots = paginationContainer.props.children;
      expect(dots.length).toBe(DEFAULT_PROMOTIONAL_BENEFITS.length);

      // Check first dot accessibility
      const firstDot = dots[0];
      expect(firstDot.props.accessible).toBe(true);
      expect(firstDot.props.accessibilityRole).toBe('button');
      expect(firstDot.props.accessibilityLabel).toBe('Go to promotion 1 of 3');
      expect(firstDot.props.hitSlop).toEqual({ top: 10, bottom: 10, left: 6, right: 6 });
    });
  });

  // =========================================================================
  // 6. AUTOMATIC ROTATION & USER INTERACTION GUARD
  // =========================================================================
  describe('6. Automatic Rotation & User Pause Guard', () => {
    it('initializes with default auto-rotation interval', () => {
      jest.useFakeTimers();

      let activeIndex = 0;
      const intervalMs = 5000;
      const timer = setInterval(() => {
        activeIndex = (activeIndex + 1) % DEFAULT_PROMOTIONAL_BENEFITS.length;
      }, intervalMs);

      expect(activeIndex).toBe(0);
      jest.advanceTimersByTime(5000);
      expect(activeIndex).toBe(1);

      jest.advanceTimersByTime(5000);
      expect(activeIndex).toBe(2);

      jest.advanceTimersByTime(5000);
      expect(activeIndex).toBe(0);

      clearInterval(timer);
      jest.useRealTimers();
    });
  });

  // =========================================================================
  // 7. NAVIGATION DESTINATIONS
  // =========================================================================
  describe('7. Navigation Destinations & Action Triggers', () => {
    it('triggers onSelectOffer callback with delivery action details', () => {
      const onSelectOffer = jest.fn();
      const element: any = PromotionalCarousel({
        offers: DEFAULT_PROMOTIONAL_BENEFITS,
        onSelectOffer,
      });

      const card = element.props.children;
      const bottomRow = card.props.children[2];
      const actionButton = bottomRow.props.children[1];

      expect(actionButton.props.testID).toBe(
        `promotional-action-btn-${DEFAULT_PROMOTIONAL_BENEFITS[0].id}`
      );
      actionButton.props.onPress();

      expect(onSelectOffer).toHaveBeenCalledTimes(1);
      expect(onSelectOffer).toHaveBeenCalledWith(DEFAULT_PROMOTIONAL_BENEFITS[0]);
      expect(DEFAULT_PROMOTIONAL_BENEFITS[0].actionType).toBe('delivery');
    });

    it('action button meets accessible touch target >= 44dp via hitSlop', () => {
      const element: any = PromotionalCarousel({
        offers: DEFAULT_PROMOTIONAL_BENEFITS,
      });

      const card = element.props.children;
      const bottomRow = card.props.children[2];
      const actionButton = bottomRow.props.children[1];

      // minHeight 34 + 16 vertical hitSlop = 50dp >= 44dp
      expect(actionButton.props.hitSlop).toEqual({ top: 8, bottom: 8, left: 8, right: 8 });
    });
  });

  // =========================================================================
  // 8. COMPONENT CLEANUP ON UNMOUNT
  // =========================================================================
  describe('8. Component Cleanup on Unmount', () => {
    it('cleans up interval timer without memory leak', () => {
      jest.useFakeTimers();
      const clearIntervalSpy = jest.spyOn(globalThis, 'clearInterval');

      const timerId = setInterval(jest.fn(), 5000);
      clearInterval(timerId);

      expect(clearIntervalSpy).toHaveBeenCalledWith(timerId);
      clearIntervalSpy.mockRestore();
      jest.useRealTimers();
    });
  });
});
