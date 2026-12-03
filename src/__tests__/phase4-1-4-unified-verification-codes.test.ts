/**
 * AY PIZZA — PHASE 4.1.4 TEST SUITE
 * Unified 4-Digit Verification Codes (Delivery + Pickup), Legacy 6-Digit
 * Compatibility, Backfill Eligibility, Customer Tracking, Rider Verification,
 * and Direct-UPDATE RLS Hardening.
 */

import React from 'react';
import * as Clipboard from 'expo-clipboard';
import { orderService, normalizeOrder } from '../domains/order/order-service';
import { GuestReceiptStore } from '../domains/order/guest-receipt-store';
import { verifyDeliveryCode } from '../domains/rider/rider-service';
import { kdsService } from '../domains/kds/kds-service';
import { hasPermission } from '../domains/auth/auth-service';
import { OrderTrackingModal } from '../components/OrderTrackingModal';
import { RiderDeliveryVerificationModal } from '../components/ops/rider/RiderDeliveryVerificationModal';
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
      getUser: jest.fn().mockResolvedValue({ data: { user: { id: 'cust-auth-414' } }, error: null }),
      getSession: jest.fn().mockResolvedValue({ data: { session: { user: { id: 'cust-auth-414' } } }, error: null }),
    },
    rpc: jest.fn(),
    from: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      in: jest.fn().mockReturnThis(),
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
    id: 'ord-414-1',
    orderNumber: 'AYP-20261203-0414',
    customerId: 'cust-auth-414',
    guestName: 'Tolu Adeyemi',
    guestPhone: '08099990000',
    guestEmail: 'tolu@unilag.edu.ng',
    fulfillmentType: 'pickup',
    landmarkName: null,
    deliveryAddress: null,
    deliveryNotes: null,
    subtotal: 7000,
    deliveryFee: 0,
    discountAmount: 0,
    total: 7000,
    status: 'CONFIRMED',
    version: 1,
    refundStatus: 'NOT_APPLICABLE',
    paymentReference: 'ay_ref_414_pickup',
    deliveryVerificationCode: '0042',
    deliveryCodeStatus: 'ACTIVE',
    items: [
      {
        id: 'item-414-1',
        orderId: 'ord-414-1',
        productId: 'prod-1',
        productName: 'Margherita Pizza',
        sizeName: 'Large',
        quantity: 1,
        basePrice: 7000,
        itemTotal: 7000,
        customizations: [],
      },
    ],
    events: [],
    idempotencyKey: 'idem-414-1',
    createdAt: '2026-12-03T03:00:00Z',
    updatedAt: '2026-12-03T03:01:00Z',
    ...overrides,
  };
}

/**
 * Simulates the SQL `generate_numeric_delivery_code()` rejection-sampling algorithm
 * from `20261203000001_phase4_1_4_unified_verification_codes.sql` to deterministically
 * verify leading-zero preservation, modulo uniformity, and repeated-digit rejection.
 */
function simulateGenerateFourDigitCode(uintSamples: number[]): string | null {
  for (const randUint of uintSamples) {
    if (randUint < 4294960000) {
      const candidate = String(randUint % 10000).padStart(4, '0');
      if (!/^(\d)\1{3}$/.test(candidate)) {
        return candidate;
      }
    }
  }
  return null;
}

describe('Phase 4.1.4 — Unified Pickup & Delivery 4-Digit Verification Codes', () => {
  const migration414Path = path.resolve(
    __dirname,
    '../../supabase/migrations/20261203000001_phase4_1_4_unified_verification_codes.sql'
  );
  const migration414Source: string = fs.readFileSync(migration414Path, 'utf-8');

  const migration413Path = path.resolve(
    __dirname,
    '../../supabase/migrations/20261201000001_phase4_1_3_delivery_verification_codes.sql'
  );
  const migration413Source: string = fs.readFileSync(migration413Path, 'utf-8');

  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  // =========================================================================
  // 1. FOUR-DIGIT CSPRNG GENERATION, LEADING ZEROES & REPEATED-DIGIT GUARD
  // =========================================================================
  describe('1. Four-Digit Code Generation & Cryptography', () => {
    it('SQL uses CSPRNG gen_random_bytes(4), unbiased 4294960000 rejection bound, 4-digit LPAD, and excludes repeated digits', () => {
      const genFn = migration414Source.match(
        /CREATE OR REPLACE FUNCTION public\.generate_numeric_delivery_code\(\)[\s\S]*?\n\$\$;/
      );
      expect(genFn).not.toBeNull();
      const body = genFn![0];

      expect(body).toContain('gen_random_bytes(4)');
      expect(body).toContain('IF v_rand_uint < 4294960000 THEN');
      expect(body).toContain("v_candidate := LPAD((v_rand_uint % 10000)::TEXT, 4, '0');");
      expect(body).toContain("IF v_candidate !~ '^(\\d)\\1{3}$' THEN");
      expect(migration414Source).toContain(
        'REVOKE ALL ON FUNCTION public.generate_numeric_delivery_code() FROM PUBLIC, anon, authenticated;'
      );
      expect(migration414Source).toContain(
        'GRANT EXECUTE ON FUNCTION public.generate_numeric_delivery_code() TO service_role;'
      );
    });

    it('preserves leading zeroes and rejects all four-repeated-digit codes and biased high uints', () => {
      // Biased >= 4294960000 sample + all repeated digits must be skipped until '0007'
      const result = simulateGenerateFourDigitCode([
        4294960000,
        4294967295,
        0, // '0000' -> rejected
        1111, // '1111' -> rejected
        2222, // '2222' -> rejected
        9999, // '9999' -> rejected
        7, // '0007' -> accepted with leading zeroes
      ]);
      expect(result).toBe('0007');

      // Single leading zero preserved
      expect(simulateGenerateFourDigitCode([42])).toBe('0042');
      expect(simulateGenerateFourDigitCode([819])).toBe('0819');
    });
  });

  // =========================================================================
  // 2. ISSUANCE, IDEMPOTENCY, BACKFILL & LEGACY 6-DIGIT PRESERVATION
  // =========================================================================
  describe('2. Settlement Issuance, Idempotency & Pickup Backfill', () => {
    it('issues encrypted & salted codes for both paid delivery and paid pickup orders, rejecting unpaid statuses', () => {
      const issueFn = migration414Source.match(
        /CREATE OR REPLACE FUNCTION public\.issue_order_delivery_code\([\s\S]*?\n\$\$;/
      );
      expect(issueFn).not.toBeNull();
      const body = issueFn![0];

      expect(body).toContain("IF v_order.fulfillment_type NOT IN ('delivery', 'pickup') THEN");
      // Pickup eligibility excludes unpaid/cancelled/completed/in-transit states
      expect(body).toContain(
        "IF v_order.status NOT IN ('CONFIRMED', 'PAID', 'ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP') THEN"
      );
      // Delivery eligibility excludes unpaid/cancelled/completed states
      expect(body).toContain(
        "IF v_order.status NOT IN ('CONFIRMED', 'PAID', 'ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP', 'IN_TRANSIT') THEN"
      );

      // Existing code idempotency preserved + master key + SHA-256 + AES-256 preserved
      expect(body).toContain('FROM public.order_delivery_codes');
      expect(body).toContain("'already_issued', true");
      expect(body).toContain('ON CONFLICT (order_id) DO NOTHING');
      expect(body).toContain("v_master_key !~ '^[0-9a-fA-F]{64}$'");
      expect(body).toContain('octet_length(v_master_key_bytes) != 32');
      expect(body).toContain("pgp_sym_encrypt(v_plain_code, v_derived_key, 'cipher-algo=aes256')");
      // Never logs plaintext code/salt/hash/key
      expect(body).not.toContain('v_plain_code)');
      expect(body).not.toContain("'code', v_plain_code");

      // Phase 4.1.3 settle_order_payment remains wired to issue_order_delivery_code with fail-closed check
      expect(migration413Source).toContain('v_issue_res := public.issue_order_delivery_code(p_order_id);');
      expect(migration413Source).toContain(
        "IF COALESCE((v_issue_res->>'success')::BOOLEAN, FALSE) IS NOT TRUE THEN"
      );
    });

    it('backfills strictly eligible paid uncollected pickup orders and preserves existing active codes untouched', () => {
      const backfillMatch = migration414Source.match(
        /-- 8\. SAFE IDEMPOTENT BACKFILL[\s\S]*$/
      );
      expect(backfillMatch).not.toBeNull();
      const backfill = backfillMatch![0];

      expect(backfill).toContain("WHERE o.fulfillment_type = 'pickup'");
      expect(backfill).toContain(
        "AND o.status IN ('CONFIRMED', 'PAID', 'ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP')"
      );
      expect(backfill).toContain("AND COALESCE(o.refund_status, 'NOT_APPLICABLE') = 'NOT_APPLICABLE'");
      expect(backfill).toContain("AND COALESCE(TRIM(o.payment_reference), '') != ''");
      expect(backfill).toContain('FROM public.payment_transactions pt');
      expect(backfill).toContain("AND pt.status = 'success'");
      expect(backfill).toContain('NOT EXISTS (');
      expect(backfill).toContain('FROM public.order_delivery_codes dc');
      expect(backfill).toContain('v_issue_res := public.issue_order_delivery_code(v_ord.id);');
      expect(backfill).not.toMatch(/UPDATE\s+public\.order_delivery_codes/i);
      expect(backfill).not.toMatch(/DELETE\s+FROM\s+public\.order_delivery_codes/i);
    });
  });

  // =========================================================================
  // 3. CUSTOMER RETRIEVAL & ORDER TRACKING MODAL (DELIVERY + PICKUP)
  // =========================================================================
  describe('3. Customer Tracking Display & Secure Retrieval', () => {
    it('SQL retrieval RPCs support both delivery and pickup strictly for owner or receipt-token holder', () => {
      const receiptFn = migration414Source.match(
        /CREATE OR REPLACE FUNCTION public\.get_order_by_receipt\([\s\S]*?\n\$\$;/
      );
      expect(receiptFn).not.toBeNull();
      expect(receiptFn![0]).toContain('IF v_is_customer_authorized');
      expect(receiptFn![0]).toContain("AND v_order.fulfillment_type IN ('delivery', 'pickup')");

      const codeFn = migration414Source.match(
        /CREATE OR REPLACE FUNCTION public\.get_delivery_verification_code\([\s\S]*?\n\$\$;/
      );
      expect(codeFn).not.toBeNull();
      expect(codeFn![0]).toContain("IF v_order.fulfillment_type NOT IN ('delivery', 'pickup') THEN");
      expect(codeFn![0]).toContain("IF v_order.status IN ('DRAFT', 'PENDING_PAYMENT', 'CANCELLED', 'REFUNDED') THEN");
      expect(codeFn![0]).toContain('public.constant_time_hex_equal');

      // KDS migration does not include order_delivery_codes
      const kdsMigrationPath = path.resolve(
        __dirname,
        '../../supabase/migrations/20261105000001_phase5_4_3_order_transit_tracking.sql'
      );
      const kdsMigrationSource: string = fs.readFileSync(kdsMigrationPath, 'utf-8');
      expect(kdsMigrationSource).not.toContain('order_delivery_codes');
    });

    it('OrderTrackingModal renders PICKUP VERIFICATION CODE for active paid pickup orders and copies exact 4-digit code', async () => {
      jest.spyOn(React, 'useRef').mockImplementation(((init: any) => ({ current: init })) as any);
      jest.spyOn(React, 'useEffect').mockImplementation(jest.fn());
      jest.spyOn(React, 'useCallback').mockImplementation(((fn: any) => fn) as any);

      for (const status of ['CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP'] as const) {
        const pickupOrder = buildOrder({
          fulfillmentType: 'pickup',
          status,
          deliveryVerificationCode: '0042',
          deliveryCodeStatus: 'ACTIVE',
        });

        jest.spyOn(React, 'useState').mockImplementation(((initial: any) => {
          if (initial && typeof initial === 'object' && 'isLoading' in initial && 'isRealtimeConnected' in initial) {
            return [{ order: pickupOrder, isLoading: false, isRealtimeConnected: true, error: null }, jest.fn()];
          }
          return [typeof initial === 'function' ? initial() : initial, jest.fn()];
        }) as any);

        const tree = OrderTrackingModal({
          visible: true,
          orderId: pickupOrder.id,
          receiptToken: 'tok-pickup-valid',
          onClose: jest.fn(),
        });

        const codeCard = findByTestId(tree, 'delivery-verification-code-card');
        expect(codeCard).not.toBeNull();
        const cardText = collectText(codeCard);
        expect(cardText).toContain('PICKUP VERIFICATION CODE');
        expect(cardText).toContain('COLLECTION');
        expect(cardText).toContain('0042');
        expect(cardText).toContain('Share this code with AY Pizza counter staff when collecting your order.');

        const copyBtn = findByTestId(tree, 'delivery-verification-code-copy-btn');
        expect(copyBtn).not.toBeNull();
        await copyBtn.props.onPress();
        expect(Clipboard.setStringAsync).toHaveBeenCalledWith('0042', {
          android: { isSensitive: true },
        });
      }
    });

    it('OrderTrackingModal renders DELIVERY VERIFICATION CODE for 4-digit delivery orders and never fabricates placeholder on retrieval failure', () => {
      jest.spyOn(React, 'useRef').mockImplementation(((init: any) => ({ current: init })) as any);
      jest.spyOn(React, 'useEffect').mockImplementation(jest.fn());
      jest.spyOn(React, 'useCallback').mockImplementation(((fn: any) => fn) as any);

      const renderOrder = (order: Order) => {
        jest.spyOn(React, 'useState').mockImplementation(((initial: any) => {
          if (initial && typeof initial === 'object' && 'isLoading' in initial && 'isRealtimeConnected' in initial) {
            return [{ order, isLoading: false, isRealtimeConnected: true, error: null }, jest.fn()];
          }
          return [typeof initial === 'function' ? initial() : initial, jest.fn()];
        }) as any);

        return OrderTrackingModal({
          visible: true,
          orderId: order.id,
          receiptToken: 'tok-valid',
          onClose: jest.fn(),
        });
      };

      const deliveryTree = renderOrder(
        buildOrder({
          fulfillmentType: 'delivery',
          status: 'IN_TRANSIT',
          deliveryVerificationCode: '0789',
        })
      );
      const deliveryText = collectText(findByTestId(deliveryTree, 'delivery-verification-code-card'));
      expect(deliveryText).toContain('DELIVERY VERIFICATION CODE');
      expect(deliveryText).toContain('0789');

      // Missing/failed retrieval must NOT display placeholder code
      const failedRetrievalPickupTree = renderOrder(
        buildOrder({
          fulfillmentType: 'pickup',
          status: 'READY_FOR_PICKUP',
          deliveryVerificationCode: null,
          deliveryCodeStatus: null,
        })
      );
      expect(findByTestId(failedRetrievalPickupTree, 'delivery-verification-code-card')).toBeNull();

      // Verified pickup order hides active code and shows pickup verified badge
      const collectedPickupTree = renderOrder(
        buildOrder({
          fulfillmentType: 'pickup',
          status: 'DELIVERED',
          deliveryVerificationCode: null,
          deliveryCodeStatus: 'VERIFIED',
        })
      );
      expect(findByTestId(collectedPickupTree, 'delivery-verification-code-card')).toBeNull();
      const verifiedBadge = findByTestId(collectedPickupTree, 'delivery-code-verified-badge');
      expect(verifiedBadge).not.toBeNull();
      expect(collectText(verifiedBadge)).toContain('Pickup Collection Code Verified');
    });

    it('guest pickup orders retrieve codes via receiptToken and listing normalization remains code-free', async () => {
      jest.spyOn(GuestReceiptStore, 'getReceipt').mockResolvedValueOnce({
        orderId: 'ord-guest-pickup-414',
        orderNumber: 'AYP-PU-414',
        receiptToken: 'tok_guest_pickup_secret',
        savedAt: '2026-12-03T03:00:00Z',
      });

      (supabase.rpc as jest.Mock).mockResolvedValueOnce({
        data: {
          success: true,
          order: {
            id: 'ord-guest-pickup-414',
            order_number: 'AYP-PU-414',
            fulfillment_type: 'pickup',
            status: 'CONFIRMED',
            delivery_verification_code: '0194',
            delivery_code_status: 'ACTIVE',
          },
        },
        error: null,
      });

      const res = await orderService.getOrderReceipt('ord-guest-pickup-414');
      expect(res.success).toBe(true);
      expect(res.order?.fulfillmentType).toBe('pickup');
      expect(res.order?.deliveryVerificationCode).toBe('0194');

      const listingOrder = normalizeOrder({ id: 'ord-list', fulfillment_type: 'pickup', status: 'CONFIRMED' });
      expect(listingOrder.deliveryVerificationCode).toBeNull();
    });
  });

  // =========================================================================
  // 4. RIDER VERIFICATION (4-DIGIT + LEGACY 6-DIGIT) & SECURITY ISOLATION
  // =========================================================================
  describe('4. Rider Verification (4-Digit + Legacy 6-Digit) & Role Separation', () => {
    it('accepts valid 4-digit codes (preserving leading zeroes) and legacy 6-digit active delivery codes', async () => {
      (supabase.rpc as jest.Mock)
        .mockResolvedValueOnce({
          data: {
            success: true,
            order_id: 'ord-del-4d',
            order_number: 'AYP-DEL-4D',
            previous_status: 'IN_TRANSIT',
            new_status: 'DELIVERED',
            version: 5,
          },
          error: null,
        })
        .mockResolvedValueOnce({
          data: {
            success: true,
            order_id: 'ord-del-6d',
            order_number: 'AYP-DEL-6D',
            previous_status: 'IN_TRANSIT',
            new_status: 'DELIVERED',
            version: 5,
          },
          error: null,
        });

      const res4 = await verifyDeliveryCode('ord-del-4d', ' 00 42 ', 'IN_TRANSIT');
      expect(res4.success).toBe(true);
      expect(supabase.rpc).toHaveBeenNthCalledWith(1, 'verify_delivery_code', {
        p_order_id: 'ord-del-4d',
        p_code: '0042',
        p_expected_current_status: 'IN_TRANSIT',
      });

      const res6 = await verifyDeliveryCode('ord-del-6d', '482915', 'IN_TRANSIT');
      expect(res6.success).toBe(true);
      expect(supabase.rpc).toHaveBeenNthCalledWith(2, 'verify_delivery_code', {
        p_order_id: 'ord-del-6d',
        p_code: '482915',
        p_expected_current_status: 'IN_TRANSIT',
      });
    });

    it('rejects invalid code lengths (1, 2, 3, 5, 7 digits) and non-numeric input before calling RPC', async () => {
      for (const badCode of ['', '1', '123', '12345', '1234567', '12AB', '48-29']) {
        const res = await verifyDeliveryCode('ord-del-bad', badCode, 'IN_TRANSIT');
        expect(res.success).toBe(false);
        expect(res.code).toBe('INVALID_CODE_FORMAT');
      }
      expect(supabase.rpc).not.toHaveBeenCalled();
    });

    it('RiderDeliveryVerificationModal enables submit for 4 digits and 6 digits while blocking 3 or 5 digits', async () => {
      const mockDelivery = {
        id: 'del-modal-414',
        orderNumber: 'AYP-914',
        status: 'IN_TRANSIT' as const,
        fulfillmentType: 'delivery' as const,
        landmarkName: 'Moremi Hall',
        deliveryAddress: 'Room 12',
        deliveryNotes: null,
        guestName: 'Adaeze',
        guestPhone: '08012345678',
        assignedRiderId: 'rider-1',
        createdAt: '2026-12-03T03:00:00Z',
        acceptedAt: null,
        preparedAt: null,
        readyAt: null,
        inTransitAt: '2026-12-03T03:10:00Z',
        completedAt: null,
        items: [],
      };

      const renderWithCode = (code: string) => {
        jest.restoreAllMocks();
        jest.spyOn(React, 'useRef').mockImplementation(((init: any) => ({ current: init })) as any);
        jest.spyOn(React, 'useEffect').mockImplementation(jest.fn());
        jest.spyOn(React, 'useCallback').mockImplementation(((fn: any) => fn) as any);
        let idx = 0;
        jest.spyOn(React, 'useState').mockImplementation(((init: any) => {
          const i = idx++;
          if (i === 0) return [code, jest.fn()];
          return [typeof init === 'function' ? init() : init, jest.fn()];
        }) as any);

        return RiderDeliveryVerificationModal({
          visible: true,
          delivery: mockDelivery,
          onClose: jest.fn(),
          onVerified: jest.fn(),
        });
      };

      expect(findByTestId(renderWithCode('123'), 'rider-verify-submit-btn').props.disabled).toBe(true);
      expect(findByTestId(renderWithCode('12345'), 'rider-verify-submit-btn').props.disabled).toBe(true);
      expect(findByTestId(renderWithCode('0042'), 'rider-verify-submit-btn').props.disabled).toBe(false);
      expect(findByTestId(renderWithCode('482915'), 'rider-verify-submit-btn').props.disabled).toBe(false);

      const modal4 = renderWithCode('0042');
      const input4 = findByTestId(modal4, 'rider-verify-code-input');
      expect(input4.props.placeholder).toBe('0000');
      expect(input4.props.maxLength).toBe(6);

      (supabase.rpc as jest.Mock).mockResolvedValueOnce({
        data: {
          success: true,
          order_id: 'del-modal-414',
          order_number: 'AYP-914',
          previous_status: 'IN_TRANSIT',
          new_status: 'DELIVERED',
          version: 4,
        },
        error: null,
      });

      await findByTestId(modal4, 'rider-verify-submit-btn').props.onPress();
      expect(supabase.rpc).toHaveBeenCalledWith('verify_delivery_code', {
        p_order_id: 'del-modal-414',
        p_code: '0042',
        p_expected_current_status: 'IN_TRANSIT',
      });
    });

    it('SQL verify_delivery_code enforces rider role, assignment, delivery fulfillment, IN_TRANSIT, lockout, expiry & one-time use', () => {
      const verifyFn = migration414Source.match(
        /CREATE OR REPLACE FUNCTION public\.verify_delivery_code\([\s\S]*?\n\$\$;/
      );
      expect(verifyFn).not.toBeNull();
      const body = verifyFn![0];

      expect(body).toContain("IF v_clean_code !~ '^(\\d{4}|\\d{6})$' THEN");
      expect(body).toContain("IF v_caller_role IS NULL OR v_caller_role != 'rider' THEN");
      expect(body).toContain("IF v_order.fulfillment_type != 'delivery' THEN");
      expect(body).toContain("IF v_order.assigned_rider_id IS NULL OR v_order.assigned_rider_id != v_caller_id THEN");
      expect(body).toContain("IF v_order.status != 'IN_TRANSIT' THEN");
      expect(body).toContain('public.constant_time_hex_equal(v_submitted_hash, v_dc.code_hash)');
      expect(body).toContain("v_locked_until := v_now + INTERVAL '15 minutes';");
      expect(body).toContain("IF v_dc.status = 'VERIFIED' THEN");
      expect(body).toContain("IF v_dc.status = 'REVOKED' THEN");
      expect(body).toContain("IF v_dc.status = 'EXPIRED' OR v_now > v_dc.expires_at THEN");
      expect(body).toContain("WHERE id = v_dc.id\n      AND status = 'ACTIVE';");
    });

    it('enforces pickup/delivery role separation across transition_order_status and RBAC permissions', () => {
      const transFn = migration414Source.match(
        /CREATE OR REPLACE FUNCTION public\.transition_order_status\([\s\S]*?\n\$\$;/
      );
      expect(transFn).not.toBeNull();
      const body = transFn![0];

      // Riders blocked from pickup; unassigned riders blocked; kitchen blocked from handover
      expect(body).toContain("IF v_order.fulfillment_type != 'delivery' THEN");
      expect(body).toContain("'Riders cannot process counter pickup orders.'");
      expect(body).toContain("IF p_target_status IN ('IN_TRANSIT', 'DELIVERED') AND v_caller_role = 'kitchen' THEN");
      // Non-rider staff ALSO cannot bypass verify_delivery_code on delivery -> DELIVERED
      expect(body).toContain(
        "IF v_order.fulfillment_type = 'delivery' AND p_target_status = 'DELIVERED' AND NOT v_is_service_role THEN"
      );
      expect(body).toContain("current_setting('aypizza.delivery_code_verified_order', true)");
      expect(body).toContain('AND dc.verified_by_rider_id = v_order.assigned_rider_id');

      expect(hasPermission('counter', 'COMPLETE_ORDER_HANDOVER')).toBe(true);
      expect(hasPermission('manager', 'COMPLETE_ORDER_HANDOVER')).toBe(true);
      expect(hasPermission('admin', 'COMPLETE_ORDER_HANDOVER')).toBe(true);
      expect(hasPermission('kitchen', 'COMPLETE_ORDER_HANDOVER')).toBe(false);
      expect(hasPermission('rider', 'COMPLETE_ORDER_HANDOVER')).toBe(false);
    });
  });

  // =========================================================================
  // 5. DIRECT-UPDATE RLS HARDENING & LEGITIMATE STAFF WORKFLOW PRESERVATION
  // =========================================================================
  describe('5. Direct-UPDATE RLS Policy Tightening & Staff Workflow Compatibility', () => {
    it('migration drops legacy "Staff update orders" policy and revokes direct table UPDATE while preserving RPC execution', () => {
      expect(migration414Source).toContain('DROP POLICY IF EXISTS "Staff update orders" ON public.orders;');
      expect(migration414Source).toContain('REVOKE UPDATE ON TABLE public.orders FROM PUBLIC, anon, authenticated;');
      expect(migration414Source).toContain('GRANT UPDATE ON TABLE public.orders TO service_role;');
      expect(migration414Source).toContain(
        'GRANT EXECUTE ON FUNCTION public.transition_order_status(UUID, public.order_status, TEXT, TEXT, public.order_status) TO authenticated, service_role;'
      );
    });

    it('no non-test source file issues direct .from("orders").update(...) calls', () => {
      const kdsServiceSource: string = fs.readFileSync(
        path.resolve(__dirname, '../domains/kds/kds-service.ts'),
        'utf-8'
      );
      const orderServiceSource: string = fs.readFileSync(
        path.resolve(__dirname, '../domains/order/order-service.ts'),
        'utf-8'
      );
      const riderServiceSource: string = fs.readFileSync(
        path.resolve(__dirname, '../domains/rider/rider-service.ts'),
        'utf-8'
      );

      expect(kdsServiceSource).not.toMatch(/\.from\(['"]orders['"]\)[\s\S]{0,120}\.update\(/);
      expect(orderServiceSource).not.toMatch(/\.from\(['"]orders['"]\)[\s\S]{0,120}\.update\(/);
      expect(riderServiceSource).not.toMatch(/\.from\(['"]orders['"]\)/);
    });

    it('legitimate KDS RPC workflows (accept, prepare, ready, rider dispatch, counter pickup handover) continue functioning via RPCs', async () => {
      (supabase.rpc as jest.Mock)
        .mockResolvedValueOnce({
          data: { success: true, order_id: 'pu-1', new_status: 'ACCEPTED', version: 2 },
          error: null,
        })
        .mockResolvedValueOnce({
          data: { success: true, order_id: 'pu-1', new_status: 'READY_FOR_PICKUP', version: 4 },
          error: null,
        })
        .mockResolvedValueOnce({
          data: { success: true, order_id: 'pu-1', new_status: 'DELIVERED', version: 5 },
          error: null,
        })
        .mockResolvedValueOnce({
          data: { success: true },
          error: null,
        });

      const acceptRes = await kdsService.transitionOrderStatus({
        orderId: 'pu-1',
        targetStatus: 'ACCEPTED',
        expectedCurrentStatus: 'CONFIRMED',
      });
      expect(acceptRes.success).toBe(true);

      const readyRes = await kdsService.transitionOrderStatus({
        orderId: 'pu-1',
        targetStatus: 'READY_FOR_PICKUP',
        expectedCurrentStatus: 'PREPARING',
      });
      expect(readyRes.success).toBe(true);

      const handoverRes = await kdsService.transitionOrderStatus({
        orderId: 'pu-1',
        targetStatus: 'DELIVERED',
        expectedCurrentStatus: 'READY_FOR_PICKUP',
      });
      expect(handoverRes.success).toBe(true);

      const assignRes = await kdsService.assignOrderRider({
        orderId: 'del-1',
        riderId: '11111111-1111-4111-8111-111111111111',
      });
      expect(assignRes.success).toBe(true);
    });
  });
});
