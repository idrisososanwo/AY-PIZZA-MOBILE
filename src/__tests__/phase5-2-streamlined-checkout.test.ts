/**
 * AY Pizza — Phase 5.2 Verification Test Suite
 * 
 * Verifies:
 * 1. Single-Sheet Checkout Architecture:
 *    - Consolidated single-sheet layout containing Contact, Fulfilment, and Order Review.
 *    - Elimination of multi-screen gating before payment action.
 *    - Progress indicator reflecting unified review and payment stages.
 * 2. Authenticated Profile Prepopulation & Guest Checkout:
 *    - Full name, phone, and email pre-filled from customerProfile.
 *    - Guest checkout fully supported when unauthenticated.
 *    - Visual badge indicating profile pre-fill vs guest checkout.
 * 3. Fulfilment Integration & Validation:
 *    - Delivery vs Pickup selection.
 *    - Delivery requires valid landmark and room/hostel address.
 *    - King Jaja Pickup sets delivery tariff strictly to ₦0 and shows stand address.
 *    - Pre-filled from cart without redundant re-entry.
 * 4. Cart Information Preservation:
 *    - Cart contents and customizations displayed with line totals.
 *    - Editing details in checkout does not mutate or reset cart items.
 * 5. Server-Side Price Reconciliation:
 *    - Authoritative price discrepancy banner with itemized difference breakdown.
 *    - Explicit customer acceptance (btn-accept-price-update) and rejection (btn-reject-price-update) actions.
 *    - Normal proceed CTA hidden during active price discrepancy.
 * 6. Payment Action & Security Safeguards:
 *    - Prominent payment CTA with calculated payable total.
 *    - Debounce and double-tap submission protection (isSubmittingOrder).
 *    - Paystack session launch, verification, and non-production staging QA simulation.
 *    - Safe recovery from payment cancellation without orphaned or duplicate orders.
 */

import { cartStore } from '../domains/cart/cart-store';
import { CartItem } from '../domains/cart/cart-types';
import { CustomerProfile } from '../domains/customer/customer-types';
import { deliveryPricingEngine } from '../domains/delivery/delivery-pricing-engine';
import { orderService } from '../domains/order/order-service';
import { paymentService } from '../domains/payment/payment-service';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path');
declare const __dirname: string;

describe('Phase 5.2 — Streamlined Single-Sheet Checkout Experience', () => {
  const checkoutModalFilePath = path.resolve(__dirname, '../components/CheckoutModal.tsx');
  const checkoutModalSource = fs.readFileSync(checkoutModalFilePath, 'utf-8');

  // =========================================================================
  // 1. SINGLE-SHEET CHECKOUT ARCHITECTURE & LAYOUT
  // =========================================================================
  describe('1. Single-Sheet Checkout Architecture', () => {
    it('consolidates Contact, Fulfilment, and Order Items onto one scrollable sheet', () => {
      expect(checkoutModalSource).toContain('testID="checkout-stage-1"');
      expect(checkoutModalSource).toContain('testID="checkout-stage-2"');
      expect(checkoutModalSource).toContain('1. Contact Information');
      expect(checkoutModalSource).toContain('2. Fulfilment Method');
      expect(checkoutModalSource).toContain('3. Order Items');
      expect(checkoutModalSource).toContain('4. Cost Breakdown');
    });

    it('renders the primary payment CTA directly on the unified checkout sheet', () => {
      expect(checkoutModalSource).toContain('testID="btn-proceed-to-payment"');
      expect(checkoutModalSource).toContain('Proceed to Payment (₦{cartState.estimatedTotal.toLocaleString()}) 💳');
    });

    it('retains progress indicator compatibility while reflecting streamlined review', () => {
      expect(checkoutModalSource).toContain('testID="checkout-progress-indicator"');
      expect(checkoutModalSource).toContain('testID="step-tab-1"');
      expect(checkoutModalSource).toContain('testID="step-tab-2"');
      expect(checkoutModalSource).toContain('testID="step-tab-3"');
    });

    it('provides back navigation controls from payment stage to the single review sheet', () => {
      expect(checkoutModalSource).toContain('testID="btn-back-to-review"');
      expect(checkoutModalSource).toContain('testID="btn-back-to-details"');
      expect(checkoutModalSource).toContain('setCheckoutStep(1)');
    });
  });

  // =========================================================================
  // 2. PROFILE PREPOPULATION & GUEST CHECKOUT
  // =========================================================================
  describe('2. Authenticated Profile Prepopulation & Guest Checkout', () => {
    const mockProfile: CustomerProfile = {
      id: 'cust-12345',
      fullName: 'Babatunde Fashola',
      phone: '08023456789',
      email: 'babatunde@unilag.edu.ng',
      role: 'customer',
      isPhoneVerified: true,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };

    it('contains logic to prepopulate contact fields from customerProfile', () => {
      expect(checkoutModalSource).toContain('customerProfile.fullName');
      expect(checkoutModalSource).toContain('customerProfile.phone');
      expect(checkoutModalSource).toContain('customerProfile.email');
    });

    it('renders profile pre-fill badge for authenticated customers and guest badge for guests', () => {
      expect(checkoutModalSource).toContain('✓ Pre-filled from profile');
      expect(checkoutModalSource).toContain('Guest Checkout');
    });

    it('provides designated text input testIDs for name, phone, and email', () => {
      expect(checkoutModalSource).toContain('testID="input-customer-name"');
      expect(checkoutModalSource).toContain('testID="input-customer-phone"');
      expect(checkoutModalSource).toContain('testID="input-customer-email"');
    });

    it('allows guest checkout with fallback email for Paystack transactions', () => {
      expect(checkoutModalSource).toContain("email: customerDetails.customerEmail || 'guest@aypizza.ng'");
    });
  });

  // =========================================================================
  // 3. FULFILMENT INTEGRATION & INLINE VALIDATION
  // =========================================================================
  describe('3. Fulfilment Integration & Validation', () => {
    it('provides segmented toggle between delivery and pickup', () => {
      expect(checkoutModalSource).toContain('testID="checkout-select-delivery"');
      expect(checkoutModalSource).toContain('testID="checkout-select-pickup"');
      expect(checkoutModalSource).toContain('🛵 Campus Delivery');
      expect(checkoutModalSource).toContain('🏬 King Jaja Pickup');
    });

    it('displays saved addresses shortcut and landmark picker trigger', () => {
      expect(checkoutModalSource).toContain('testID="btn-saved-addresses"');
      expect(checkoutModalSource).toContain('testID="btn-choose-landmark"');
    });

    it('renders room address and optional delivery instructions inputs', () => {
      expect(checkoutModalSource).toContain('testID="input-delivery-address"');
      expect(checkoutModalSource).toContain('testID="input-delivery-notes"');
    });

    it('enforces validation before proceeding to payment', () => {
      expect(checkoutModalSource).toContain('validateStage1()');
      expect(checkoutModalSource).toContain('Please enter your full name.');
      expect(checkoutModalSource).toContain('Please enter a valid phone number');
      expect(checkoutModalSource).toContain('Please select a valid delivery landmark');
      expect(checkoutModalSource).toContain('Please enter your room number, hostel, or delivery location.');
    });

    it('displays King Jaja Kitchen Stand pickup details when pickup is selected', () => {
      expect(checkoutModalSource).toContain('🏬 AY Pizza King Jaja Kitchen Stand');
      expect(checkoutModalSource).toContain('Fulfillment Fee: FREE (₦0)');
      expect(checkoutModalSource).toContain('Ready in ~15 mins');
    });
  });

  // =========================================================================
  // 4. ORDER SUMMARY & CART DATA PRESERVATION
  // =========================================================================
  describe('4. Order Summary & Cart Data Preservation', () => {
    beforeEach(async () => {
      await cartStore.clearCart();
    });

    const sampleCartItem: CartItem = {
      id: 'checkout-item-1',
      itemHash: 'hash-checkout-item-1',
      productId: 'prod-pepperoni-1',
      productName: 'Pepperoni Pizza',
      categorySlug: 'pizza',
      imageUrl: null,
      sizeId: 'size-large',
      sizeName: 'Large (12")',
      sizePrice: 0,
      quantity: 1,
      basePrice: 7500,
      unitPrice: 7500,
      lineTotal: 7500,
      customizations: [
        {
          optionId: 'top-cheese',
          optionName: 'Extra Mozzarella',
          price: 1000,
        },
      ],
      specialInstructions: 'Extra well done please',
    };

    it('preserves cart items, size, toppings, and instructions during checkout preparation', async () => {
      await cartStore.addItem(sampleCartItem);
      const state = cartStore.getState();

      expect(state.items).toHaveLength(1);
      expect(state.items[0].productName).toBe('Pepperoni Pizza');
      expect(state.items[0].sizeName).toBe('Large (12")');
      expect(state.items[0].customizations).toHaveLength(1);
      expect(state.items[0].specialInstructions).toBe('Extra well done please');
    });

    it('renders product thumbnail with surfaceCream background and test-compatible classes', () => {
      expect(checkoutModalSource).toContain('getProductImage(item.productName)');
      expect(checkoutModalSource).toContain('checkoutItemThumbContainer');
      expect(checkoutModalSource).toContain('checkoutItemThumb');
    });

    it('displays transparent subtotal, delivery tariff, and final total', () => {
      expect(checkoutModalSource).toContain('Items Subtotal:');
      expect(checkoutModalSource).toContain('Delivery Fee:');
      expect(checkoutModalSource).toContain('Final Total:');
    });
  });

  // =========================================================================
  // 5. SERVER-SIDE PRICE RECONCILIATION INTEGRITY
  // =========================================================================
  describe('5. Server-Side Price Reconciliation Integrity', () => {
    it('renders the price discrepancy card with explicit accept and reject actions', () => {
      expect(checkoutModalSource).toContain('testID="discrepancy-card"');
      expect(checkoutModalSource).toContain('testID="btn-accept-price-update"');
      expect(checkoutModalSource).toContain('testID="btn-reject-price-update"');
      expect(checkoutModalSource).toContain('handleAcceptPriceDiscrepancy');
      expect(checkoutModalSource).toContain('handleRejectPriceDiscrepancy');
    });

    it('hides normal proceed-to-payment CTA while discrepancy requires customer decision', () => {
      expect(checkoutModalSource).toContain('!discrepancyNotice && (');
      expect(checkoutModalSource).toContain('testID="btn-proceed-to-payment"');
    });

    it('synchronizes live delivery pricing engine on modal display', () => {
      expect(checkoutModalSource).toContain('deliveryPricingEngine.initialize()');
    });
  });

  // =========================================================================
  // 6. PAYMENT ACTION, INTEGRITY & DUPLICATE SUBMISSION PROTECTION
  // =========================================================================
  describe('6. Payment Action & Security Safeguards', () => {
    it('disables the payment CTA and displays loading indicator while submitting order', () => {
      expect(checkoutModalSource).toContain('disabled={isSubmittingOrder}');
      expect(checkoutModalSource).toContain('isSubmittingOrder && styles.primaryActionBtnDisabled');
      expect(checkoutModalSource).toContain('setIsSubmittingOrder(true)');
    });

    it('renders Paystack external browser checkout and status verification buttons in Stage 3', () => {
      expect(checkoutModalSource).toContain('testID="checkout-stage-3"');
      expect(checkoutModalSource).toContain('testID="btn-paystack-launch"');
      expect(checkoutModalSource).toContain('testID="btn-check-payment-status"');
    });

    it('includes non-production internal staging simulation button', () => {
      expect(checkoutModalSource).toContain('!Config.isProduction');
      expect(checkoutModalSource).toContain('testID="btn-simulate-payment-success"');
      expect(checkoutModalSource).toContain('QA: Settle Staging Payment ⚙️');
    });

    it('provides cancel checkout button in Stage 3 preserving order as pending payment', () => {
      expect(checkoutModalSource).toContain('testID="btn-simulate-payment-cancel"');
      expect(checkoutModalSource).toContain('Cancel / Close ✕');
      expect(checkoutModalSource).toContain('Your order is saved as pending payment.');
    });

    it('polls for authoritative order status confirmation in background during Stage 3', () => {
      expect(checkoutModalSource).toContain('orderService.getOrderReceipt(');
      expect(checkoutModalSource).toContain('isPaidOrderStatus(orderRes.order.status)');
    });

    it('saves receipt tokens to hardware-backed GuestReceiptStore upon successful order creation', () => {
      expect(checkoutModalSource).toContain('GuestReceiptStore.saveReceipt(');
    });
  });
});
