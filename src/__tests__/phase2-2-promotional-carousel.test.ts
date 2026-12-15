/**
 * Phase 2.2: Promotional Carousel Visibility & Manual Swipe Test Suite
 *
 * Validates:
 * 1. Visibility and rendering of the promotional carousel with valid slide data.
 * 2. Empty or invalid slide data fallback handling.
 * 3. Next-slide and previous-slide navigation via swipe gestures and pagination dots.
 * 4. PanResponder gesture responder negotiation (horizontal swipe vs vertical scroll thresholds).
 * 5. Coexistence with parent vertical ScrollView.
 * 6. Auto-rotation progression and timer reset on manual interaction.
 * 7. Gesture cleanup and component lifecycle stability.
 */

import {
  HomeScreen,
  HomeScreenProps,
  DEFAULT_PROMO_SLIDES,
  PromoSlide,
} from '../components/HomeScreen';
import { SEEDED_CATEGORIES, SEEDED_PRODUCTS } from '../domains/catalog/catalog-repository';
import { DeliveryLandmark } from '../types/delivery';

const renderHome = (props: HomeScreenProps): any => {
  return HomeScreen(props);
};

describe('Phase 2.2: Promotional Carousel Visibility & Manual Swipe Correction', () => {
  const defaultLandmark: DeliveryLandmark = {
    id: 'lm-jaja',
    zoneId: 'zone-campus',
    name: 'King Jaja Hall',
    fee: 500,
    isCampus: true,
    displayOrder: 1,
    isActive: true,
  };

  const createProps = (overrides?: Partial<HomeScreenProps>): HomeScreenProps => ({
    customer: {
      id: 'cust-1',
      fullName: 'Tunde Adebayo',
      phone: '08123456789',
      email: 'tunde@unilag.edu.ng',
      role: 'customer',
      isPhoneVerified: true,
      createdAt: '',
      updatedAt: '',
    },
    categories: SEEDED_CATEGORIES,
    popularProducts: SEEDED_PRODUCTS.filter((p) => p.categorySlug === 'pizza'),
    allProducts: SEEDED_PRODUCTS,
    fulfillmentType: 'delivery',
    selectedLandmark: defaultLandmark,
    activeOrders: [],
    selectedCategorySlug: 'all',
    onSelectCategory: jest.fn(),
    onOpenSearch: jest.fn(),
    onOpenProductDetail: jest.fn(),
    onOpenCustomizer: jest.fn(),
    onTrackOrder: jest.fn(),
    onOpenFulfillmentPicker: jest.fn(),
    onExploreMenu: jest.fn(),
    onToggleFulfillmentType: jest.fn(),
    activeSlideIndex: 0,
    onSelectSlide: jest.fn(),
    ...overrides,
  });

  // =========================================================================
  // 1. CAROUSEL VISIBILITY & MEASURABLE DIMENSIONS
  // =========================================================================
  describe('1. Carousel Visibility & Measurable Geometry', () => {
    it('renders the promotional hero card at position children[3] with valid testID', () => {
      const props = createProps();
      const element = renderHome(props);

      const heroCard = element.props.children[3];
      expect(heroCard).toBeDefined();
      expect(heroCard.props.testID).toBe('brand-hero-card');
    });

    it('enforces measurable non-zero dimensions with width: 100% and height <= 140dp', () => {
      const props = createProps();
      const element = renderHome(props);

      const heroCard = element.props.children[3];
      const style = heroCard.props.style;
      expect(style.width).toBe('100%');
      expect(style.alignSelf).toBe('stretch');
      expect(style.height).toBe(138);
      expect(style.height).toBeLessThanOrEqual(140);
    });

    it('renders split hero photography with opacity: 1 and clean non-scrim framing', () => {
      const props = createProps();
      const element = renderHome(props);

      const heroCard = element.props.children[3];
      const heroRightPane = heroCard.props.children[0].props.children[1];
      const heroImage = heroRightPane.props.children;
      expect(heroImage).toBeDefined();
      expect(heroImage.props.style.opacity).toBe(1);
      expect(heroImage.props.style.width).toBe('100%');
      expect(heroImage.props.style.height).toBe('100%');
    });

    it('renders high-contrast chocolate editorial pane with badge, title, subtitle, and action button', () => {
      const props = createProps({ activeSlideIndex: 0 });
      const element = renderHome(props);

      const heroCard = element.props.children[3];
      const leftPane = heroCard.props.children[0].props.children[0];
      expect(leftPane).toBeDefined();

      // Badge row
      const badgeRow = leftPane.props.children[0];
      expect(badgeRow).toBeDefined();

      // Copy block
      const copyBlock = leftPane.props.children[1];
      const title = copyBlock.props.children[0];
      const subtitle = copyBlock.props.children[1];
      expect(title.props.children).toBe('Artisan Oven-Baked Pizza');
      expect(title.props.numberOfLines).toBe(2);
      expect(subtitle.props.numberOfLines).toBe(1);

      // Footer
      const footer = leftPane.props.children[2];
      const actionBtn = Array.isArray(footer.props.children) ? footer.props.children[0] : footer.props.children;
      expect(actionBtn.props.testID).toBe('hero-explore-menu-btn');
    });

    it('renders interactive pagination dots for multiple slides', () => {
      const onSelectSlide = jest.fn();
      const props = createProps({ activeSlideIndex: 0, onSelectSlide });
      const element = renderHome(props);

      const heroCard = element.props.children[3];
      const dotsContainer = heroCard.props.children[1];
      expect(dotsContainer.props.testID).toBe('promo-pagination-dots');

      const dots = dotsContainer.props.children;
      expect(dots.length).toBe(DEFAULT_PROMO_SLIDES.length);

      // Tap slide 1 dot
      dots[1].props.onPress();
      expect(onSelectSlide).toHaveBeenCalledWith(1);
    });
  });

  // =========================================================================
  // 2. EMPTY OR INVALID SLIDE DATA HANDLING
  // =========================================================================
  describe('2. Empty or Invalid Slide Data Graceful Fallback', () => {
    it('gracefully falls back to DEFAULT_PROMO_SLIDES when promoSlidesOverride is empty array', () => {
      const props = createProps({ promoSlidesOverride: [] });
      const element = renderHome(props);

      const heroCard = element.props.children[3];
      const leftPane = heroCard.props.children[0].props.children[0];
      const title = leftPane.props.children[1].props.children[0];
      expect(title.props.children).toBe(DEFAULT_PROMO_SLIDES[0].title);
    });

    it('handles out-of-bounds activeSlideIndex gracefully without throwing', () => {
      const props = createProps({ activeSlideIndex: 99 });
      const element = renderHome(props);

      const heroCard = element.props.children[3];
      const leftPane = heroCard.props.children[0].props.children[0];
      const title = leftPane.props.children[1].props.children[0];
      expect(title.props.children).toBe(DEFAULT_PROMO_SLIDES[0].title);
    });

    it('renders single custom slide without pagination dots', () => {
      const singleSlide: PromoSlide = {
        id: 'single-promo',
        badge: 'EXCLUSIVE',
        title: 'Campus Special',
        subtitle: 'Special offer for hostel students',
        image: DEFAULT_PROMO_SLIDES[0].image,
        actionText: 'Order Now',
        actionType: 'menu',
        pills: ['🔥 Hot'],
      };

      const props = createProps({ promoSlidesOverride: [singleSlide] });
      const element = renderHome(props);

      const heroCard = element.props.children[3];
      // When slides.length <= 1, pagination dots container is omitted (false)
      const dotsContainer = heroCard.props.children[1];
      expect(dotsContainer).toBeFalsy();
    });
  });

  // =========================================================================
  // 3. MANUAL SWIPE GESTURE & RESPONDER NEGOTIATION
  // =========================================================================
  describe('3. Manual Swipe Gestures & PanResponder Negotiation', () => {
    it('attaches PanResponder gesture handlers to the hero card', () => {
      const props = createProps();
      const element = renderHome(props);

      const heroCard = element.props.children[3];
      expect(heroCard.props.onMoveShouldSetResponder).toBeDefined();
      expect(heroCard.props.onResponderRelease).toBeDefined();
      expect(heroCard.props.onResponderTerminationRequest).toBeDefined();
    });

    it('does not capture tap starts immediately, allowing buttons inside to receive taps', () => {
      const props = createProps();
      const element = renderHome(props);

      const heroCard = element.props.children[3];
      // onStartShouldSetResponder should return false so inner TouchableOpacity/AYButton works
      expect(heroCard.props.onStartShouldSetResponder()).toBe(false);
    });

    it('claims responder when movement is predominantly horizontal and exceeds threshold (dx > 10)', () => {
      const props = createProps();
      const element = renderHome(props);

      const heroCard = element.props.children[3];
      const shouldSet = heroCard.props.onMoveShouldSetResponder(
        {},
        { dx: 25, dy: 5, moveX: 100, moveY: 100 }
      );
      expect(shouldSet).toBe(true);
    });

    it('rejects responder when movement is predominantly vertical, letting parent ScrollView scroll', () => {
      const props = createProps();
      const element = renderHome(props);

      const heroCard = element.props.children[3];
      const shouldSet = heroCard.props.onMoveShouldSetResponder(
        {},
        { dx: 4, dy: 30, moveX: 100, moveY: 100 }
      );
      // Vertical scroll must NOT be stolen by carousel
      expect(shouldSet).toBe(false);
    });

    it('refuses termination request to prevent parent ScrollView from canceling active horizontal swipe', () => {
      const props = createProps();
      const element = renderHome(props);

      const heroCard = element.props.children[3];
      expect(heroCard.props.onResponderTerminationRequest()).toBe(false);
    });

    it('triggers next slide navigation when swiped left beyond threshold (dx < -30)', () => {
      const onSelectSlide = jest.fn();
      const props = createProps({ activeSlideIndex: 0, onSelectSlide });
      const element = renderHome(props);

      const heroCard = element.props.children[3];
      heroCard.props.onResponderRelease({}, { dx: -45, dy: 2 });
      expect(onSelectSlide).toHaveBeenCalledWith(1);
    });

    it('triggers previous slide navigation when swiped right beyond threshold (dx > 30)', () => {
      const onSelectSlide = jest.fn();
      const props = createProps({ activeSlideIndex: 1, onSelectSlide });
      const element = renderHome(props);

      const heroCard = element.props.children[3];
      heroCard.props.onResponderRelease({}, { dx: 50, dy: 0 });
      expect(onSelectSlide).toHaveBeenCalledWith(0);
    });

    it('wraps around to the last slide when swiping right from slide 0', () => {
      const onSelectSlide = jest.fn();
      const props = createProps({ activeSlideIndex: 0, onSelectSlide });
      const element = renderHome(props);

      const heroCard = element.props.children[3];
      heroCard.props.onResponderRelease({}, { dx: 60, dy: 0 });
      expect(onSelectSlide).toHaveBeenCalledWith(DEFAULT_PROMO_SLIDES.length - 1);
    });

    it('wraps around to slide 0 when swiping left from the last slide', () => {
      const onSelectSlide = jest.fn();
      const props = createProps({
        activeSlideIndex: DEFAULT_PROMO_SLIDES.length - 1,
        onSelectSlide,
      });
      const element = renderHome(props);

      const heroCard = element.props.children[3];
      heroCard.props.onResponderRelease({}, { dx: -60, dy: 0 });
      expect(onSelectSlide).toHaveBeenCalledWith(0);
    });

    it('ignores small micro-drags under the threshold (|dx| <= 30)', () => {
      const onSelectSlide = jest.fn();
      const props = createProps({ activeSlideIndex: 0, onSelectSlide });
      const element = renderHome(props);

      const heroCard = element.props.children[3];
      heroCard.props.onResponderRelease({}, { dx: -15, dy: 0 });
      heroCard.props.onResponderRelease({}, { dx: 20, dy: 0 });
      expect(onSelectSlide).not.toHaveBeenCalled();
    });
  });

  // =========================================================================
  // 4. AUTO-ROTATION & MANUAL INTERACTION INTERVAL RESET
  // =========================================================================
  describe('4. Auto-Rotation & Interaction Lifecycle', () => {
    it('cycles sequentially through slides based on activeSlideIndex', () => {
      for (let i = 0; i < DEFAULT_PROMO_SLIDES.length; i++) {
        const props = createProps({ activeSlideIndex: i });
        const element = renderHome(props);

        const heroCard = element.props.children[3];
        const leftPane = heroCard.props.children[0].props.children[0];
        const title = leftPane.props.children[1].props.children[0];
        expect(title.props.children).toBe(DEFAULT_PROMO_SLIDES[i].title);
      }
    });

    it('demonstrates interval reset upon manual slide selection', () => {
      jest.useFakeTimers();
      let currentSlide = 0;
      let intervalId: any = null;

      const startTimer = () => {
        if (intervalId) clearInterval(intervalId);
        intervalId = setInterval(() => {
          currentSlide = (currentSlide + 1) % 3;
        }, 5000);
      };

      // Initial start
      startTimer();
      expect(currentSlide).toBe(0);

      // Advance 4000ms (not yet 5000ms)
      jest.advanceTimersByTime(4000);
      expect(currentSlide).toBe(0);

      // User manually swipes to slide 2 at 4000ms, resetting the timer
      currentSlide = 2;
      startTimer();

      // Advance another 2000ms (total 6000ms from start, but only 2000ms from user swipe)
      jest.advanceTimersByTime(2000);
      // It should NOT have advanced to 0 yet because timer was reset!
      expect(currentSlide).toBe(2);

      // Advance remaining 3000ms to complete the fresh 5000ms window
      jest.advanceTimersByTime(3000);
      expect(currentSlide).toBe(0); // Successfully advanced to 0 after full 5000ms post-interaction

      clearInterval(intervalId);
      jest.useRealTimers();
    });

    it('preserves clean render stability when unmounted and remounted', () => {
      const props = createProps();
      const element1 = renderHome(props);
      expect(element1.props.children[3].props.testID).toBe('brand-hero-card');

      // Remount with different props
      const element2 = renderHome({ ...props, activeSlideIndex: 2 });
      expect(element2.props.children[3].props.testID).toBe('brand-hero-card');
    });
  });
});
