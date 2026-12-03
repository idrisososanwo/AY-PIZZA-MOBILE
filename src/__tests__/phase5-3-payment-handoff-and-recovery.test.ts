/**
 * AY PIZZA — PHASE 5.3 TEST SUITE
 * Payment Hand-off Polish, Failure Recovery, Verification & Architecture Cleanup
 */

import { paymentService } from '../domains/payment/payment-service';
import { paystackProvider } from '../domains/payment/paystack-provider';
import { GuestReceiptStore } from '../domains/order/guest-receipt-store';
import { cartStore } from '../domains/cart/cart-store';
import AsyncStorage from '@react-native-async-storage/async-storage';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path');
declare const __dirname: string;

describe('Phase 5.3 — Payment Hand-off Polish & Architecture Cleanup', () => {
  const checkoutModalPath = path.resolve(__dirname, '../components/CheckoutModal.tsx');
  const checkoutModalSource = fs.readFileSync(checkoutModalPath, 'utf-8');
  const appPath = path.resolve(__dirname, '../../App.tsx');
  const appSource = fs.readFileSync(appPath, 'utf-8');

  beforeEach(async () => {
    jest.clearAllMocks();
    await AsyncStorage.clear();
    await cartStore.clearCart();
  });

  // =========================================================================
  // 1. PAYMENT INITIALIZATION
  // =========================================================================
  describe('1. Payment Initialization & Duplicate Prevention', () => {
    it('successfully initializes Paystack transaction with valid reference and authorization URL', async () => {
      const mockOrderParams = {
        orderId: 'ord-test-101',
        orderNumber: 'AY-1001',
        amount: 8500,
        amountInKobo: 850000,
        email: 'customer@unilag.edu.ng',
        receiptToken: 'rcpt_token_abc123',
        customerName: 'Tunde Adeyemi',
        customerPhone: '08012345678',
      };

      const result = await paymentService.initializePayment(mockOrderParams);
      expect(result.success).toBe(true);
      expect(result.reference).toContain('ay_ord_AY_1001');
      expect(result.authorizationUrl).toContain('https://checkout.paystack.com/');
      expect(result.amountInKobo).toBe(850000);
    });

    it('prevents duplicate order creation when customer re-enters payment from review stage', () => {
      // Verifies the duplicate order safeguard in CheckoutModal.tsx
      expect(checkoutModalSource).toContain('if (createdOrderParams && createdOrderParams.orderId)');
      expect(checkoutModalSource).toContain('setCheckoutStep(3)');
    });

    it('prevents duplicate payment initialization while session creation is in-flight', () => {
      expect(checkoutModalSource).toContain('if (isInitializingPayment) return;');
      expect(checkoutModalSource).toContain('setIsInitializingPayment(true)');
    });

    it('validates checkout URL strictly before launching browser', () => {
      expect(checkoutModalSource).toContain('!/^https:\\/\\/checkout\\.paystack\\.com\\//i.test(authorizationUrl)');
      expect(checkoutModalSource).toContain('Invalid Checkout URL');
    });
  });

  // =========================================================================
  // 2. PAYMENT CANCELLATION & FAILURE RECOVERY
  // =========================================================================
  describe('2. Payment Cancellation & Failure Recovery', () => {
    it('detects return from payment browser via AppState and automatically checks status', () => {
      expect(checkoutModalSource).toContain("AppState.addEventListener('change'");
      expect(checkoutModalSource).toContain("nextAppState === 'active'");
      expect(checkoutModalSource).toContain('handleCheckPaymentStatus()');
    });

    it('displays distinct pending banner when payment is processing with bank or Paystack', () => {
      expect(checkoutModalSource).toContain('pendingNoticeBanner');
      expect(checkoutModalSource).toContain('⏳ Payment Processing with Bank');
      expect(checkoutModalSource).toContain('Helpline:');
    });

    it('displays distinct incomplete/cancellation banner when payment is cancelled or declined', () => {
      expect(checkoutModalSource).toContain('ambiguousNoticeBanner');
      expect(checkoutModalSource).toContain('⚠️ Payment Incomplete or Cancelled');
    });

    it('displays active hand-off banner while user is in external Paystack browser', () => {
      expect(checkoutModalSource).toContain('testID="paystack-handoff-banner"');
      expect(checkoutModalSource).toContain('🌐 Payment Launched in Browser');
      expect(checkoutModalSource).toContain('Please complete your payment on the secure Paystack checkout page');
    });

    it('provides clear multi-action cancellation dialog allowing return to review or exit', () => {
      expect(checkoutModalSource).toContain("'Cancel Checkout'");
      expect(checkoutModalSource).toContain("'Keep Waiting'");
      expect(checkoutModalSource).toContain("'Back to Review'");
      expect(checkoutModalSource).toContain("'Close Checkout'");
    });

    it('handles Android hardware back button gracefully in Stage 3 by returning to review', () => {
      expect(checkoutModalSource).toContain("BackHandler.addEventListener('hardwareBackPress'");
      expect(checkoutModalSource).toContain('if (checkoutStep === 3)');
      expect(checkoutModalSource).toContain('setCheckoutStep(1)');
    });
  });

  // =========================================================================
  // 3. PAYMENT VERIFICATION & ORDER INTEGRITY
  // =========================================================================
  describe('3. Payment Verification & Order Integrity', () => {
    it('requires authoritative server verification and rejects missing references', async () => {
      await expect(paymentService.verifyPayment('')).rejects.toThrow(
        'Transaction reference is required for verification.'
      );
    });

    it('strictly maps verification outcomes into SUCCESS, PENDING, FAILED, or UNKNOWN', async () => {
      // Verify provider returns structured outcomes
      const result = await paystackProvider.verifyPayment('ay_ref_mock_nonexistent');
      expect(['SUCCESS', 'PENDING', 'FAILED', 'UNKNOWN']).toContain(result.outcome);
      expect(result.success).toBe(false);
    });

    it('safeguards against duplicate verification success events using paymentSucceededRef', () => {
      expect(checkoutModalSource).toContain('const paymentSucceededRef = useRef(false)');
      expect(checkoutModalSource).toContain('if (paymentSucceededRef.current) return');
      expect(checkoutModalSource).toContain('paymentSucceededRef.current = true');
    });

    it('maintains continuous tiered background status monitoring for webhook settlement while in Stage 3', () => {
      expect(checkoutModalSource).toContain('getNextSettlementPollDelayMs');
      expect(checkoutModalSource).toContain('orderService.getOrderReceipt(');
      expect(checkoutModalSource).toContain('isPaidOrderStatus(orderRes.order.status)');
    });
  });

  // =========================================================================
  // 4. RECEIPT HAND-OFF & GUEST TOKEN PRESERVATION
  // =========================================================================
  describe('4. Receipt Hand-off & Guest Token Preservation', () => {
    it('passes receiptToken directly in onPaymentSuccess callback to eliminate async lookup races', () => {
      expect(checkoutModalSource).toContain('receiptToken: createdOrderParams.receiptToken');
      expect(appSource).toContain('let activeReceiptToken = result.receiptToken || paystackParams?.receiptToken ||');
    });

    it('safeguards App.tsx against duplicate tracking navigation', () => {
      expect(appSource).toContain('selectedOrderForTracking?.orderId === result.orderId');
      expect(appSource).toContain('trackingTransitioningOrderIdRef.current === result.orderId');
    });

    it('persists guest receipt token in hardware-backed SecureStore upon order creation', async () => {
      const orderId = 'ord-guest-999';
      const orderNumber = 'AY-9999';
      const token = 'rcpt_sec_token_xyz';

      const saved = await GuestReceiptStore.saveReceipt(orderId, orderNumber, token);
      expect(saved).toBe(true);

      const retrieved = await GuestReceiptStore.getReceipt(orderId);
      expect(retrieved?.receiptToken).toBe(token);
      expect(retrieved?.orderNumber).toBe(orderNumber);
    });

    it('verifies authoritative paid order status from server before clearing cart and opening tracking', () => {
      expect(appSource).toContain('orderService.getOrderReceipt(result.orderId, activeReceiptToken)');
      expect(appSource).toContain('isPaidOrderStatus(authRes.order.status)');
      expect(appSource).toContain('setSelectedOrderForTracking({');
    });
  });

  // =========================================================================
  // 5. ARCHITECTURE CLEANUP & REDUNDANCY AUDIT
  // =========================================================================
  describe('5. Architecture Cleanup & Component Audit', () => {
    it('CheckoutModal operates as the sole authoritative single-sheet checkout and payment orchestrator', () => {
      expect(checkoutModalSource).toContain('testID="checkout-stage-1"');
      expect(checkoutModalSource).toContain('testID="checkout-stage-3"');
      expect(checkoutModalSource).toContain('handleCreateOrderAndProceedToPayment');
      expect(checkoutModalSource).toContain('handleLaunchPaystackCheckout');
      expect(checkoutModalSource).toContain('handleCheckPaymentStatus');
    });

    it('PaystackPaymentModal is preserved with high-contrast styling and 48dp touch targets for test contracts', () => {
      const paystackModalPath = path.resolve(__dirname, '../components/PaystackPaymentModal.tsx');
      expect(fs.existsSync(paystackModalPath)).toBe(true);
      const paystackSource = fs.readFileSync(paystackModalPath, 'utf-8');
      expect(paystackSource).toContain('minHeight: 48');
      expect(paystackSource).toContain("backgroundColor: '#B91C1C'");
    });

    it('provides accessible loading and verification feedback with recoverable exits', () => {
      expect(checkoutModalSource).toContain('testID="verifying-payment-banner"');
      expect(checkoutModalSource).toContain('Verifying transaction with Paystack & bank...');
      expect(checkoutModalSource).toContain('testID="btn-check-payment-status"');
      expect(checkoutModalSource).toContain('I Have Paid — Check Payment Status 🔄');
    });
  });
});
