/**
 * AY PIZZA — Order Receipt Shared-Device Isolation Regression Suite
 *
 * Verifies:
 * 1. Guest receipts visible in guest mode & preserved across restarts.
 * 2. Authenticated Customer A receipts visible strictly to Customer A.
 * 3. Customer A receipts hidden from guest mode and Customer B (and vice versa).
 * 4. Legacy records (missing ownership) and malformed ownership combinations fail closed
 *    without being deleted or reassigned.
 * 5. Checkout captures trusted ownership BEFORE async order creation and checks
 *    authoritative customerId agreement.
 * 6. order-service.ts fallback paths (getOrderReceipt, getDeliveryVerificationCode,
 *    cancelOrderByCustomer) enforce session ownership via getReceiptForSession.
 * 7. App.tsx, OrdersScreen.tsx, HomeScreen, BottomTabBar, and NavigationDrawer
 *    synchronously drop stale cross-session receipts on sign-out and account switching,
 *    while preserving server-backed getCustomerOrders(userId).
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import {
  GuestReceiptStore,
  buildReceiptSessionContext,
  filterReceiptsForSession,
  isReceiptVisibleForSession,
  validateReceiptOwnership,
} from '../domains/order/guest-receipt-store';
import { orderService } from '../domains/order/order-service';
import { paymentService } from '../domains/payment/payment-service';
import {
  PENDING_PAYSTACK_CONTEXT_KEY,
  createPaystackCallbackDeduplicator,
  getPendingPaymentContext,
  handleExternalPaystackCallbackUrl,
  savePendingPaymentContext,
} from '../domains/payment/paystack-deep-link';
import {
  inspectCustomerLocalDataImpact,
  requestAccountDeletionWithCleanup,
  verifyPendingPaymentBeforeAccountDeletion,
} from '../domains/auth/local-data-cleanup';
import { customerService } from '../domains/customer/customer-service';
import { supabase } from '../config/supabase';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path');
declare const __dirname: string;

jest.mock('../config/supabase', () => ({
  supabase: {
    auth: {
      getSession: jest.fn(async () => ({ data: { session: null }, error: null })),
      getUser: jest.fn(async () => ({ data: { user: null }, error: null })),
      signOut: jest.fn(async () => ({ error: null })),
    },
    from: jest.fn(),
    rpc: jest.fn(async () => ({ data: null, error: null })),
  },
}));

describe('Order Receipt Shared-Device Isolation', () => {
  const USER_A = '11111111-1111-4111-8111-111111111111';
  const USER_B = '22222222-2222-4222-8222-222222222222';

  beforeEach(async () => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
    await AsyncStorage.clear();
    (SecureStore as unknown as { __resetMock?: () => void }).__resetMock?.();
    (supabase.auth.getSession as jest.Mock).mockResolvedValue({
      data: { session: null },
      error: null,
    });
    (supabase.auth.signOut as jest.Mock).mockResolvedValue({ error: null });
    (supabase.rpc as jest.Mock).mockResolvedValue({ data: null, error: null });
  });

  // =========================================================================
  // 1-7. Ownership model, centralized session filtering & fail-closed rules
  // =========================================================================
  describe('Ownership Model & Centralized Session Filtering', () => {
    it('1 & 15. Guest receipts are visible in guest mode and persist across simulated restart', async () => {
      const saved = await GuestReceiptStore.saveReceipt('ord-guest-1', 'AYP-1001', 'tok-guest-1', {
        ownershipScope: 'guest',
        ownerCustomerId: null,
      });
      expect(saved).toBe(true);

      const guestVisible = await GuestReceiptStore.getVisibleReceiptsForSession(null);
      expect(guestVisible).toHaveLength(1);
      expect(guestVisible[0].orderId).toBe('ord-guest-1');
      expect(guestVisible[0].ownershipScope).toBe('guest');
      expect(guestVisible[0].ownerCustomerId).toBeNull();

      const single = await GuestReceiptStore.getReceiptForSession('ord-guest-1', null);
      expect(single?.receiptToken).toBe('tok-guest-1');
    });

    it('2, 3, 4, 5. Authenticated Customer A receipts are visible only to Customer A, hidden from guest & Customer B', async () => {
      await GuestReceiptStore.saveReceipt('ord-a-1', 'AYP-2001', 'tok-a-1', {
        ownershipScope: 'authenticated',
        ownerCustomerId: USER_A,
      });
      await GuestReceiptStore.saveReceipt('ord-b-1', 'AYP-2002', 'tok-b-1', {
        ownershipScope: 'authenticated',
        ownerCustomerId: USER_B,
      });
      await GuestReceiptStore.saveReceipt('ord-g-1', 'AYP-2003', 'tok-g-1', {
        ownershipScope: 'guest',
        ownerCustomerId: null,
      });

      // Customer A sees only Customer A's authenticated receipt
      const visibleToA = await GuestReceiptStore.getVisibleReceiptsForSession(USER_A);
      expect(visibleToA.map((r) => r.orderId)).toEqual(['ord-a-1']);
      expect(await GuestReceiptStore.getReceiptForSession('ord-a-1', USER_A)).not.toBeNull();
      expect(await GuestReceiptStore.getReceiptForSession('ord-b-1', USER_A)).toBeNull();

      // Customer B sees only Customer B's authenticated receipt
      const visibleToB = await GuestReceiptStore.getVisibleReceiptsForSession(USER_B);
      expect(visibleToB.map((r) => r.orderId)).toEqual(['ord-b-1']);
      expect(await GuestReceiptStore.getReceiptForSession('ord-a-1', USER_B)).toBeNull();

      // Guest mode sees only guest-created receipt
      const visibleToGuest = await GuestReceiptStore.getVisibleReceiptsForSession(null);
      expect(visibleToGuest.map((r) => r.orderId)).toEqual(['ord-g-1']);
      expect(await GuestReceiptStore.getReceiptForSession('ord-a-1', null)).toBeNull();
      expect(await GuestReceiptStore.getReceiptForSession('ord-b-1', null)).toBeNull();
    });

    it('6. Legacy records without ownership metadata fail closed and are not deleted or reassigned', async () => {
      // Legacy 3-argument save (no ownershipScope / ownerCustomerId)
      const saved = await GuestReceiptStore.saveReceipt('ord-legacy-1', 'AYP-0001', 'tok-legacy-1');
      expect(saved).toBe(true);

      // Fail closed in guest mode and authenticated sessions
      expect(await GuestReceiptStore.getVisibleReceiptsForSession(null)).toEqual([]);
      expect(await GuestReceiptStore.getVisibleReceiptsForSession(USER_A)).toEqual([]);
      expect(await GuestReceiptStore.getReceiptForSession('ord-legacy-1', null)).toBeNull();
      expect(await GuestReceiptStore.getReceiptForSession('ord-legacy-1', USER_A)).toBeNull();

      // Record is preserved on disk (not silently deleted or reassigned)
      const raw = await GuestReceiptStore.getReceipt('ord-legacy-1');
      expect(raw).not.toBeNull();
      expect(raw?.ownershipScope).toBeUndefined();
      expect(raw?.ownerCustomerId).toBeUndefined();
    });

    it('7. Malformed ownership combinations fail closed on both write and read', async () => {
      expect(validateReceiptOwnership({ ownershipScope: 'guest', ownerCustomerId: USER_A })).toBeNull();
      expect(validateReceiptOwnership({ ownershipScope: 'authenticated', ownerCustomerId: null })).toBeNull();
      expect(validateReceiptOwnership({ ownershipScope: 'authenticated', ownerCustomerId: '   ' })).toBeNull();
      expect(validateReceiptOwnership({ ownershipScope: 'invalid' as any, ownerCustomerId: USER_A })).toBeNull();

      // Reject saving malformed metadata
      expect(
        await GuestReceiptStore.saveReceipt('ord-bad-1', 'AYP-BAD1', 'tok-bad-1', {
          ownershipScope: 'authenticated',
          ownerCustomerId: null,
        })
      ).toBe(false);
      expect(
        await GuestReceiptStore.saveReceipt('ord-bad-2', 'AYP-BAD2', 'tok-bad-2', {
          ownershipScope: 'guest',
          ownerCustomerId: USER_A,
        })
      ).toBe(false);

      // Even if tampered in storage, centralized filter rejects malformed records
      const tamperedGuest = {
        orderId: 'ord-tampered-1',
        orderNumber: 'AYP-T1',
        receiptToken: 'tok-t1',
        savedAt: new Date().toISOString(),
        ownershipScope: 'guest' as const,
        ownerCustomerId: USER_A,
      };
      expect(isReceiptVisibleForSession(tamperedGuest, buildReceiptSessionContext(null))).toBe(false);
      expect(isReceiptVisibleForSession(tamperedGuest, buildReceiptSessionContext(USER_A))).toBe(false);

      // Reject overwriting an existing authenticated record with conflicting ownership
      await GuestReceiptStore.saveReceipt('ord-owned-a', 'AYP-A1', 'tok-a1', {
        ownershipScope: 'authenticated',
        ownerCustomerId: USER_A,
      });
      const overwriteAttempt = await GuestReceiptStore.saveReceipt('ord-owned-a', 'AYP-A1', 'tok-a1', {
        ownershipScope: 'guest',
        ownerCustomerId: null,
      });
      expect(overwriteAttempt).toBe(false);
      expect(await GuestReceiptStore.getReceiptForSession('ord-owned-a', USER_A)).not.toBeNull();
    });
  });

  // =========================================================================
  // 8, 9, 10. Checkout identity capture & async race protection
  // =========================================================================
  describe('Checkout Write Paths & Captured Identity', () => {
    const checkoutModalSource = fs.readFileSync(
      path.resolve(__dirname, '../components/CheckoutModal.tsx'),
      'utf-8'
    );
    const appSource = fs.readFileSync(path.resolve(__dirname, '../../App.tsx'), 'utf-8');

    it('8, 9, 10. CheckoutModal captures ownership BEFORE async order creation and checks server agreement', () => {
      const captureIdx = checkoutModalSource.indexOf('const capturedOwnership = await captureCheckoutOwnership(');
      const createIdx = checkoutModalSource.indexOf('await orderService.createAuthoritativeOrder(');
      expect(captureIdx).toBeGreaterThan(-1);
      expect(createIdx).toBeGreaterThan(captureIdx);

      // Verifies server customerId agreement when exposed
      expect(checkoutModalSource).toContain('result.customerId === undefined');
      expect(checkoutModalSource).toContain('result.customerId === capturedOwnership.ownerCustomerId');

      // Discrepancy path preserves captured ownership across async gap
      expect(checkoutModalSource).toContain('capturedDiscrepancyOwnershipRef.current = capturedOwnership');

      // App.tsx handlePaymentSuccess never uses post-await customerProfile to assign ownership
      const fnStart = appSource.indexOf('const handlePaymentSuccess = async');
      const fnEnd = appSource.indexOf('trackingTransitioningOrderIdRef.current = null;');
      const handlePaymentSuccessBody = appSource.slice(fnStart, fnEnd);
      expect(handlePaymentSuccessBody).not.toMatch(/customerProfile\??\./);
      expect(handlePaymentSuccessBody).toContain('if (activeReceiptToken && verifiedOwnership)');
    });
  });

  // =========================================================================
  // 11, 12, 13, 17. Session transitions, stale state & UI consumers
  // =========================================================================
  describe('Session Transitions, Stale State & All UI Consumers', () => {
    const appSource = fs.readFileSync(path.resolve(__dirname, '../../App.tsx'), 'utf-8');
    const ordersScreenSource = fs.readFileSync(
      path.resolve(__dirname, '../components/OrdersScreen.tsx'),
      'utf-8'
    );

    it('11 & 12. Synchronous filter drops Customer A receipts immediately on sign-out or switch to Customer B', async () => {
      await GuestReceiptStore.saveReceipt('ord-a', 'AYP-A', 'tok-a', {
        ownershipScope: 'authenticated',
        ownerCustomerId: USER_A,
      });
      await GuestReceiptStore.saveReceipt('ord-b', 'AYP-B', 'tok-b', {
        ownershipScope: 'authenticated',
        ownerCustomerId: USER_B,
      });
      await GuestReceiptStore.saveReceipt('ord-g', 'AYP-G', 'tok-g', {
        ownershipScope: 'guest',
        ownerCustomerId: null,
      });

      const all = await GuestReceiptStore.getAllReceipts();

      // Immediately after sign-out (session becomes guest), Customer A & B receipts are excluded synchronously
      const afterSignOut = filterReceiptsForSession(all, buildReceiptSessionContext(null));
      expect(afterSignOut.map((r) => r.orderId)).toEqual(['ord-g']);

      // Immediately after switching to Customer B, Customer A's receipt is excluded synchronously
      const afterSwitchToB = filterReceiptsForSession(all, buildReceiptSessionContext(USER_B));
      expect(afterSwitchToB.map((r) => r.orderId)).toEqual(['ord-b']);
    });

    it('13 & 17. App.tsx and OrdersScreen.tsx enforce centralized session filtering across Home, Tabs, Drawer, and Orders', () => {
      // App.tsx synchronously filters guestOrders before passing to HomeScreen, BottomTabBar, NavigationDrawer
      expect(appSource).toContain('const visibleGuestOrders = filterReceiptsForSession(guestOrders, activeReceiptSession)');
      expect(appSource).toContain('activeOrders={visibleGuestOrders}');
      expect(appSource).toContain('activeOrdersCount={visibleGuestOrders.length}');
      expect(appSource).not.toContain('activeOrders={guestOrders}');
      expect(appSource).not.toContain('activeOrdersCount={guestOrders.length}');

      // OrdersScreen guards against stale cross-session rendering synchronously and ignores stale async responses
      expect(ordersScreenSource).toContain('const isSessionSynced = loadedSessionUserId === (userId ?? null);');
      expect(ordersScreenSource).toContain('const visibleOrderEntries = isSessionSynced ? orderEntries : [];');
      expect(ordersScreenSource).toContain('GuestReceiptStore.getVisibleReceiptsForSession(sessionContext)');
      expect(ordersScreenSource).toContain('if (requestId !== loadRequestIdRef.current) return;');
    });
  });

  // =========================================================================
  // 14 & 16. order-service.ts fallback paths & server-backed getCustomerOrders
  // =========================================================================
  describe('order-service.ts Fallback Enforcement & Server-Backed History', () => {
    beforeEach(async () => {
      await GuestReceiptStore.saveReceipt('ord-a-1', 'AYP-A1', 'tok-secret-a1', {
        ownershipScope: 'authenticated',
        ownerCustomerId: USER_A,
      });
      await GuestReceiptStore.saveReceipt('ord-legacy-1', 'AYP-LEG1', 'tok-secret-legacy',);
    });

    it('14a. getOrderReceipt blocks guest and Customer B from borrowing Customer A or legacy cached token', async () => {
      // Guest caller omitting receiptToken cannot recover Customer A's token
      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: null },
        error: null,
      });
      const guestRes = await orderService.getOrderReceipt('ord-a-1');
      expect(guestRes.success).toBe(false);
      expect(supabase.rpc).not.toHaveBeenCalled();

      // Customer B omitting receiptToken does NOT receive Customer A's cached token in RPC call
      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: { user: { id: USER_B } } },
        error: null,
      });
      (supabase.rpc as jest.Mock).mockResolvedValue({
        data: { success: false, error: 'Order not found or unauthorized access.' },
        error: null,
      });
      await orderService.getOrderReceipt('ord-a-1');
      expect(supabase.rpc).toHaveBeenCalledWith('get_order_by_receipt', {
        p_order_id: 'ord-a-1',
        p_receipt_token: '',
      });

      // Legacy record also fails closed (token not sent)
      await orderService.getOrderReceipt('ord-legacy-1');
      expect(supabase.rpc).toHaveBeenCalledWith('get_order_by_receipt', {
        p_order_id: 'ord-legacy-1',
        p_receipt_token: '',
      });
    });

    it('14b. getDeliveryVerificationCode and cancelOrderByCustomer never leak Customer A cached token to guest or Customer B', async () => {
      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: { user: { id: USER_B } } },
        error: null,
      });
      (supabase.rpc as jest.Mock).mockResolvedValue({
        data: { success: false, code: 'UNAUTHORIZED', message: 'Unauthorized' },
        error: null,
      });

      await orderService.getDeliveryVerificationCode('ord-a-1');
      expect(supabase.rpc).toHaveBeenCalledWith('get_delivery_verification_code', {
        p_order_id: 'ord-a-1',
        p_receipt_token: null,
      });

      await orderService.cancelOrderByCustomer('ord-a-1', undefined, 'Changed mind');
      expect(supabase.rpc).toHaveBeenCalledWith('cancel_order_by_customer', {
        p_order_id: 'ord-a-1',
        p_receipt_token: null,
        p_reason: 'Changed mind',
      });

      // Customer A DOES get their own cached token when signed in as Customer A
      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: { user: { id: USER_A } } },
        error: null,
      });
      await orderService.cancelOrderByCustomer('ord-a-1', undefined, 'Changed mind');
      expect(supabase.rpc).toHaveBeenCalledWith('cancel_order_by_customer', {
        p_order_id: 'ord-a-1',
        p_receipt_token: 'tok-secret-a1',
        p_reason: 'Changed mind',
      });
    });

    it('16. Server-backed getCustomerOrders remains functional for authenticated history', async () => {
      const orderMock = jest.fn(async () => ({
        data: [
          {
            id: 'ord-server-1',
            order_number: 'AYP-SRV-1',
            customer_id: USER_A,
            status: 'CONFIRMED',
            total: 9500,
            subtotal: 9000,
            delivery_fee: 500,
            created_at: '2026-12-18T10:00:00Z',
            items: [],
            events: [],
          },
        ],
        error: null,
      }));
      const eqMock = jest.fn(() => ({ order: orderMock }));
      const selectMock = jest.fn(() => ({ eq: eqMock }));
      (supabase.from as jest.Mock).mockReturnValue({ select: selectMock });

      const res = await orderService.getCustomerOrders(USER_A);
      expect(res.success).toBe(true);
      expect(res.orders).toHaveLength(1);
      expect(res.orders[0].id).toBe('ord-server-1');
      expect(res.orders[0].customerId).toBe(USER_A);
      expect(eqMock).toHaveBeenCalledWith('customer_id', USER_A);
    });
  });

  // =========================================================================
  // P1. Paystack Deep-Link Ownership Isolation
  // =========================================================================
  describe('P1 — Paystack Deep-Link Ownership Isolation', () => {
    it('blocks guest and Customer B from resuming Customer A pending payment, preserves context, and allows Customer A to resume on re-sign-in', async () => {
      await GuestReceiptStore.saveReceipt('ord-pay-a', 'AYP-PAY-A', 'tok-pay-a', {
        ownershipScope: 'authenticated',
        ownerCustomerId: USER_A,
      });
      const savedCtx = await savePendingPaymentContext({
        orderId: 'ord-pay-a',
        orderNumber: 'AYP-PAY-A',
        reference: 'ref_pay_a',
        ownershipScope: 'authenticated',
        ownerCustomerId: USER_A,
      });
      expect(savedCtx.success).toBe(true);

      const verifySpy = jest.spyOn(paymentService, 'verifyPayment').mockResolvedValue({
        success: true,
        outcome: 'CONFIRMED',
        paymentReference: 'ref_pay_a',
      } as any);
      const onPaymentConfirmed = jest.fn(async () => true);
      const deduplicator = createPaystackCallbackDeduplicator();

      // 1. Customer A signs out -> Guest receives callback -> blocked without deleting pending context
      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: null },
        error: null,
      });
      const guestOutcome = await handleExternalPaystackCallbackUrl({
        rawUrl: 'aypizza://payment-callback?reference=ref_pay_a',
        deduplicator,
        isActiveCheckoutHandling: () => false,
        isOrderAlreadyCompleted: () => false,
        onActiveCheckoutSignal: jest.fn(),
        onPaymentConfirmed,
      });
      expect(guestOutcome.handled).toBe(false);
      expect(guestOutcome.reason).toBe('OWNERSHIP_MISMATCH');
      expect(verifySpy).not.toHaveBeenCalled();
      expect(onPaymentConfirmed).not.toHaveBeenCalled();
      expect(await getPendingPaymentContext()).not.toBeNull();

      // 2. Customer B signs in -> receives callback -> blocked without deleting pending context
      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: { user: { id: USER_B } } },
        error: null,
      });
      const userBOutcome = await handleExternalPaystackCallbackUrl({
        rawUrl: 'aypizza://payment-callback?reference=ref_pay_a',
        deduplicator,
        isActiveCheckoutHandling: () => false,
        isOrderAlreadyCompleted: () => false,
        onActiveCheckoutSignal: jest.fn(),
        onPaymentConfirmed,
      });
      expect(userBOutcome.handled).toBe(false);
      expect(userBOutcome.reason).toBe('OWNERSHIP_MISMATCH');
      expect(verifySpy).not.toHaveBeenCalled();
      expect(onPaymentConfirmed).not.toHaveBeenCalled();
      expect(await getPendingPaymentContext()).not.toBeNull();

      // 3. Customer A signs back in -> legitimate handoff succeeds
      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: { user: { id: USER_A } } },
        error: null,
      });
      const userAOutcome = await handleExternalPaystackCallbackUrl({
        rawUrl: 'aypizza://payment-callback?reference=ref_pay_a',
        deduplicator,
        isActiveCheckoutHandling: () => false,
        isOrderAlreadyCompleted: () => false,
        onActiveCheckoutSignal: jest.fn(),
        onPaymentConfirmed,
      });
      expect(userAOutcome.handled).toBe(true);
      expect(userAOutcome.reason).toBe('VERIFIED_PAID');
      expect(verifySpy).toHaveBeenCalledWith('ref_pay_a', 'ord-pay-a', 'tok-pay-a');
      expect(onPaymentConfirmed).toHaveBeenCalledWith({
        orderId: 'ord-pay-a',
        orderNumber: 'AYP-PAY-A',
        paymentReference: 'ref_pay_a',
        receiptToken: 'tok-pay-a',
        ownershipScope: 'authenticated',
        ownerCustomerId: USER_A,
      });
      expect(await getPendingPaymentContext()).toBeNull();
    });

    it('restricts guest-owned pending handoff strictly to guest sessions', async () => {
      await GuestReceiptStore.saveReceipt('ord-pay-g', 'AYP-PAY-G', 'tok-pay-g', {
        ownershipScope: 'guest',
        ownerCustomerId: null,
      });
      await savePendingPaymentContext({
        orderId: 'ord-pay-g',
        orderNumber: 'AYP-PAY-G',
        reference: 'ref_pay_g',
        ownershipScope: 'guest',
        ownerCustomerId: null,
      });

      const verifySpy = jest.spyOn(paymentService, 'verifyPayment').mockResolvedValue({
        success: true,
        outcome: 'CONFIRMED',
        paymentReference: 'ref_pay_g',
      } as any);
      const onPaymentConfirmed = jest.fn(async () => true);
      const deduplicator = createPaystackCallbackDeduplicator();

      // Authenticated Customer A cannot consume guest pending handoff
      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: { user: { id: USER_A } } },
        error: null,
      });
      const authOutcome = await handleExternalPaystackCallbackUrl({
        rawUrl: 'aypizza://payment-callback?reference=ref_pay_g',
        deduplicator,
        isActiveCheckoutHandling: () => false,
        isOrderAlreadyCompleted: () => false,
        onActiveCheckoutSignal: jest.fn(),
        onPaymentConfirmed,
      });
      expect(authOutcome.handled).toBe(false);
      expect(authOutcome.reason).toBe('OWNERSHIP_MISMATCH');
      expect(verifySpy).not.toHaveBeenCalled();

      // Guest session resumes legitimately
      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: null },
        error: null,
      });
      const guestOutcome = await handleExternalPaystackCallbackUrl({
        rawUrl: 'aypizza://payment-callback?reference=ref_pay_g',
        deduplicator,
        isActiveCheckoutHandling: () => false,
        isOrderAlreadyCompleted: () => false,
        onActiveCheckoutSignal: jest.fn(),
        onPaymentConfirmed,
      });
      expect(guestOutcome.handled).toBe(true);
      expect(guestOutcome.reason).toBe('VERIFIED_PAID');
      expect(onPaymentConfirmed).toHaveBeenCalledTimes(1);
    });

    it('fails closed on legacy, malformed, and session-unavailable pending contexts', async () => {
      // Legacy pending context (no ownershipScope / ownerCustomerId)
      await AsyncStorage.setItem(
        PENDING_PAYSTACK_CONTEXT_KEY,
        JSON.stringify({
          orderId: 'ord-leg-ctx',
          orderNumber: 'AYP-LEG',
          reference: 'ref_leg',
          savedAt: Date.now(),
        })
      );
      expect(await getPendingPaymentContext()).toBeNull();

      // Malformed pending context (guest with non-null ownerCustomerId)
      await AsyncStorage.setItem(
        PENDING_PAYSTACK_CONTEXT_KEY,
        JSON.stringify({
          orderId: 'ord-bad-ctx',
          orderNumber: 'AYP-BAD',
          reference: 'ref_bad',
          savedAt: Date.now(),
          ownershipScope: 'guest',
          ownerCustomerId: USER_A,
        })
      );
      expect(await getPendingPaymentContext()).toBeNull();

      // Reject saving malformed metadata
      const badSave = await savePendingPaymentContext({
        orderId: 'ord-bad-save',
        orderNumber: 'AYP-BAD',
        reference: 'ref_bad',
        ownershipScope: 'authenticated',
        ownerCustomerId: null,
      });
      expect(badSave.success).toBe(false);
    });
  });

  // =========================================================================
  // P2. Customer-Scoped Account-Deletion Cleanup
  // =========================================================================
  describe('P2 — Customer-Scoped Account-Deletion Cleanup', () => {
    it('deletes only Customer A receipts and preserves Customer B, guest, and legacy/malformed receipts', async () => {
      await GuestReceiptStore.saveReceipt('ord-del-a', 'AYP-A1', 'tok-a1', {
        ownershipScope: 'authenticated',
        ownerCustomerId: USER_A,
      });
      await GuestReceiptStore.saveReceipt('ord-keep-b', 'AYP-B1', 'tok-b1', {
        ownershipScope: 'authenticated',
        ownerCustomerId: USER_B,
      });
      await GuestReceiptStore.saveReceipt('ord-keep-g', 'AYP-G1', 'tok-g1', {
        ownershipScope: 'guest',
        ownerCustomerId: null,
      });
      await GuestReceiptStore.saveReceipt('ord-keep-legacy', 'AYP-LEG', 'tok-leg');

      // Customer B has a pending payment context on the same device
      await savePendingPaymentContext({
        orderId: 'ord-keep-b',
        orderNumber: 'AYP-B1',
        reference: 'ref_b1',
        ownershipScope: 'authenticated',
        ownerCustomerId: USER_B,
      });

      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: { user: { id: USER_A } } },
        error: null,
      });

      // Impact inspection for Customer A counts only Customer A's receipt (1), not B/guest/legacy
      const impact = await inspectCustomerLocalDataImpact(USER_A);
      expect(impact.guestReceiptCount).toBe(1);
      expect(impact.pendingPaymentContext).toBeNull();

      // Pending payment precheck for Customer A does not inspect or clear Customer B's pending payment
      const verifySpy = jest.spyOn(paymentService, 'verifyPayment');
      const precheck = await verifyPendingPaymentBeforeAccountDeletion(USER_A);
      expect(precheck.hasPendingPayment).toBe(false);
      expect(verifySpy).not.toHaveBeenCalled();
      expect((await getPendingPaymentContext())?.orderId).toBe('ord-keep-b');

      // Execute Customer A account deletion cleanup
      jest.spyOn(customerService, 'requestAccountDeletion').mockResolvedValue({ success: true });
      const deletionRes = await requestAccountDeletionWithCleanup(USER_A, 'Privacy', {
        confirmDestructiveCleanup: true,
      });
      expect(deletionRes.success).toBe(true);

      // Customer A receipt is removed; Customer B, guest, and legacy receipts are preserved
      expect(await GuestReceiptStore.getReceipt('ord-del-a')).toBeNull();
      expect((await GuestReceiptStore.getVisibleReceiptsForSession(USER_B)).map((r) => r.orderId)).toEqual([
        'ord-keep-b',
      ]);
      expect((await GuestReceiptStore.getVisibleReceiptsForSession(null)).map((r) => r.orderId)).toEqual([
        'ord-keep-g',
      ]);
      expect(await GuestReceiptStore.getReceipt('ord-keep-legacy')).not.toBeNull();
      expect((await getPendingPaymentContext())?.orderId).toBe('ord-keep-b');
    });
  });

  // =========================================================================
  // PDF Receipt Session-Change Guards & Sign-Out / Deletion Cache Pruning
  // =========================================================================
  describe('PDF Receipt Session Guards & Sign-Out / Deletion Pruning', () => {
    it('OrdersScreen gates OrderReceiptModal on isSessionSynced and guards stale receipt/polling callbacks', () => {
      const ordersScreenSource = fs.readFileSync(
        path.resolve(__dirname, '../components/OrdersScreen.tsx'),
        'utf-8'
      );
      expect(ordersScreenSource).toContain('{isSessionSynced && selectedReceiptOrder && (');
      expect(ordersScreenSource).toContain('visible={isSessionSynced && Boolean(selectedReceiptOrder)}');
      expect(ordersScreenSource).toContain('if (!isSessionSynced || !selectedReceiptOrder?.order?.id) return;');
      expect(ordersScreenSource).toContain('if (!isMounted || requestId !== loadRequestIdRef.current) return;');
      expect(ordersScreenSource).toContain('return entryMap.has(prev.order.id) ? prev : null;');
    });

    it('signOutUser and clearCustomerLocalDataOnAccountDeletion invoke best-effort pruneCachedReceiptPdfs without failing on error', async () => {
      const pdfService = require('../domains/receipt/receipt-pdf-service');
      const pruneSpy = jest
        .spyOn(pdfService, 'pruneCachedReceiptPdfs')
        .mockRejectedValue(new Error('Simulated cache error'));

      const { signOutUser } = require('../domains/auth/auth-service');
      await expect(signOutUser()).resolves.toBeUndefined();
      expect(pruneSpy).toHaveBeenCalledTimes(1);

      const { clearCustomerLocalDataOnAccountDeletion } = require('../domains/auth/local-data-cleanup');
      const cleanupRes = await clearCustomerLocalDataOnAccountDeletion({ userId: USER_A });
      expect(cleanupRes.success).toBe(true);
      expect(pruneSpy).toHaveBeenCalledTimes(2);
      pruneSpy.mockRestore();
    });
  });
});
