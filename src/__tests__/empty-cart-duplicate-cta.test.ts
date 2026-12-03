/**
 * AY Pizza — Phase 3.1.3: Cart Menu-Navigation CTA Deduplication & Consistency Test Suite
 *
 * Verifies:
 * 1. Root-cause elimination: App.tsx top brand header does NOT render a duplicate "cart-back-btn".
 * 2. Empty cart renders exactly ONE central menu-navigation CTA ("Explore Full Menu 🍕") and NO top back button.
 * 3. Non-empty cart renders exactly ONE menu-navigation CTA ("← Back to Menu") in CartView's navHeader.
 * 4. Both CTAs navigate correctly in their respective states (onExploreMenu / onClose).
 * 5. State transitions:
 *    - Adding an item (0 -> 1) displays the navHeader CTA and removes the empty state CTA (still exactly 1 CTA).
 *    - Removing the final item (1 -> 0) restores the empty state CTA and removes the navHeader CTA (still exactly 1 CTA).
 * 6. Cart items, fulfillment selection, cost summary, and checkout actions remain intact and functional.
 */

import React from 'react';
import { CartView, CartViewProps } from '../components/CartView';
import { INITIAL_CART_STATE } from '../domains/cart/cart-store';
import { CartItem } from '../domains/cart/cart-types';
import { SEEDED_PRODUCTS } from '../domains/catalog/catalog-repository';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path');
declare const __dirname: string;

const sampleItem: CartItem = {
  id: 'cart-item-1',
  itemHash: 'hash-1',
  productId: 'pizza-margherita',
  productName: 'Classic Margherita',
  categorySlug: 'pizza',
  imageUrl: null,
  basePrice: 4500,
  sizeId: 'reg',
  sizeName: 'Regular (10")',
  sizePrice: 4500,
  customizations: [],
  quantity: 1,
  unitPrice: 4500,
  lineTotal: 4500,
};

const createMockProps = (overrides?: Partial<CartViewProps>): CartViewProps => ({
  cartState: { ...INITIAL_CART_STATE },
  userId: 'test-user-123',
  onExploreMenu: jest.fn(),
  onClose: jest.fn(),
  onEditItem: jest.fn(),
  onProceedToCheckout: jest.fn(),
  suggestedProducts: SEEDED_PRODUCTS.slice(0, 3),
  onOpenCustomizer: jest.fn(),
  ...overrides,
});

function collectTestIdsFromTree(node: any): string[] {
  const ids: string[] = [];
  const walk = (curr: any) => {
    if (!curr || typeof curr !== 'object') return;
    if (curr.props?.testID) {
      ids.push(curr.props.testID);
    }
    if (curr.props?.children) {
      React.Children.forEach(curr.props.children, walk);
    }
  };
  walk(node);
  return ids;
}

describe('Phase 3.1.3 — Cart Menu-Navigation CTA Deduplication', () => {
  const cartViewFilePath = path.resolve(__dirname, '../components/CartView.tsx');
  const cartViewSource = fs.readFileSync(cartViewFilePath, 'utf-8');

  const appFilePath = path.resolve(__dirname, '../../App.tsx');
  const appSource = fs.readFileSync(appFilePath, 'utf-8');

  beforeEach(() => {
    (jest.spyOn(React, 'useState') as any).mockImplementation((init: any) => [init, jest.fn()]);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  // =========================================================================
  // 1. SOURCE ARCHITECTURAL AUDIT & ROOT CAUSE ELIMINATION
  // =========================================================================
  describe('1. Source Level Architecture & Root-Cause Elimination', () => {
    it('verifies App.tsx brandRow no longer renders the duplicate cart-back-btn', () => {
      // App.tsx must not contain testID="cart-back-btn" in the header
      expect(appSource).not.toContain('testID="cart-back-btn"');
      expect(appSource).not.toContain('styles.backBtnRow');
    });

    it('conditionally gates navHeader in CartView.tsx with hasItems check', () => {
      expect(cartViewSource).toMatch(/\{hasItems\s*&&\s*\(\s*<View\s+style=\{styles\.navHeader\}/);
    });

    it('preserves cart-back-to-menu-btn and empty-cart-explore-btn testIDs in CartView.tsx', () => {
      expect(cartViewSource).toContain('testID="cart-back-to-menu-btn"');
      expect(cartViewSource).toContain('← Back to Menu');
      expect(cartViewSource).toContain('testID="empty-cart-explore-btn"');
      expect(cartViewSource).toContain('Explore Full Menu 🍕');
    });

    it('preserves the empty state container, messaging, and suggestions in CartView.tsx', () => {
      expect(cartViewSource).toContain('testID="cart-empty-state"');
      expect(cartViewSource).toContain('Your Cart is Empty');
      expect(cartViewSource).toContain('testID="empty-cart-suggestions"');
      expect(cartViewSource).toContain('Popular on Campus 🔥');
    });
  });

  // =========================================================================
  // 2. EMPTY CART STATE: EXACTLY ONE CENTRAL CTA
  // =========================================================================
  describe('2. Empty Cart State Rendering & Single CTA Behavior', () => {
    it('renders empty cart with exactly ONE menu-navigation CTA and NO top back button', () => {
      const mockExplore = jest.fn();
      const mockClose = jest.fn();
      const props = createMockProps({
        cartState: {
          ...INITIAL_CART_STATE,
          items: [],
          itemCount: 0,
        },
        onExploreMenu: mockExplore,
        onClose: mockClose,
      });

      const element: any = CartView(props);
      const testIds = collectTestIdsFromTree(element);

      // Top navigation back button must NOT be present
      expect(testIds).not.toContain('cart-back-to-menu-btn');

      // Exactly ONE menu-navigation CTA must be present
      const menuCtaCount = testIds.filter((id) => id === 'empty-cart-explore-btn').length;
      expect(menuCtaCount).toBe(1);

      // Empty state container must be present
      expect(testIds).toContain('cart-empty-state');
      expect(testIds).toContain('empty-cart-suggestions');
    });

    it('navigates back to menu when empty-cart CTA is pressed', () => {
      const mockExplore = jest.fn();
      const mockClose = jest.fn();
      const props = createMockProps({
        cartState: {
          ...INITIAL_CART_STATE,
          items: [],
          itemCount: 0,
        },
        onExploreMenu: mockExplore,
        onClose: mockClose,
      });

      const element: any = CartView(props);
      const scrollView = Array.isArray(element.props.children) ? element.props.children[0] : element.props.children;
      const scrollChildren = React.Children.toArray(scrollView.props.children).filter(Boolean);

      let exploreBtn: any = null;
      const findExploreBtn = (node: any) => {
        if (!node || typeof node !== 'object') return;
        if (node.props?.testID === 'empty-cart-explore-btn') {
          exploreBtn = node;
          return;
        }
        if (node.props?.children) {
          React.Children.forEach(node.props.children, findExploreBtn);
        }
      };
      scrollChildren.forEach(findExploreBtn);

      expect(exploreBtn).not.toBeNull();
      exploreBtn.props.onPress();
      expect(mockExplore).toHaveBeenCalledTimes(1);
    });
  });

  // =========================================================================
  // 3. NON-EMPTY CART STATE: EXACTLY ONE BACK-TO-MENU CTA
  // =========================================================================
  describe('3. Non-Empty Cart State Rendering & Single CTA Behavior', () => {
    it('renders non-empty cart with exactly ONE menu-navigation CTA in navHeader', () => {
      const mockClose = jest.fn();
      const mockExplore = jest.fn();
      const props = createMockProps({
        cartState: {
          ...INITIAL_CART_STATE,
          items: [sampleItem],
          itemCount: 1,
          subtotal: 4500,
          estimatedTotal: 5000,
        },
        onClose: mockClose,
        onExploreMenu: mockExplore,
      });

      const element: any = CartView(props);
      const testIds = collectTestIdsFromTree(element);

      // Header back button MUST be present when items exist
      expect(testIds).toContain('cart-back-to-menu-btn');
      const backBtnCount = testIds.filter((id) => id === 'cart-back-to-menu-btn').length;
      expect(backBtnCount).toBe(1);

      // Empty state CTA must NOT be present
      expect(testIds).not.toContain('empty-cart-explore-btn');
      expect(testIds).not.toContain('cart-empty-state');

      // Total menu-navigation CTAs in non-empty state must be exactly 1
      const allMenuCtas = testIds.filter((id) => id === 'cart-back-to-menu-btn' || id === 'empty-cart-explore-btn');
      expect(allMenuCtas.length).toBe(1);

      // Structural cards for active cart must be present
      expect(testIds).toContain('cart-items-card');
      expect(testIds).toContain('cart-fulfillment-card');
      expect(testIds).toContain('cart-cost-card');
    });

    it('navigates back to menu when navHeader back button is pressed in non-empty cart', () => {
      const mockClose = jest.fn();
      const props = createMockProps({
        cartState: {
          ...INITIAL_CART_STATE,
          items: [sampleItem],
          itemCount: 1,
        },
        onClose: mockClose,
      });

      const element: any = CartView(props);
      const scrollView = Array.isArray(element.props.children) ? element.props.children[0] : element.props.children;
      const scrollChildren = React.Children.toArray(scrollView.props.children).filter(Boolean);

      let backBtn: any = null;
      const findBackBtn = (node: any) => {
        if (!node || typeof node !== 'object') return;
        if (node.props?.testID === 'cart-back-to-menu-btn') {
          backBtn = node;
          return;
        }
        if (node.props?.children) {
          React.Children.forEach(node.props.children, findBackBtn);
        }
      };
      scrollChildren.forEach(findBackBtn);

      expect(backBtn).not.toBeNull();
      backBtn.props.onPress();
      expect(mockClose).toHaveBeenCalledTimes(1);
    });
  });

  // =========================================================================
  // 4. CART STATE TRANSITIONS (0 -> 1 -> 0 ITEMS)
  // =========================================================================
  describe('4. Cart State Transitions (Adding & Removing Items)', () => {
    it('adding an item transitions from empty-state CTA to navHeader CTA without duplicating', () => {
      // State 1: 0 items
      const emptyProps = createMockProps({
        cartState: { ...INITIAL_CART_STATE, items: [], itemCount: 0 },
      });
      const emptyTree: any = CartView(emptyProps);
      const emptyIds = collectTestIdsFromTree(emptyTree);

      expect(emptyIds).toContain('empty-cart-explore-btn');
      expect(emptyIds).not.toContain('cart-back-to-menu-btn');
      const emptyCtas = emptyIds.filter((id) => id === 'cart-back-to-menu-btn' || id === 'empty-cart-explore-btn');
      expect(emptyCtas.length).toBe(1);

      // State 2: 1 item added
      const filledProps = createMockProps({
        cartState: { ...INITIAL_CART_STATE, items: [sampleItem], itemCount: 1 },
      });
      const filledTree: any = CartView(filledProps);
      const filledIds = collectTestIdsFromTree(filledTree);

      expect(filledIds).not.toContain('empty-cart-explore-btn');
      expect(filledIds).toContain('cart-back-to-menu-btn');
      const filledCtas = filledIds.filter((id) => id === 'cart-back-to-menu-btn' || id === 'empty-cart-explore-btn');
      expect(filledCtas.length).toBe(1);
    });

    it('removing the final item transitions back to empty-cart state with exactly 1 CTA', () => {
      // State 1: 1 item
      const filledProps = createMockProps({
        cartState: { ...INITIAL_CART_STATE, items: [sampleItem], itemCount: 1 },
      });
      const filledTree: any = CartView(filledProps);
      const filledIds = collectTestIdsFromTree(filledTree);
      expect(filledIds).toContain('cart-back-to-menu-btn');

      // State 2: item removed -> 0 items
      const emptiedProps = createMockProps({
        cartState: { ...INITIAL_CART_STATE, items: [], itemCount: 0 },
      });
      const emptiedTree: any = CartView(emptiedProps);
      const emptiedIds = collectTestIdsFromTree(emptiedTree);

      expect(emptiedIds).not.toContain('cart-back-to-menu-btn');
      expect(emptiedIds).toContain('empty-cart-explore-btn');
      const emptiedCtas = emptiedIds.filter((id) => id === 'cart-back-to-menu-btn' || id === 'empty-cart-explore-btn');
      expect(emptiedCtas.length).toBe(1);
    });
  });

  // =========================================================================
  // 5. FUNCTIONAL PRESERVATION OF CART ACTIONS
  // =========================================================================
  describe('5. Functional Preservation of Cart Actions', () => {
    it('preserves persistent checkout footer and action button', () => {
      const mockCheckout = jest.fn();
      const props = createMockProps({
        cartState: {
          ...INITIAL_CART_STATE,
          items: [sampleItem],
          itemCount: 1,
          isReadyForCheckout: true,
          subtotal: 4500,
          estimatedTotal: 5000,
        },
        onProceedToCheckout: mockCheckout,
      });

      const element: any = CartView(props);
      const testIds = collectTestIdsFromTree(element);

      expect(testIds).toContain('cart-persistent-footer');
      expect(testIds).toContain('cart-checkout-cta');
    });

    it('preserves fulfillment method selector and landmark picker triggers', () => {
      const props = createMockProps({
        cartState: {
          ...INITIAL_CART_STATE,
          items: [sampleItem],
          itemCount: 1,
        },
      });

      const element: any = CartView(props);
      const testIds = collectTestIdsFromTree(element);

      expect(testIds).toContain('cart-fulfillment-card');
      expect(testIds).toContain('cart-fulfillment-delivery-btn');
      expect(testIds).toContain('cart-fulfillment-pickup-btn');
    });
  });
});
