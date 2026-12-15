import { HomeScreen, HomeScreenProps } from '../components/HomeScreen';
import { Palette, Radius, LayoutMetrics } from '../theme';
import { SEEDED_CATEGORIES, SEEDED_PRODUCTS } from '../domains/catalog/catalog-repository';
import { DeliveryLandmark } from '../types/delivery';

function flattenStyles(style: any): any {
  if (!style) return {};
  if (Array.isArray(style)) {
    return style.flat(Infinity).filter(Boolean).reduce((acc, curr: any) => Object.assign(acc, curr), {});
  }
  return style;
}

const defaultLandmark: DeliveryLandmark = {
  id: 'lm-jaja',
  zoneId: 'zone-campus',
  name: 'King Jaja Hall',
  fee: 500,
  isCampus: true,
  displayOrder: 1,
  isActive: true,
};

const createMockProps = (overrides?: Partial<HomeScreenProps>): HomeScreenProps => ({
  customer: null,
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
  ...overrides,
});

describe('Fulfillment Method Selector — Soft-Rectangle Design System (Phase 3.1.1)', () => {
  it('enforces soft-rectangle corner radii (12dp container, 10dp tabs) on HomeScreen fulfillment selector', () => {
    const element: any = HomeScreen(createMockProps());

    // fulfillmentCard is first element in the HomeScreen children
    const fulfillmentCard = element.props.children[0];
    const segmentContainer = fulfillmentCard.props.children[0];

    const containerStyle = flattenStyles(segmentContainer.props.style);
    expect(containerStyle.borderRadius).toBe(Radius.sm); // 8dp soft-rectangle container, not Radius.pill
    expect(containerStyle.borderRadius).not.toBe(Radius.pill);

    const [deliveryTab, pickupTab] = segmentContainer.props.children;

    const deliveryTabStyle = flattenStyles(deliveryTab.props.style);
    expect(deliveryTabStyle.borderRadius).toBe(Radius.smTight); // 6dp compact rectangular tab, not Radius.pill
    expect(deliveryTabStyle.borderRadius).not.toBe(Radius.pill);
    expect(deliveryTabStyle.minHeight).toBeGreaterThanOrEqual(44);

    const pickupTabStyle = flattenStyles(pickupTab.props.style);
    expect(pickupTabStyle.borderRadius).toBe(Radius.smTight); // 6dp compact rectangular tab, not Radius.pill
    expect(pickupTabStyle.borderRadius).not.toBe(Radius.pill);
    expect(pickupTabStyle.minHeight).toBeGreaterThanOrEqual(44);
  });

  it('correctly styles selected and unselected states in Delivery mode', () => {
    const element: any = HomeScreen(createMockProps({ fulfillmentType: 'delivery' }));

    const fulfillmentCard = element.props.children[0];
    const segmentContainer = fulfillmentCard.props.children[0];
    const [deliveryTab, pickupTab] = segmentContainer.props.children;

    // Delivery is selected (Stitch dark chocolate active indicator)
    expect(deliveryTab.props.accessibilityState.selected).toBe(true);
    const deliveryTabStyle = flattenStyles(deliveryTab.props.style);
    expect(deliveryTabStyle.backgroundColor).toBe(Palette.chocolateBrown);

    const deliveryLabel = deliveryTab.props.children[1];
    const deliveryLabelStyle = flattenStyles(deliveryLabel.props.style);
    expect(deliveryLabelStyle.color).toBe(Palette.warmCream);

    // Pickup is unselected
    expect(pickupTab.props.accessibilityState.selected).toBe(false);
    const pickupTabStyle = flattenStyles(pickupTab.props.style);
    expect(pickupTabStyle.backgroundColor).toBeUndefined(); // Inherits container background

    const pickupLabel = pickupTab.props.children[1];
    const pickupLabelStyle = flattenStyles(pickupLabel.props.style);
    expect(pickupLabelStyle.color).toBe(Palette.textSecondary);
  });

  it('correctly styles selected and unselected states in Pickup mode', () => {
    const element: any = HomeScreen(createMockProps({ fulfillmentType: 'pickup' }));

    const fulfillmentCard = element.props.children[0];
    const segmentContainer = fulfillmentCard.props.children[0];
    const [deliveryTab, pickupTab] = segmentContainer.props.children;

    // Delivery is unselected
    expect(deliveryTab.props.accessibilityState.selected).toBe(false);
    const deliveryTabStyle = flattenStyles(deliveryTab.props.style);
    expect(deliveryTabStyle.backgroundColor).toBeUndefined();

    const deliveryLabel = deliveryTab.props.children[1];
    const deliveryLabelStyle = flattenStyles(deliveryLabel.props.style);
    expect(deliveryLabelStyle.color).toBe(Palette.textSecondary);

    // Pickup is selected (Stitch dark chocolate active indicator)
    expect(pickupTab.props.accessibilityState.selected).toBe(true);
    const pickupTabStyle = flattenStyles(pickupTab.props.style);
    expect(pickupTabStyle.backgroundColor).toBe(Palette.chocolateBrown);

    const pickupLabel = pickupTab.props.children[1];
    const pickupLabelStyle = flattenStyles(pickupLabel.props.style);
    expect(pickupLabelStyle.color).toBe(Palette.warmCream);
  });

  it('ensures touch targets meet minimum 44dp requirement for 360dp screen responsiveness', () => {
    expect(LayoutMetrics.minTouchTarget).toBeGreaterThanOrEqual(44);

    const element: any = HomeScreen(createMockProps());
    const fulfillmentCard = element.props.children[0];
    const segmentContainer = fulfillmentCard.props.children[0];
    const [deliveryTab, pickupTab] = segmentContainer.props.children;

    const deliveryStyle = flattenStyles(deliveryTab.props.style);
    const pickupStyle = flattenStyles(pickupTab.props.style);

    expect(deliveryStyle.minHeight).toBe(LayoutMetrics.minTouchTarget);
    expect(pickupStyle.minHeight).toBe(LayoutMetrics.minTouchTarget);
    expect(deliveryStyle.flex).toBe(1);
    expect(pickupStyle.flex).toBe(1);
  });
});
