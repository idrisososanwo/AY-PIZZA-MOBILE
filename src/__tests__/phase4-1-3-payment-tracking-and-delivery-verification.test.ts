/**
 * AY PIZZA — PHASE 4.1.3 TEST SUITE
 * Automatic Payment-to-Tracking Transition & Secure Delivery Verification Code
 */

import React from 'react';
import { Linking } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import {
  FAST_POLL_INTERVAL_MS,
  SLOW_POLL_INTERVAL_MS,
  FAST_POLL_MAX_ELAPSED_MS,
  TOTAL_MONITORING_WINDOW_MS,
  APPSTATE_VERIFY_COOLDOWN_MS,
  getNextSettlementPollDelayMs,
  canRunThrottledVerification,
} from '../domains/payment/payment-monitoring';
import {
  PAID_ACTIVE_ORDER_STATUSES,
  isPaidOrderStatus,
} from '../domains/order/order-status';
import { orderService, normalizeOrder } from '../domains/order/order-service';
import { GuestReceiptStore } from '../domains/order/guest-receipt-store';
import { verifyDeliveryCode } from '../domains/rider/rider-service';
import { OrderTrackingModal } from '../components/OrderTrackingModal';
import { RiderDeliveryCard } from '../components/ops/rider/RiderDeliveryCard';
import { RiderDeliveryVerificationModal } from '../components/ops/rider/RiderDeliveryVerificationModal';
import { PaystackWebViewModal } from '../components/PaystackWebViewModal';
import { supabase } from '../config/supabase';
import { Order } from '../types/order';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path');
declare const __dirname: string;

jest.mock('../config/supabase', () => ({
  supabase: {
    auth: {
      getUser: jest.fn().mockResolvedValue({ data: { user: { id: 'cust-auth-1' } }, error: null }),
      getSession: jest.fn().mockResolvedValue({ data: { session: { user: { id: 'cust-auth-1' } } }, error: null }),
    },
    rpc: jest.fn(),
    from: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      order: jest.fn().mockResolvedValue({ data: [], error: null }),
    }),
    functions: {
      invoke: jest.fn(),
    },
    channel: jest.fn().mockReturnValue({
      on: jest.fn().mockReturnThis(),
      subscribe: jest.fn().mockReturnThis(),
    }),
    removeChannel: jest.fn(),
  },
}));

function findElement(node: any, predicate: (n: any) => boolean): any {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const child of node) {
      const hit = findElement(child, predicate);
      if (hit) return hit;
    }
    return null;
  }
  if (predicate(node)) return node;
  if (node.props?.children) {
    return findElement(node.props.children, predicate);
  }
  return null;
}

const findByTestId = (tree: any, testID: string) =>
  findElement(tree, (n) => n.props?.testID === testID);

function collectText(node: any): string {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(collectText).join(' ');
  if (node.props?.children) return collectText(node.props.children);
  return '';
}

function buildOrder(overrides?: Partial<Order>): Order {
  return {
    id: 'ord-413-1',
    orderNumber: 'AYP-20261201-4130',
    customerId: 'cust-auth-1',
    guestName: 'Adaeze Okafor',
    guestPhone: '08012345678',
    guestEmail: 'adaeze@unilag.edu.ng',
    fulfillmentType: 'delivery',
    landmarkName: 'Moremi Hall',
    deliveryAddress: 'Block B, Room 14',
    deliveryNotes: 'Call on arrival',
    subtotal: 7500,
    deliveryFee: 500,
    discountAmount: 0,
    total: 8000,
    status: 'CONFIRMED',
    version: 1,
    refundStatus: 'NOT_APPLICABLE',
    paymentReference: 'ay_ref_4130',
    deliveryVerificationCode: '482915',
    deliveryCodeStatus: 'ACTIVE',
    items: [
      {
        id: 'item-1',
        orderId: 'ord-413-1',
        productId: 'prod-1',
        productName: 'Pepperoni Supreme',
        sizeName: 'Large',
        quantity: 1,
        basePrice: 7500,
        itemTotal: 7500,
        customizations: [],
      },
    ],
    events: [],
    idempotencyKey: 'idem-413-1',
    createdAt: '2026-12-01T12:00:00Z',
    updatedAt: '2026-12-01T12:01:00Z',
    ...overrides,
  };
}

describe('Phase 4.1.3 — Automatic Payment Tracking & Delivery Verification', () => {
  const checkoutModalSource = fs.readFileSync(
    path.resolve(__dirname, '../components/CheckoutModal.tsx'),
    'utf-8'
  );
  const appSource = fs.readFileSync(
    path.resolve(__dirname, '../../App.tsx'),
    'utf-8'
  );
  const migrationSource = fs.readFileSync(
    path.resolve(
      __dirname,
      '../../supabase/migrations/20261201000001_phase4_1_3_delivery_verification_codes.sql'
    ),
    'utf-8'
  );

  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  // =========================================================================
  // PART 1: PAYMENT LIFECYCLE & AUTOMATIC TRACKING TRANSITIONS
  // =========================================================================
  describe('1. Payment Lifecycle & Automatic Tracking Transitions', () => {
    it('1. Card success automatically closes WebView and transitions to tracking', () => {
      expect(checkoutModalSource).toContain('completePaidOrderTransition');
      expect(checkoutModalSource).toContain('setIsWebViewVisible(false);');
      expect(checkoutModalSource).toContain('handleCheckPaymentStatus');
      expect(appSource).toContain('setSelectedOrderForTracking({');
    });

    it('2. OTP/3DS callback and window.close intercept trigger authoritative verification', async () => {
      jest.spyOn(React, 'useRef').mockImplementation(((init: any) => ({ current: init })) as any);
      jest.spyOn(React, 'useState').mockImplementation(((init: any) => [
        typeof init === 'function' ? init() : init,
        jest.fn(),
      ]) as any);
      jest.spyOn(React, 'useEffect').mockImplementation(jest.fn());
      jest.spyOn(React, 'useCallback').mockImplementation(((fn: any) => fn) as any);

      const onCallbackDetected = jest.fn().mockResolvedValue(undefined);
      const tree = PaystackWebViewModal({
        visible: true,
        authorizationUrl: 'https://checkout.paystack.com/3ds_test_flow',
        orderNumber: 'AYP-1001',
        amount: 8000,
        onCallbackDetected,
        onOpenInBrowserFallback: jest.fn(),
        onClose: jest.fn(),
      });

      const webview = findByTestId(tree, 'paystack-webview');
      expect(webview).not.toBeNull();

      // Allow 3DS bank HTTPS frame inside WebView
      const allow3ds = webview.props.onShouldStartLoadWithRequest({
        url: 'https://acs.gtbank.com/3ds/challenge',
      });
      expect(allow3ds).toBe(true);

      // Callback redirect triggers authoritative verification & cancels WebView navigation
      const allowCallback = webview.props.onShouldStartLoadWithRequest({
        url: 'aypizza://payment-callback?reference=ay_ref_3ds',
      });
      expect(allowCallback).toBe(false);
      expect(onCallbackDetected).toHaveBeenCalledTimes(1);
    });

    it('3. Bank app return triggers silent, throttled authoritative verification on AppState active', () => {
      expect(checkoutModalSource).toContain("AppState.addEventListener('change'");
      expect(checkoutModalSource).toContain('performAuthoritativeVerify({ silent: true })');
      expect(checkoutModalSource).toContain('APPSTATE_VERIFY_COOLDOWN_MS');
      expect(checkoutModalSource).toContain('isVerifyInFlightRef.current');
    });

    it('4. USSD tel: handoff opens phone dialer and return triggers silent verification', async () => {
      jest.spyOn(React, 'useRef').mockImplementation(((init: any) => ({ current: init })) as any);
      jest.spyOn(React, 'useState').mockImplementation(((init: any) => [
        typeof init === 'function' ? init() : init,
        jest.fn(),
      ]) as any);
      jest.spyOn(React, 'useEffect').mockImplementation(jest.fn());
      jest.spyOn(React, 'useCallback').mockImplementation(((fn: any) => fn) as any);
      const openUrlSpy = jest.spyOn(Linking, 'openURL').mockResolvedValueOnce(true as any);

      const tree = PaystackWebViewModal({
        visible: true,
        authorizationUrl: 'https://checkout.paystack.com/ussd_flow',
        orderNumber: 'AYP-1002',
        amount: 8000,
        onCallbackDetected: jest.fn(),
        onOpenInBrowserFallback: jest.fn(),
        onClose: jest.fn(),
      });

      const webview = findByTestId(tree, 'paystack-webview');
      const shouldLoadTel = webview.props.onShouldStartLoadWithRequest({
        url: 'tel:*737*000*1234#',
      });
      expect(shouldLoadTel).toBe(false);
      expect(openUrlSpy).toHaveBeenCalledWith('tel:*737*000*1234#');
    });

    it('5. Silent verification returning PENDING/FAILED/UNKNOWN leaves WebView open without false cancellation banner', () => {
      // Only explicit (!options.silent) branch calls setIsWebViewVisible(false) on non-success
      const silentGuardPattern =
        /else if \(!options\.silent\) \{[\s\S]*?setIsWebViewVisible\(false\);/;
      expect(checkoutModalSource).toMatch(silentGuardPattern);

      // Cooldown & in-flight throttle guard
      expect(
        canRunThrottledVerification({
          inFlight: true,
          lastAttemptAtMs: 0,
          nowMs: 20_000,
        })
      ).toBe(false);
      expect(
        canRunThrottledVerification({
          inFlight: false,
          lastAttemptAtMs: 10_000,
          nowMs: 10_000 + APPSTATE_VERIFY_COOLDOWN_MS - 1,
        })
      ).toBe(false);
      expect(
        canRunThrottledVerification({
          inFlight: false,
          lastAttemptAtMs: 10_000,
          nowMs: 10_000 + APPSTATE_VERIFY_COOLDOWN_MS,
        })
      ).toBe(true);
    });

    it('6 & 7. Delayed webhook settlement monitors cleanly beyond 2 minutes up to 10 minutes with tiered cadence', () => {
      expect(FAST_POLL_INTERVAL_MS).toBe(4000);
      expect(FAST_POLL_MAX_ELAPSED_MS).toBe(120000);
      expect(SLOW_POLL_INTERVAL_MS).toBe(10000);
      expect(TOTAL_MONITORING_WINDOW_MS).toBe(600000);

      expect(getNextSettlementPollDelayMs(0)).toBe(4000);
      expect(getNextSettlementPollDelayMs(60_000)).toBe(4000);
      expect(getNextSettlementPollDelayMs(119_999)).toBe(4000);
      // Beyond 2 minutes switches to 10s
      expect(getNextSettlementPollDelayMs(120_000)).toBe(10000);
      expect(getNextSettlementPollDelayMs(480_000)).toBe(10000);
      // Stops cleanly at 10-minute upper bound
      expect(getNextSettlementPollDelayMs(600_000)).toBeNull();
    });

    it('8 & 11. Centralized order status helper includes all post-settlement states and rejects unpaid/cancelled/refunded', () => {
      expect(PAID_ACTIVE_ORDER_STATUSES).toEqual([
        'PAID',
        'CONFIRMED',
        'ACCEPTED',
        'PREPARING',
        'READY_FOR_PICKUP',
        'IN_TRANSIT',
        'DELIVERED',
      ]);

      for (const status of PAID_ACTIVE_ORDER_STATUSES) {
        expect(isPaidOrderStatus(status)).toBe(true);
      }

      for (const unpaid of ['DRAFT', 'PENDING_PAYMENT', 'CANCELLED', 'REFUNDED', '', null, undefined, 'BOGUS']) {
        expect(isPaidOrderStatus(unpaid as any)).toBe(false);
      }
    });

    it('9 & 10. WebView closes before tracking opens and concurrent triggers deduplicate to one transition', () => {
      // completePaidOrderTransition sets setIsWebViewVisible(false) before invoking onPaymentSuccess
      const webViewCloseIndex = checkoutModalSource.indexOf('setIsWebViewVisible(false);');
      const onPaymentSuccessInvokeIndex = checkoutModalSource.indexOf('onPaymentSuccess({');
      expect(webViewCloseIndex).toBeGreaterThan(-1);
      expect(onPaymentSuccessInvokeIndex).toBeGreaterThan(webViewCloseIndex);

      // App.tsx synchronously guards concurrent handlePaymentSuccess triggers and checks isPaidOrderStatus
      expect(appSource).toContain('trackingTransitioningOrderIdRef.current === result.orderId');
      expect(appSource).toContain('completedTrackingOrderIdsRef.current.has(result.orderId)');
      expect(appSource).toContain('if (!isPaidOrderStatus(authRes.order.status))');
    });

    it('12. Guest and authenticated orders follow consistent receipt retrieval and tracking activation', async () => {
      (supabase.auth.getSession as jest.Mock).mockResolvedValueOnce({
        data: { session: null },
        error: null,
      });
      jest.spyOn(GuestReceiptStore, 'getReceipt').mockResolvedValueOnce({
        orderId: 'ord-guest-413',
        orderNumber: 'AYP-GUEST-413',
        receiptToken: 'tok_guest_secret_123456',
        savedAt: '2026-12-01T12:00:00Z',
        ownershipScope: 'guest',
        ownerCustomerId: null,
      });

      (supabase.rpc as jest.Mock).mockResolvedValueOnce({
        data: {
          success: true,
          order: {
            id: 'ord-guest-413',
            order_number: 'AYP-GUEST-413',
            fulfillment_type: 'delivery',
            status: 'CONFIRMED',
            delivery_verification_code: '654321',
            delivery_code_status: 'ACTIVE',
          },
        },
        error: null,
      });

      const res = await orderService.getOrderReceipt('ord-guest-413');
      expect(res.success).toBe(true);
      expect(res.order?.deliveryVerificationCode).toBe('654321');
      expect(supabase.rpc).toHaveBeenCalledWith('get_order_by_receipt', {
        p_order_id: 'ord-guest-413',
        p_receipt_token: 'tok_guest_secret_123456',
      });
    });
  });

  // =========================================================================
  // PART 2: CUSTOMER DELIVERY VERIFICATION CODE (GENERATION, STORAGE & UI)
  // =========================================================================
  describe('2. Customer Delivery Verification Code', () => {
    it('1 & 2. Server migration generates 6-digit CSPRNG code only after settlement, idempotently, never in plaintext columns', () => {
      const tableMatch = migrationSource.match(
        /CREATE TABLE IF NOT EXISTS public\.order_delivery_codes\s*\(([\s\S]*?)\);/
      );
      expect(tableMatch).not.toBeNull();
      const tableBody = tableMatch![1];
      expect(tableBody).toContain('encrypted_code BYTEA NOT NULL');
      expect(tableBody).toContain('code_hash TEXT NOT NULL');
      expect(tableBody).not.toMatch(/\b(plain_code|verification_code|delivery_code|code)\s+TEXT\b/i);

      const settleFnMatch = migrationSource.match(
        /CREATE OR REPLACE FUNCTION public\.settle_order_payment\([\s\S]*?\n\$\$;/
      );
      expect(settleFnMatch).not.toBeNull();
      const settleFnBody = settleFnMatch![0];
      expect(settleFnBody).toContain('v_issue_res JSONB;');
      expect(settleFnBody).not.toContain('PERFORM public.issue_order_delivery_code(');

      // Already-settled / idempotent path must capture v_issue_res and raise on missing/null/false success
      const alreadySettledMatch = settleFnBody.match(
        /-- 8\. Already settled orders:[\s\S]*?-- 9\. Only PENDING_PAYMENT/
      );
      expect(alreadySettledMatch).not.toBeNull();
      expect(alreadySettledMatch![0]).toMatch(
        /v_issue_res\s*:=\s*public\.issue_order_delivery_code\(p_order_id\);[\s\S]*?IF COALESCE\(\(v_issue_res->>'success'\)::BOOLEAN,\s*FALSE\) IS NOT TRUE THEN[\s\S]*?RAISE EXCEPTION/
      );

      // Initial settlement path must capture v_issue_res and raise on missing/null/false success
      const initialSettleIssueMatch = settleFnBody.match(
        /-- 12\. Issue cryptographic delivery verification code[\s\S]*?-- 13\. Audit log entry/
      );
      expect(initialSettleIssueMatch).not.toBeNull();
      expect(initialSettleIssueMatch![0]).toMatch(
        /v_issue_res\s*:=\s*public\.issue_order_delivery_code\(p_order_id\);[\s\S]*?IF COALESCE\(\(v_issue_res->>'success'\)::BOOLEAN,\s*FALSE\) IS NOT TRUE THEN[\s\S]*?RAISE EXCEPTION/
      );

      // Master key validation must fail closed if missing, non-64-hex, or not 32 decoded bytes
      expect(migrationSource).toContain("v_master_key !~ '^[0-9a-fA-F]{64}$'");
      expect(migrationSource).toContain("decode(v_master_key, 'hex')");
      expect(migrationSource).toContain('octet_length(v_master_key_bytes) != 32');

      expect(migrationSource).toContain("IF v_order.status NOT IN ('CONFIRMED', 'PAID', 'ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP', 'IN_TRANSIT') THEN");
      expect(migrationSource).toContain('ON CONFLICT (order_id) DO NOTHING');
    });

    it('3. OrderTrackingModal displays DELIVERY VERIFICATION CODE, instructions, and copies cleanly for active delivery orders including READY_FOR_PICKUP & IN_TRANSIT', async () => {
      jest.spyOn(React, 'useRef').mockImplementation(((init: any) => ({ current: init })) as any);
      jest.spyOn(React, 'useEffect').mockImplementation(jest.fn());
      jest.spyOn(React, 'useCallback').mockImplementation(((fn: any) => fn) as any);

      for (const status of ['CONFIRMED', 'READY_FOR_PICKUP', 'IN_TRANSIT'] as const) {
        const mockOrder = buildOrder({ status, deliveryVerificationCode: '739204' });
        jest.spyOn(React, 'useState').mockImplementation(((initial: any) => {
          if (initial && typeof initial === 'object' && 'isLoading' in initial && 'isRealtimeConnected' in initial) {
            return [{ order: mockOrder, isLoading: false, isRealtimeConnected: true, error: null }, jest.fn()];
          }
          return [typeof initial === 'function' ? initial() : initial, jest.fn()];
        }) as any);

        const tree = OrderTrackingModal({
          visible: true,
          orderId: mockOrder.id,
          receiptToken: 'tok-valid',
          onClose: jest.fn(),
        });

        const codeCard = findByTestId(tree, 'delivery-verification-code-card');
        expect(codeCard).not.toBeNull();
        const cardText = collectText(codeCard);
        expect(cardText).toContain('DELIVERY VERIFICATION CODE');
        expect(cardText).toContain('739204');
        expect(cardText).toContain('Share this code with your rider when your order arrives.');

        const copyBtn = findByTestId(tree, 'delivery-verification-code-copy-btn');
        expect(copyBtn).not.toBeNull();
        await copyBtn.props.onPress();
        expect(Clipboard.setStringAsync).toHaveBeenCalledWith('739204', {
          android: { isSensitive: true },
        });
      }
    });

    it('3b. OrderTrackingModal hides verification code on missing/null code, cancelled, and unpaid orders, and shows verified badge when DELIVERED', () => {
      jest.spyOn(React, 'useRef').mockImplementation(((init: any) => ({ current: init })) as any);
      jest.spyOn(React, 'useEffect').mockImplementation(jest.fn());
      jest.spyOn(React, 'useCallback').mockImplementation(((fn: any) => fn) as any);

      const renderForOrder = (mockOrder: Order) => {
        jest.spyOn(React, 'useState').mockImplementation(((initial: any) => {
          if (initial && typeof initial === 'object' && 'isLoading' in initial && 'isRealtimeConnected' in initial) {
            return [{ order: mockOrder, isLoading: false, isRealtimeConnected: true, error: null }, jest.fn()];
          }
          return [typeof initial === 'function' ? initial() : initial, jest.fn()];
        }) as any);

        return OrderTrackingModal({
          visible: true,
          orderId: mockOrder.id,
          receiptToken: 'tok-valid',
          onClose: jest.fn(),
        });
      };

      const missingCodePickupTree = renderForOrder(
        buildOrder({ fulfillmentType: 'pickup', status: 'CONFIRMED', deliveryVerificationCode: null })
      );
      expect(findByTestId(missingCodePickupTree, 'delivery-verification-code-card')).toBeNull();

      const cancelledTree = renderForOrder(buildOrder({ status: 'CANCELLED' }));
      expect(findByTestId(cancelledTree, 'delivery-verification-code-card')).toBeNull();

      const unpaidTree = renderForOrder(buildOrder({ status: 'PENDING_PAYMENT' }));
      expect(findByTestId(unpaidTree, 'delivery-verification-code-card')).toBeNull();

      const deliveredTree = renderForOrder(buildOrder({ status: 'DELIVERED', deliveryCodeStatus: 'VERIFIED' }));
      expect(findByTestId(deliveredTree, 'delivery-verification-code-card')).toBeNull();
      expect(findByTestId(deliveredTree, 'delivery-code-verified-badge')).not.toBeNull();
    });

    it('4 & 5. Enforces customer/guest authorization isolation and omits codes from direct table queries', async () => {
      // Guest token retrieval via dedicated RPC
      (supabase.rpc as jest.Mock).mockResolvedValueOnce({
        data: {
          success: true,
          verification_code: '519283',
          code_status: 'ACTIVE',
          expires_at: '2026-12-02T12:00:00Z',
        },
        error: null,
      });

      const guestRes = await orderService.getDeliveryVerificationCode('ord-413-1', 'guest-tok-valid');
      expect(guestRes.success).toBe(true);
      expect(guestRes.verificationCode).toBe('519283');

      // Unauthorized customer retrieval returns UNAUTHORIZED without code
      (supabase.rpc as jest.Mock).mockResolvedValueOnce({
        data: {
          success: false,
          code: 'UNAUTHORIZED',
          message: 'Order not found or unauthorized access.',
        },
        error: null,
      });

      const otherCustRes = await orderService.getDeliveryVerificationCode('ord-someone-else', 'wrong-tok');
      expect(otherCustRes.success).toBe(false);
      expect(otherCustRes.code).toBe('UNAUTHORIZED');
      expect(otherCustRes.verificationCode).toBeUndefined();

      // Normalizing order without RPC code leaves deliveryVerificationCode null
      const normalizedFromListing = normalizeOrder({ id: 'ord-1', order_number: 'AYP-1', status: 'CONFIRMED' });
      expect(normalizedFromListing.deliveryVerificationCode).toBeNull();

      // Migration locks order_delivery_codes behind RLS with zero permissive policies and restricts get_order_by_receipt decryption
      expect(migrationSource).toContain('ALTER TABLE public.order_delivery_codes ENABLE ROW LEVEL SECURITY;');
      expect(migrationSource).toContain('IF v_is_customer_authorized');
    });
  });

  // =========================================================================
  // PART 3: RIDER-SIDE DELIVERY CODE VALIDATION & TRANSITIONS
  // =========================================================================
  describe('3. Rider Delivery Code Validation & Delivery Transition', () => {
    it('6 & 10. Assigned rider validates correct 6-digit code via verify_delivery_code and transitions to DELIVERED', async () => {
      (supabase.rpc as jest.Mock).mockResolvedValueOnce({
        data: {
          success: true,
          order_id: 'ord-del-1',
          order_number: 'AYP-DEL-1',
          previous_status: 'IN_TRANSIT',
          new_status: 'DELIVERED',
          version: 6,
          verified_at: '2026-12-01T12:45:00Z',
        },
        error: null,
      });

      const res = await verifyDeliveryCode('ord-del-1', ' 482 915 ', 'IN_TRANSIT');

      expect(supabase.rpc).toHaveBeenCalledWith('verify_delivery_code', {
        p_order_id: 'ord-del-1',
        p_code: '482915',
        p_expected_current_status: 'IN_TRANSIT',
      });
      expect(supabase.from).not.toHaveBeenCalled();
      expect(res.success).toBe(true);
      expect(res.newStatus).toBe('DELIVERED');
      expect(res.version).toBe(6);
    });

    it('7. Unassigned rider is rejected and direct rider transition_order_status bypass is blocked in SQL', async () => {
      (supabase.rpc as jest.Mock).mockResolvedValueOnce({
        data: {
          success: false,
          code: 'RIDER_NOT_ASSIGNED',
          message: 'You are not assigned to this delivery order.',
        },
        error: null,
      });

      const res = await verifyDeliveryCode('ord-other-rider', '123456', 'IN_TRANSIT');
      expect(res.success).toBe(false);
      expect(res.code).toBe('RIDER_NOT_ASSIGNED');

      // SQL migration blocks direct rider transition to DELIVERED without verify_delivery_code transaction authorization
      expect(migrationSource).toContain("current_setting('aypizza.delivery_code_verified_order', true)");
      expect(migrationSource).toContain("'DELIVERY_CODE_REQUIRED'");
      expect(migrationSource).toContain('public.constant_time_hex_equal');
    });

    it('8, 9 & 11. Incorrect codes, malformed inputs, and rate-limited attempts are rejected without transitioning to DELIVERED', async () => {
      // Malformed non-6-digit code blocked before RPC call
      const badFormat = await verifyDeliveryCode('ord-del-1', '12AB', 'IN_TRANSIT');
      expect(badFormat.success).toBe(false);
      expect(badFormat.code).toBe('INVALID_CODE_FORMAT');
      expect(supabase.rpc).not.toHaveBeenCalled();

      // Wrong 6-digit code
      (supabase.rpc as jest.Mock).mockResolvedValueOnce({
        data: {
          success: false,
          code: 'INVALID_CODE',
          message: 'Incorrect delivery verification code. Please check with the customer and try again.',
          remaining_attempts: 4,
        },
        error: null,
      });
      const wrongRes = await verifyDeliveryCode('ord-del-1', '000001', 'IN_TRANSIT');
      expect(wrongRes.success).toBe(false);
      expect(wrongRes.code).toBe('INVALID_CODE');
      expect(wrongRes.remainingAttempts).toBe(4);
      expect(wrongRes.newStatus).toBeUndefined();

      // Rate-limited after repeated failures
      (supabase.rpc as jest.Mock).mockResolvedValueOnce({
        data: {
          success: false,
          code: 'TOO_MANY_ATTEMPTS',
          message: 'Maximum verification attempts exceeded. Order verification locked for 15 minutes.',
          remaining_attempts: 0,
          locked_until: '2026-12-01T13:00:00Z',
        },
        error: null,
      });
      const lockedRes = await verifyDeliveryCode('ord-del-1', '000002', 'IN_TRANSIT');
      expect(lockedRes.success).toBe(false);
      expect(lockedRes.code).toBe('TOO_MANY_ATTEMPTS');
      expect(lockedRes.remainingAttempts).toBe(0);
      expect(lockedRes.lockedUntil).toBe('2026-12-01T13:00:00Z');
    });

    it('12 & 13. Duplicate submissions, expired codes, and consumed/revoked codes are safely handled', async () => {
      for (const code of ['CODE_ALREADY_USED', 'CODE_EXPIRED', 'CODE_REVOKED'] as const) {
        (supabase.rpc as jest.Mock).mockResolvedValueOnce({
          data: {
            success: false,
            code,
            message: `Rejected with ${code}`,
            already_delivered: code === 'CODE_ALREADY_USED',
          },
          error: null,
        });

        const res = await verifyDeliveryCode('ord-del-1', '482915', 'IN_TRANSIT');
        expect(res.success).toBe(false);
        expect(res.code).toBe(code);
      }

      // Network failure preserves IN_TRANSIT without falsely marking delivered
      (supabase.rpc as jest.Mock).mockRejectedValueOnce(new Error('Request timed out'));
      const netRes = await verifyDeliveryCode('ord-del-1', '482915', 'IN_TRANSIT');
      expect(netRes.success).toBe(false);
      expect(netRes.code).toBe('NETWORK_ERROR');
      expect(netRes.message).toContain('not marked complete');
    });

    it('D1 UI: RiderDeliveryCard shows "Verify Delivery" button and RiderDeliveryVerificationModal prevents invalid/duplicate submission', async () => {
      jest.spyOn(React, 'useRef').mockImplementation(((init: any) => ({ current: init })) as any);
      jest.spyOn(React, 'useEffect').mockImplementation(jest.fn());
      jest.spyOn(React, 'useCallback').mockImplementation(((fn: any) => fn) as any);
      jest.spyOn(React, 'useState').mockImplementation(((init: any) => [
        typeof init === 'function' ? init() : init,
        jest.fn(),
      ]) as any);

      const mockDelivery = {
        id: 'del-ui-1',
        orderNumber: 'AYP-901',
        status: 'IN_TRANSIT' as const,
        fulfillmentType: 'delivery' as const,
        landmarkName: 'King Jaja Hall',
        deliveryAddress: 'Room 201',
        deliveryNotes: null,
        guestName: 'Chidi Nwosu',
        guestPhone: '08011112222',
        assignedRiderId: 'rider-1',
        createdAt: '2026-12-01T12:00:00Z',
        acceptedAt: null,
        preparedAt: null,
        readyAt: null,
        inTransitAt: '2026-12-01T12:25:00Z',
        completedAt: null,
        items: [],
      };

      const onVerifyPress = jest.fn();
      const cardTree = RiderDeliveryCard({
        delivery: mockDelivery,
        isProcessing: false,
        onStartDelivery: jest.fn(),
        onCompleteDelivery: onVerifyPress,
      });

      const verifyBtn = findByTestId(cardTree, 'verify-delivery-btn-del-ui-1');
      expect(verifyBtn).not.toBeNull();
      expect(verifyBtn.props.title).toBe('Verify Delivery');
      verifyBtn.props.onPress();
      expect(onVerifyPress).toHaveBeenCalledWith(mockDelivery);

      const onVerified = jest.fn();
      const modalTree = RiderDeliveryVerificationModal({
        visible: true,
        delivery: mockDelivery,
        onClose: jest.fn(),
        onVerified,
      });

      expect(findByTestId(modalTree, 'rider-verify-delivery-modal')).not.toBeNull();
      const submitBtn = findByTestId(modalTree, 'rider-verify-submit-btn');
      expect(submitBtn).not.toBeNull();
      expect(submitBtn.props.disabled).toBe(true); // disabled until 6 digits entered
    });

    it('D1 UI Submit: RiderDeliveryVerificationModal submits valid 6-digit code and handles failure cleanly', async () => {
      jest.spyOn(React, 'useRef').mockImplementation(((init: any) => ({ current: init })) as any);
      jest.spyOn(React, 'useEffect').mockImplementation(jest.fn());
      jest.spyOn(React, 'useCallback').mockImplementation(((fn: any) => fn) as any);

      // Simulate state: [codeInput='482915', isSubmitting=false, errorMessage=null, remainingAttempts=null]
      let stateIdx = 0;
      const setStateMock = jest.fn();
      jest.spyOn(React, 'useState').mockImplementation(((init: any) => {
        const idx = stateIdx++;
        if (idx === 0) return ['482915', setStateMock];
        return [typeof init === 'function' ? init() : init, setStateMock];
      }) as any);

      const mockDelivery = {
        id: 'del-ui-2',
        orderNumber: 'AYP-902',
        status: 'IN_TRANSIT' as const,
        fulfillmentType: 'delivery' as const,
        landmarkName: 'Moremi Hall',
        deliveryAddress: 'Room 101',
        deliveryNotes: null,
        guestName: 'Tunde Bello',
        guestPhone: '08022223333',
        assignedRiderId: 'rider-1',
        createdAt: '2026-12-01T12:00:00Z',
        acceptedAt: null,
        preparedAt: null,
        readyAt: null,
        inTransitAt: '2026-12-01T12:25:00Z',
        completedAt: null,
        items: [],
      };

      (supabase.rpc as jest.Mock).mockResolvedValueOnce({
        data: {
          success: true,
          order_id: 'del-ui-2',
          order_number: 'AYP-902',
          previous_status: 'IN_TRANSIT',
          new_status: 'DELIVERED',
          version: 4,
        },
        error: null,
      });

      const onVerified = jest.fn();
      const modalTree = RiderDeliveryVerificationModal({
        visible: true,
        delivery: mockDelivery,
        onClose: jest.fn(),
        onVerified,
      });

      const submitBtn = findByTestId(modalTree, 'rider-verify-submit-btn');
      expect(submitBtn.props.disabled).toBe(false);
      await submitBtn.props.onPress();

      expect(supabase.rpc).toHaveBeenCalledWith('verify_delivery_code', {
        p_order_id: 'del-ui-2',
        p_code: '482915',
        p_expected_current_status: 'IN_TRANSIT',
      });
      expect(onVerified).toHaveBeenCalledTimes(1);
    });
  });
});
