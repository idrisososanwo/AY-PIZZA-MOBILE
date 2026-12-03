/**
 * AY Pizza — Phase 5.1 Verification Test Suite
 * 
 * Verifies:
 * 1. Food-First Cart Hierarchy:
 *    - Food Items appear first (Card 1).
 *    - Fulfilment Method appears second (Card 2).
 *    - Cost Breakdown appears third (Card 3).
 *    - Persistent Checkout Footer appears docked at bottom (Card 4).
 * 2. 360dp Ergonomics & Cart Item Card Redesign:
 *    - Long product names do not squeeze price columns.
 *    - Half & Half, toppings, milkshake flavors, and special instructions render cleanly.
 *    - Quantity steppers and action buttons maintain minimum 44dp accessible hit areas.
 * 3. Fulfilment Method Presentation:
 *    - Delivery vs Pickup segmented control.
 *    - Missing delivery details show inline warning borders and helper hints.
 *    - King Jaja Pickup shows ₦0 fee and ~15 mins prep time.
 * 4. Cost Breakdown & Pricing Transparency:
 *    - Subtotal, delivery fee, and estimated order total formatting.
 *    - Server-authoritative reconciliation notice.
 * 5. Persistent Checkout CTA & Actionable Blocker Guidance:
 *    - CTA remains visible even when delivery details are incomplete.
 *    - Visibly disabled state with concise blocker guidance pills.
 *    - CTA activates immediately upon satisfying requirements.
 *    - Duplicate submission protection.
 * 6. Functional Preservation & Cart Store Compatibility:
 *    - Quantity updates, removals, and clearing.
 *    - Delivery vs pickup pricing engine calculations.
 */

import { getBlockerGuidance } from '../components/CartView';
import { cartStore } from '../domains/cart/cart-store';
import { CartItem } from '../domains/cart/cart-types';
import { deliveryPricingEngine } from '../domains/delivery/delivery-pricing-engine';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path');
declare const __dirname: string;

describe('Phase 5.1 — Cart Screen Modernization & 360dp Ergonomics', () => {
  const cartViewFilePath = path.resolve(__dirname, '../components/CartView.tsx');
  const cartViewSource = fs.readFileSync(cartViewFilePath, 'utf-8');

  // =========================================================================
  // 1. FOOD-FIRST CART HIERARCHY
  // =========================================================================
  describe('1. Food-First Cart Hierarchy', () => {
    it('positions Food Items (1. Your Order) before Fulfilment Method (2. Fulfilment Method)', () => {
      const orderItemsIndex = cartViewSource.indexOf('1. Your Order');
      const fulfillmentIndex = cartViewSource.indexOf('2. Fulfilment Method');
      const costIndex = cartViewSource.indexOf('3. Cost Breakdown');

      expect(orderItemsIndex).toBeGreaterThan(-1);
      expect(fulfillmentIndex).toBeGreaterThan(-1);
      expect(costIndex).toBeGreaterThan(-1);

      // Strict sequential hierarchy
      expect(orderItemsIndex).toBeLessThan(fulfillmentIndex);
      expect(fulfillmentIndex).toBeLessThan(costIndex);
    });

    it('contains designated testIDs for all three structural cards', () => {
      expect(cartViewSource).toContain('testID="cart-items-card"');
      expect(cartViewSource).toContain('testID="cart-fulfillment-card"');
      expect(cartViewSource).toContain('testID="cart-cost-card"');
    });

    it('docks the Persistent Checkout Action outside the ScrollView', () => {
      const scrollViewEndIndex = cartViewSource.indexOf('</ScrollView>');
      const persistentFooterIndex = cartViewSource.indexOf('testID="cart-persistent-footer"');

      expect(scrollViewEndIndex).toBeGreaterThan(-1);
      expect(persistentFooterIndex).toBeGreaterThan(-1);
      expect(persistentFooterIndex).toBeGreaterThan(scrollViewEndIndex);
    });
  });

  // =========================================================================
  // 2. 360dp ERGONOMICS & CART ITEM CARD
  // =========================================================================
  describe('2. 360dp Ergonomics & Cart Item Card Redesign', () => {
    it('isolates product title and price column into non-colliding flex containers', () => {
      expect(cartViewSource).toContain('styles.itemHeaderRow');
      expect(cartViewSource).toContain('styles.itemNameBlock');
      expect(cartViewSource).toContain('styles.itemPriceColumn');
      expect(cartViewSource).toContain('styles.itemPriceTotal');
      expect(cartViewSource).toContain('styles.itemPriceUnit');
    });

    it('renders size pill below or alongside product title without clipping', () => {
      expect(cartViewSource).toContain('item.sizeName');
      expect(cartViewSource).toContain('styles.sizePill');
      expect(cartViewSource).toContain('styles.sizePillText');
    });

    it('displays complete customization options (Half & Half, Flavors, Toppings, Instructions)', () => {
      expect(cartViewSource).toContain('item.halfSecondaryFlavor');
      expect(cartViewSource).toContain('🍕 Half & Half:');
      expect(cartViewSource).toContain('item.flavors');
      expect(cartViewSource).toContain('🍨 Flavors:');
      expect(cartViewSource).toContain('item.customizations');
      expect(cartViewSource).toContain('item.specialInstructions');
      expect(cartViewSource).toContain('styles.instructionsText');
    });

    it('provides minimum 44dp touch targets with hitSlop on steppers and action buttons', () => {
      expect(cartViewSource).toContain('hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}');
      expect(cartViewSource).toContain('accessibilityLabel="Decrease quantity"');
      expect(cartViewSource).toContain('accessibilityLabel="Increase quantity"');
      expect(cartViewSource).toContain('testID={`qty-minus-${item.id}`}');
      expect(cartViewSource).toContain('testID={`qty-plus-${item.id}`}');
      expect(cartViewSource).toContain('testID={`edit-item-${item.id}`}');
      expect(cartViewSource).toContain('testID={`remove-item-${item.id}`}');
    });
  });

  // =========================================================================
  // 3. FULFILMENT SECTION (DELIVERY & PICKUP)
  // =========================================================================
  describe('3. Fulfilment Section Presentation & Validation', () => {
    it('renders delivery and pickup segmented selector with testIDs', () => {
      expect(cartViewSource).toContain('testID="cart-fulfillment-delivery-btn"');
      expect(cartViewSource).toContain('testID="cart-fulfillment-pickup-btn"');
      expect(cartViewSource).toContain('🛵 Campus Delivery');
      expect(cartViewSource).toContain('🏬 King Jaja Pickup');
    });

    it('provides inline visual feedback when delivery details are missing', () => {
      expect(cartViewSource).toContain('!cartState.selectedLandmark && styles.inputWarningBorder');
      expect(cartViewSource).toContain('⚠️ Please select a UNILAG delivery landmark');
      expect(cartViewSource).toContain('!cartState.deliveryAddress.trim() && styles.inputWarningBorder');
      expect(cartViewSource).toContain('⚠️ Room number or hostel block is required for delivery');
    });

    it('highlights free pickup stand details when pickup is selected', () => {
      expect(cartViewSource).toContain('testID="cart-pickup-notice"');
      expect(cartViewSource).toContain('🏬 Free Pickup at AY Pizza Stand');
      expect(cartViewSource).toContain('⚡ Free Pickup (₦0)');
      expect(cartViewSource).toContain('⏱️ Ready in ~15 mins');
    });
  });

  // =========================================================================
  // 4. COST BREAKDOWN & PRICING
  // =========================================================================
  describe('4. Cost Breakdown & Pricing Transparency', () => {
    it('renders subtotal, delivery/pickup fee, discount if applicable, and estimated total', () => {
      expect(cartViewSource).toContain('Items Subtotal (est.):');
      expect(cartViewSource).toContain('₦{cartState.subtotal.toLocaleString()}');
      expect(cartViewSource).toContain('Estimated Order Total:');
      expect(cartViewSource).toContain('₦{cartState.estimatedTotal.toLocaleString()}');
    });

    it('includes campus baking disclaimer and server-authoritative reconciliation notice', () => {
      expect(cartViewSource).toContain('Freshly Baked on Campus');
      expect(cartViewSource).toContain('Order totals are verified server-side at checkout');
    });

    it('renders the readiness / blocker checklist card inside cost breakdown', () => {
      expect(cartViewSource).toContain('testID="cart-readiness-card"');
      expect(cartViewSource).toContain('✅ Ready for Checkout');
      expect(cartViewSource).toContain('⚠️ Checkout Requirements');
    });
  });

  // =========================================================================
  // 5. PERSISTENT CHECKOUT CTA & BLOCKER GUIDANCE
  // =========================================================================
  describe('5. Persistent Checkout CTA & Actionable Blocker Guidance', () => {
    it('correctly maps raw system blockers to concise, customer-friendly guidance', () => {
      const rawBlockers = [
        'Please select a valid delivery landmark.',
        'Please enter your delivery address / hostel room.',
      ];
      const guidance = getBlockerGuidance(rawBlockers);

      expect(guidance).toContain('Select a delivery location to continue');
      expect(guidance).toContain('Enter your room number to continue');
    });

    it('handles price updates and discontinued item blockers gracefully', () => {
      const priceBlockers = ['Please accept the updated menu prices before checkout.'];
      expect(getBlockerGuidance(priceBlockers)).toContain('Accept updated menu prices to continue');

      const reconfigureBlockers = ['Please reconfigure items with discontinued sizes or options.'];
      expect(getBlockerGuidance(reconfigureBlockers)).toContain('Reconfigure unavailable items to continue');
    });

    it('returns empty array when there are no blockers', () => {
      expect(getBlockerGuidance([])).toEqual([]);
    });

    it('keeps CTA rendered and visibly disabled when checkout requirements are unmet', () => {
      expect(cartViewSource).toContain('testID="cart-checkout-cta"');
      expect(cartViewSource).toContain('!cartState.isReadyForCheckout && styles.checkoutBtnDisabled');
      expect(cartViewSource).toContain('!cartState.isReadyForCheckout && styles.checkoutBtnTextDisabled');
      expect(cartViewSource).toContain('testID="checkout-blocker-guidance"');
    });

    it('protects against duplicate rapid taps with submission debouncing', () => {
      expect(cartViewSource).toContain('isSubmittingCheckout');
      expect(cartViewSource).toContain('setIsSubmittingCheckout(true)');
      expect(cartViewSource).toContain('handleProceedToCheckout');
    });
  });

  // =========================================================================
  // 6. FUNCTIONAL PRESERVATION & CART STORE BEHAVIOR
  // =========================================================================
  describe('6. Functional Preservation & Cart Store Regression Protection', () => {
    beforeEach(async () => {
      await cartStore.clearCart();
    });

    const sampleItem: CartItem = {
      id: 'test-cart-item-1',
      itemHash: 'hash-test-item-1',
      productId: 'prod-margherita-1',
      productName: 'Margherita Pizza',
      categorySlug: 'pizza',
      imageUrl: null,
      sizeId: 'size-medium',
      sizeName: 'Medium (10")',
      sizePrice: 0,
      quantity: 2,
      basePrice: 5000,
      unitPrice: 5000,
      lineTotal: 10000,
      customizations: [],
    };

    it('adds item and recalculates subtotal and estimated total correctly', async () => {
      await cartStore.addItem(sampleItem);
      const state = cartStore.getState();

      expect(state.items).toHaveLength(1);
      expect(state.itemCount).toBe(2);
      expect(state.subtotal).toBe(10000);
      expect(state.items[0].productName).toBe('Margherita Pizza');
    });

    it('updates quantity and adjusts line totals and subtotals deterministically', async () => {
      await cartStore.addItem(sampleItem);
      await cartStore.updateQuantity('test-cart-item-1', 3);

      let state = cartStore.getState();
      expect(state.items[0].quantity).toBe(3);
      expect(state.items[0].lineTotal).toBe(15000);
      expect(state.subtotal).toBe(15000);

      await cartStore.updateQuantity('test-cart-item-1', 1);
      state = cartStore.getState();
      expect(state.items[0].quantity).toBe(1);
      expect(state.items[0].lineTotal).toBe(5000);
      expect(state.subtotal).toBe(5000);
    });

    it('removes item safely and resets cart totals', async () => {
      await cartStore.addItem(sampleItem);
      expect(cartStore.getState().items).toHaveLength(1);

      await cartStore.removeItem('test-cart-item-1');
      const state = cartStore.getState();
      expect(state.items).toHaveLength(0);
      expect(state.subtotal).toBe(0);
      expect(state.estimatedTotal).toBe(0);
    });

    it('verifies delivery fee calculates correctly and pickup remains strictly ₦0', async () => {
      await cartStore.addItem(sampleItem);

      // Reset address details -> address blocker present
      await cartStore.setFulfillmentType('delivery');
      await cartStore.setDeliveryDetails('', '');
      let state = cartStore.getState();
      expect(state.isReadyForCheckout).toBe(false);
      expect(state.checkoutBlockers.some((b) => b.includes('address') || b.includes('room'))).toBe(true);

      // Also unsetting landmark triggers landmark blocker
      await cartStore.setLandmark(null);
      state = cartStore.getState();
      expect(state.isReadyForCheckout).toBe(false);
      expect(state.checkoutBlockers.some((b) => b.includes('landmark'))).toBe(true);

      // Select valid landmark and enter room address
      const landmark = deliveryPricingEngine.getActiveLandmarks()[0];
      await cartStore.setLandmark(landmark);
      await cartStore.setDeliveryDetails('Moremi Hall, Room 204', 'Call gate');

      state = cartStore.getState();
      expect(state.deliveryFee).toBeGreaterThanOrEqual(500);
      expect(state.estimatedTotal).toBe(state.subtotal + state.deliveryFee);
      expect(state.isReadyForCheckout).toBe(true);

      // Switch to King Jaja Pickup -> fee is 0 and immediately ready
      await cartStore.setFulfillmentType('pickup');
      state = cartStore.getState();
      expect(state.deliveryFee).toBe(0);
      expect(state.estimatedTotal).toBe(state.subtotal);
      expect(state.isReadyForCheckout).toBe(true);
    });
  });
});
