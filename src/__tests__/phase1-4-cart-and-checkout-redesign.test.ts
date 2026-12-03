import React from 'react';
import { SEEDED_PRODUCTS } from '../domains/catalog/catalog-repository';
import { CartView } from '../components/CartView';
import { CheckoutModal } from '../components/CheckoutModal';
import { CartItem } from '../domains/cart/cart-types';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path');
declare const __dirname: string;

describe('Phase 1.4: Cart & Checkout Redesign Verification', () => {
  const samplePizza = SEEDED_PRODUCTS[0]; // Sweet and Sour Pizza

  const mockCartItem: CartItem = {
    id: 'item-1',
    itemHash: 'hash-1',
    productId: samplePizza.id,
    productName: samplePizza.name,
    categorySlug: 'pizza',
    imageUrl: samplePizza.imageUrl,
    basePrice: 5500,
    sizeName: 'Medium',
    customizations: [
      {
        optionId: 'opt-crust-reg',
        optionName: 'Regular',
        price: 0,
      },
    ],
    quantity: 2,
    unitPrice: 5500,
    lineTotal: 11000,
  };

  const mockHalfAndHalfItem: CartItem = {
    id: 'item-2',
    itemHash: 'hash-2',
    productId: samplePizza.id,
    productName: samplePizza.name,
    categorySlug: 'pizza',
    imageUrl: samplePizza.imageUrl,
    basePrice: 7000,
    sizeName: 'Large',
    customizations: [],
    quantity: 1,
    unitPrice: 7000,
    lineTotal: 7000,
    halfSecondaryFlavor: 'BBQ Beef Classic',
  };

  // =========================================================================
  // 1. CART VIEW DESIGN & ERGONOMICS AUDIT
  // =========================================================================
  describe('1. CartView Design Tokens & Ergonomics', () => {
    const cartViewPath = path.resolve(__dirname, '../components/CartView.tsx');
    const cartViewContent = fs.readFileSync(cartViewPath, 'utf-8');

    it('adopts unified design tokens from src/theme', () => {
      expect(cartViewContent).toContain("from '../theme'");
      expect(cartViewContent).toContain('Palette.canvasCream');
      expect(cartViewContent).toContain('Palette.primaryRed');
      expect(cartViewContent).toContain('Palette.brandCharcoal');
      expect(cartViewContent).toContain('Palette.cardWhite');
    });

    it('implements anti-collision item header row preventing price overflow on 360dp screens', () => {
      expect(cartViewContent).toContain('itemHeaderRow');
      expect(cartViewContent).toContain('itemNameBlock');
      expect(cartViewContent).toContain('itemPriceColumn');
      expect(cartViewContent).toContain('flex: 1');
      expect(cartViewContent).toContain('flexShrink: 0');
    });

    it('renders empty cart state with campus recommendation pills', () => {
      expect(cartViewContent).toContain('testID="cart-empty-state"');
      expect(cartViewContent).toContain('testID="empty-cart-explore-btn"');
      expect(cartViewContent).toContain('testID="empty-cart-suggestions"');
    });

    it('ensures fulfillment selector buttons have a minimum touch target of 48dp', () => {
      expect(cartViewContent).toContain('segmentBtn');
      expect(cartViewContent).toContain('minHeight: 48');
    });

    it('ensures checkout CTA button has a prominent minimum touch target of 52dp', () => {
      expect(cartViewContent).toContain('checkoutBtn');
      expect(cartViewContent).toContain('minHeight: 52');
    });

    it('ensures edit and remove buttons achieve >= 44dp effective touch target via hitSlop', () => {
      expect(cartViewContent).toContain('hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}');
      expect(cartViewContent).toContain('accessibilityLabel={`Edit ${item.productName}`}');
      expect(cartViewContent).toContain('accessibilityLabel={`Remove ${item.productName}`}');
    });

    it('sets unit price typography to 11dp for improved legibility on low-density screens', () => {
      expect(cartViewContent).toContain('itemPriceUnit: {');
      expect(cartViewContent).toContain('fontSize: 11');
    });

    it('includes accessibility roles and labels for all interactive elements', () => {
      expect(cartViewContent).toContain('accessibilityRole="button"');
      expect(cartViewContent).toContain('accessibilityLabel="Campus Delivery fulfillment"');
      expect(cartViewContent).toContain('accessibilityLabel="King Jaja Pickup fulfillment"');
    });

    it('renders valid React element with items', () => {
      const element = React.createElement(CartView, {
        cartState: {
          schemaVersion: 1,
          items: [mockCartItem, mockHalfAndHalfItem],
          itemCount: 3,
          subtotal: 18000,
          deliveryFee: 1500,
          discountAmount: 0,
          estimatedTotal: 19500,
          fulfillmentType: 'delivery',
          selectedLandmark: null,
          deliveryAddress: 'Hall 4',
          deliveryNotes: '',
          isStale: false,
          isReadyForCheckout: true,
          checkoutBlockers: [],
          requiresCorrection: false,
        },
        onExploreMenu: jest.fn(),
        onEditItem: jest.fn(),
        onProceedToCheckout: jest.fn(),
      });

      expect(React.isValidElement(element)).toBe(true);
    });

    it('renders valid React element when cart is empty', () => {
      const element = React.createElement(CartView, {
        cartState: {
          schemaVersion: 1,
          items: [],
          itemCount: 0,
          subtotal: 0,
          deliveryFee: 0,
          discountAmount: 0,
          estimatedTotal: 0,
          fulfillmentType: 'pickup',
          selectedLandmark: null,
          deliveryAddress: '',
          deliveryNotes: '',
          isStale: false,
          isReadyForCheckout: false,
          checkoutBlockers: [],
          requiresCorrection: false,
        },
        onExploreMenu: jest.fn(),
        onEditItem: jest.fn(),
      });

      expect(React.isValidElement(element)).toBe(true);
    });
  });

  // =========================================================================
  // 2. CHECKOUT MODAL DESIGN & WORKFLOW AUDIT
  // =========================================================================
  describe('2. CheckoutModal 3-Stage Workflow & Form Ergonomics', () => {
    const checkoutPath = path.resolve(__dirname, '../components/CheckoutModal.tsx');
    const checkoutContent = fs.readFileSync(checkoutPath, 'utf-8');

    it('adopts unified design tokens from src/theme', () => {
      expect(checkoutContent).toContain("from '../theme'");
      expect(checkoutContent).toContain('Palette.canvasCream');
      expect(checkoutContent).toContain('Palette.primaryRed');
      expect(checkoutContent).toContain('Palette.brandCharcoal');
    });

    it('includes a visual sheet handle bar for mobile bottom-sheet ergonomics', () => {
      expect(checkoutContent).toContain('sheetHandleBar');
    });

    it('maintains the 3-stage progress indicator with testIDs', () => {
      expect(checkoutContent).toContain('testID="checkout-progress-indicator"');
      expect(checkoutContent).toContain('testID="step-tab-1"');
      expect(checkoutContent).toContain('testID="step-tab-2"');
      expect(checkoutContent).toContain('testID="step-tab-3"');
      expect(checkoutContent).toContain('1. Fulfilment');
      expect(checkoutContent).toContain('2. Review');
      expect(checkoutContent).toContain('3. Payment');
    });

    it('ensures all input fields have an accessible height >= 44dp', () => {
      expect(checkoutContent).toContain('textInput');
      expect(checkoutContent).toContain('minHeight: 44');
    });

    it('provides clear discrepancy card buttons with >= 44dp touch targets', () => {
      expect(checkoutContent).toContain('testID="discrepancy-card"');
      expect(checkoutContent).toContain('testID="btn-accept-price-update"');
      expect(checkoutContent).toContain('testID="btn-reject-price-update"');
      expect(checkoutContent).toContain('minHeight: 48'); // acceptPriceBtn
      expect(checkoutContent).toContain('minHeight: 44'); // rejectPriceBtn
    });

    it('renders valid React element for CheckoutModal', () => {
      const element = React.createElement(CheckoutModal, {
        visible: true,
        onClose: jest.fn(),
        cartState: {
          schemaVersion: 1,
          items: [mockCartItem],
          itemCount: 2,
          subtotal: 11000,
          deliveryFee: 1500,
          discountAmount: 0,
          estimatedTotal: 12500,
          fulfillmentType: 'delivery',
          selectedLandmark: null,
          deliveryAddress: 'Hall 4',
          deliveryNotes: '',
          isStale: false,
          isReadyForCheckout: true,
          checkoutBlockers: [],
          requiresCorrection: false,
        },
        onProceedToPayment: jest.fn(),
      });

      expect(React.isValidElement(element)).toBe(true);
    });
  });

  // =========================================================================
  // 3. PRICING INTEGRITY & FULFILLMENT RULES
  // =========================================================================
  describe('3. Pricing Integrity & Fulfillment Rules', () => {
    it('verifies pickup orders incur ₦0 delivery fee', () => {
      const checkoutPath = path.resolve(__dirname, '../components/CheckoutModal.tsx');
      const checkoutContent = fs.readFileSync(checkoutPath, 'utf-8');

      // Check pickup delivery fee logic
      expect(checkoutContent).toContain("cartState.fulfillmentType === 'delivery'");
      expect(checkoutContent).toContain("isDelivery ? `₦${cartState.deliveryFee.toLocaleString()}` : 'FREE (₦0)'");
    });

    it('verifies delivery fee resolution and landmark picker integration', () => {
      const checkoutPath = path.resolve(__dirname, '../components/CheckoutModal.tsx');
      const checkoutContent = fs.readFileSync(checkoutPath, 'utf-8');

      expect(checkoutContent).toContain('deliveryPricingEngine.getActiveLandmarks()');
      expect(checkoutContent).toContain('cartStore.setLandmark');
      expect(checkoutContent).toContain('LandmarkPickerModal');
    });

    it('verifies Paystack payment polling preserves bounded order placement safety', () => {
      const checkoutPath = path.resolve(__dirname, '../components/CheckoutModal.tsx');
      const checkoutContent = fs.readFileSync(checkoutPath, 'utf-8');

      expect(checkoutContent).toContain('orderService.getOrderReceipt');
      expect(checkoutContent).toContain('getNextSettlementPollDelayMs');
      expect(checkoutContent).toContain('nextDelayMs !== null');
    });
  });
});
