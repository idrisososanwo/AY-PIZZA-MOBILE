/**
 * AY PIZZA — PHASE 4.1.5 TEST SUITE
 * Restaurant Staff Pickup Verification Workflow (`verify_pickup_code`,
 * `PickupVerificationModal`, `KitchenDisplaySystem`, and `PICKUP_CODE_REQUIRED` enforcement).
 */

import React from 'react';
import { KitchenDisplaySystem } from '../components/KitchenDisplaySystem';
import { PickupVerificationModal } from '../components/ops/PickupVerificationModal';
import { RiderDeliveryVerificationModal } from '../components/ops/rider/RiderDeliveryVerificationModal';
import { kdsService } from '../domains/kds/kds-service';
import { KdsOrder } from '../domains/kds/kds-types';
import { verifyDeliveryCode } from '../domains/rider/rider-service';
import { hasPermission } from '../domains/auth/auth-service';
import { supabase } from '../config/supabase';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path');
declare const __dirname: string;

jest.mock('../config/supabase', () => ({
  supabase: {
    auth: {
      getUser: jest.fn().mockResolvedValue({ data: { user: { id: 'counter-staff-1' } }, error: null }),
      getSession: jest.fn().mockResolvedValue({ data: { session: { user: { id: 'counter-staff-1' } } }, error: null }),
    },
    rpc: jest.fn(),
    from: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      in: jest.fn().mockReturnThis(),
      order: jest.fn().mockResolvedValue({ data: [], error: null }),
    }),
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

function buildKdsOrder(overrides?: Partial<KdsOrder>): KdsOrder {
  return {
    id: 'ord-pu-415',
    orderNumber: 'AYP-20261203-0415',
    status: 'READY_FOR_PICKUP',
    fulfillmentType: 'pickup',
    landmarkName: null,
    deliveryAddress: null,
    deliveryNotes: null,
    subtotal: 7000,
    deliveryFee: 0,
    total: 7000,
    guestName: 'Bisi Balogun',
    guestPhone: '08055551111',
    rejectionReason: null,
    staffNotes: null,
    assignedStaffId: null,
    assignedRiderId: null,
    version: 3,
    refundStatus: 'NOT_APPLICABLE',
    createdAt: '2026-12-03T08:00:00Z',
    updatedAt: '2026-12-03T08:15:00Z',
    acceptedAt: '2026-12-03T08:02:00Z',
    preparedAt: '2026-12-03T08:05:00Z',
    readyAt: '2026-12-03T08:15:00Z',
    completedAt: null,
    items: [
      {
        id: 'item-pu-1',
        productName: 'Margherita Pizza',
        sizeName: 'Large',
        quantity: 1,
        unitBasePrice: 7000,
        itemTotal: 7000,
        customizations: [],
      },
    ],
    ...overrides,
  };
}

describe('Phase 4.1.5 — Restaurant Staff Pickup Verification', () => {
  const migration415Path = path.resolve(
    __dirname,
    '../../supabase/migrations/20261203000002_phase4_1_5_pickup_verification_rpc.sql'
  );
  const migration415Source: string = fs.readFileSync(migration415Path, 'utf-8');

  beforeEach(() => {
    jest.clearAllMocks();
    (kdsService as any).orders?.clear?.();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  // =========================================================================
  // 1. SQL verify_pickup_code RPC & transition_order_status ENFORCEMENT
  // =========================================================================
  describe('1. Server-Side verify_pickup_code RPC & Bypass Prevention', () => {
    it('defines verify_pickup_code with SECURITY DEFINER, strict staff RBAC, 4-digit format, payment/ready checks, constant-time hash, lockout & single consumption', () => {
      const fnMatch = migration415Source.match(
        /CREATE OR REPLACE FUNCTION public\.verify_pickup_code\([\s\S]*?\n\$\$;/
      );
      expect(fnMatch).not.toBeNull();
      const body = fnMatch![0];

      // Caller identity & RBAC (counter/staff/manager/admin only; blocks customer, rider, kitchen, anon)
      expect(body).toContain('SECURITY DEFINER');
      expect(body).toContain('SET search_path = public, extensions, pg_temp');
      expect(body).toContain('v_caller_id := auth.uid();');
      expect(body).toContain("'UNAUTHENTICATED'");
      expect(body).toContain("IF v_caller_role IS NULL OR v_caller_role NOT IN ('counter', 'staff', 'manager', 'admin') THEN");
      expect(body).toContain("'FORBIDDEN'");

      // Strict 4-digit pickup format & fulfillment/payment/readiness checks
      expect(body).toContain("IF v_clean_code !~ '^\\d{4}$' THEN");
      expect(body).toContain("IF v_order.fulfillment_type != 'pickup' THEN");
      expect(body).toContain("'INVALID_FULFILLMENT'");
      expect(body).toContain('FROM public.payment_transactions pt');
      expect(body).toContain("'UNPAID_ORDER'");
      expect(body).toContain("IF v_order.status != 'READY_FOR_PICKUP' THEN");
      expect(body).toContain("'INVALID_SOURCE_STATE'");

      // Salted SHA-256 + constant-time equal + 5-attempt lockout + expiry + one-time consumption
      expect(body).toContain('public.constant_time_hex_equal(v_submitted_hash, v_dc.code_hash)');
      expect(body).toContain("v_locked_until := v_now + INTERVAL '15 minutes';");
      expect(body).toContain("IF v_dc.status = 'VERIFIED' THEN");
      expect(body).toContain("IF v_dc.status = 'REVOKED' THEN");
      expect(body).toContain("IF v_dc.status = 'EXPIRED' OR v_now > v_dc.expires_at THEN");
      expect(body).toContain('verified_by_staff_id = v_caller_id');
      expect(body).toContain("WHERE id = v_dc.id\n      AND status = 'ACTIVE';");

      // Sets transaction-local GUC and transitions atomically to DELIVERED
      expect(body).toContain("PERFORM set_config('aypizza.pickup_code_verified_order', p_order_id::TEXT, true);");
      expect(body).toContain("'DELIVERED'::public.order_status");

      // Never returns stored hashes, salts, encryption keys, or codes
      expect(body).toContain('v_dc.code_hash'); // only internal comparison
      expect(body).not.toContain("'code_hash'");
      expect(body).not.toContain("'code_salt'");
      expect(body).not.toContain('key_material');
      expect(body).not.toMatch(/RETURN jsonb_build_object\([^;]*(v_dc\.code_salt|v_dc\.code_hash|encrypted_code|key_material|v_clean_code)/);

      expect(migration415Source).toContain(
        'REVOKE ALL ON FUNCTION public.verify_pickup_code(UUID, TEXT, public.order_status) FROM PUBLIC, anon, service_role;'
      );
      expect(migration415Source).toContain(
        'GRANT EXECUTE ON FUNCTION public.verify_pickup_code(UUID, TEXT, public.order_status) TO authenticated;'
      );
    });

    it('enforces PICKUP_CODE_REQUIRED & DELIVERY_CODE_REQUIRED in transition_order_status and blocks direct table writes', () => {
      const transMatch = migration415Source.match(
        /CREATE OR REPLACE FUNCTION public\.transition_order_status\([\s\S]*?\n\$\$;/
      );
      expect(transMatch).not.toBeNull();
      const body = transMatch![0];

      // Pickup bypass blocked without verify_pickup_code GUC + verified_by_staff_id
      expect(body).toContain(
        "IF v_order.fulfillment_type = 'pickup' AND p_target_status = 'DELIVERED' AND NOT v_is_service_role THEN"
      );
      expect(body).toContain("current_setting('aypizza.pickup_code_verified_order', true)");
      expect(body).toContain('AND dc.verified_by_staff_id IS NOT NULL');
      expect(body).toContain("'PICKUP_CODE_REQUIRED'");

      // Delivery bypass still blocked across all client roles
      expect(body).toContain(
        "IF v_order.fulfillment_type = 'delivery' AND p_target_status = 'DELIVERED' AND NOT v_is_service_role THEN"
      );
      expect(body).toContain("current_setting('aypizza.delivery_code_verified_order', true)");
      expect(body).toContain("'DELIVERY_CODE_REQUIRED'");

      // Riders blocked on pickup orders; kitchen blocked on DELIVERED
      expect(body).toContain("'Riders cannot process counter pickup orders.'");
      expect(body).toContain("IF p_target_status IN ('IN_TRANSIT', 'DELIVERED') AND v_caller_role = 'kitchen' THEN");

      // Direct PostgREST INSERT/UPDATE/DELETE blocked on orders & order_delivery_codes
      expect(migration415Source).toContain('DROP POLICY IF EXISTS "Staff update orders" ON public.orders;');
      expect(migration415Source).toContain('REVOKE INSERT, UPDATE, DELETE ON TABLE public.orders FROM PUBLIC, anon, authenticated;');
      expect(migration415Source).toContain('REVOKE ALL ON TABLE public.order_delivery_codes FROM PUBLIC, anon, authenticated;');
    });

    it('requires primary pt.status = success matching v_order.payment_reference while preserving legitimate double-charged orders', () => {
      const fnMatch = migration415Source.match(
        /CREATE OR REPLACE FUNCTION public\.verify_pickup_code\([\s\S]*?\n\$\$;/
      );
      expect(fnMatch).not.toBeNull();
      const body = fnMatch![0];

      expect(body).toContain('AND pt.reference = v_order.payment_reference');
      expect(body).toContain("AND pt.status = 'success'");
      expect(body).not.toMatch(/pt\.status\s+IN\s*\([^)]*duplicate_success_needs_refund/i);

      // Simulate exact SQL predicate over payment_transactions ledger rows
      const isPickupPaymentEligible = (
        orderPaymentRef: string | null | undefined,
        transactions: { orderId: string; reference: string; status: string }[],
        targetOrderId: string
      ) => {
        if (!orderPaymentRef || orderPaymentRef.trim() === '') return false;
        return transactions.some(
          (pt) =>
            pt.orderId === targetOrderId &&
            pt.reference === orderPaymentRef &&
            pt.status === 'success'
        );
      };

      const orderId = 'ord-pu-double-1';
      // 1. Standard settled order -> eligible
      expect(
        isPickupPaymentEligible('ay_ref_primary', [{ orderId, reference: 'ay_ref_primary', status: 'success' }], orderId)
      ).toBe(true);

      // 2. Legitimate double-charged active order (primary success + secondary duplicate_success_needs_refund) -> STILL eligible
      expect(
        isPickupPaymentEligible(
          'ay_ref_primary',
          [
            { orderId, reference: 'ay_ref_primary', status: 'success' },
            { orderId, reference: 'ay_ref_dup_2', status: 'duplicate_success_needs_refund' },
          ],
          orderId
        )
      ).toBe(true);

      // 3. Standalone duplicate_success_needs_refund without primary success -> REJECTED
      expect(
        isPickupPaymentEligible(
          'ay_ref_dup_only',
          [{ orderId, reference: 'ay_ref_dup_only', status: 'duplicate_success_needs_refund' }],
          orderId
        )
      ).toBe(false);

      // 4. Mismatched reference or paid_after_cancellation -> REJECTED
      expect(
        isPickupPaymentEligible(
          'ay_ref_primary',
          [{ orderId, reference: 'ay_ref_other', status: 'success' }],
          orderId
        )
      ).toBe(false);
      expect(
        isPickupPaymentEligible(
          'ay_ref_cancel',
          [{ orderId, reference: 'ay_ref_cancel', status: 'paid_after_cancellation' }],
          orderId
        )
      ).toBe(false);
      expect(isPickupPaymentEligible(null, [{ orderId, reference: 'ay_ref_primary', status: 'success' }], orderId)).toBe(false);
    });
  });

  // =========================================================================
  // 2. kdsService.verifyPickupCode SERVICE LOGIC & EDGE CASES
  // =========================================================================
  describe('2. kdsService.verifyPickupCode Validation, Outcomes & Security', () => {
    it('succeeds on valid 4-digit pickup code (preserving leading zeroes) and updates local KDS store to DELIVERED', async () => {
      const readyPickup = buildKdsOrder({ id: 'pu-ok-1', status: 'READY_FOR_PICKUP' });
      (kdsService as any).orders.set(readyPickup.id, readyPickup);

      (supabase.rpc as jest.Mock).mockResolvedValueOnce({
        data: {
          success: true,
          order_id: 'pu-ok-1',
          order_number: readyPickup.orderNumber,
          previous_status: 'READY_FOR_PICKUP',
          new_status: 'DELIVERED',
          version: 4,
          verified_at: '2026-12-03T08:20:00Z',
        },
        error: null,
      });

      const res = await kdsService.verifyPickupCode({
        orderId: 'pu-ok-1',
        code: ' 00 42 ',
      });

      expect(res.success).toBe(true);
      expect(res.newStatus).toBe('DELIVERED');
      expect(res.version).toBe(4);
      expect(supabase.rpc).toHaveBeenCalledWith('verify_pickup_code', {
        p_order_id: 'pu-ok-1',
        p_code: '0042',
        p_expected_current_status: 'READY_FOR_PICKUP',
      });
      expect((kdsService as any).orders.get('pu-ok-1').status).toBe('DELIVERED');
    });

    it('rejects incorrect code, expired code, 5-attempt lockout, and already-consumed code cleanly', async () => {
      const scenarios = [
        {
          code: 'INVALID_CODE',
          message: 'Incorrect pickup verification code.',
          remaining_attempts: 3,
        },
        {
          code: 'CODE_EXPIRED',
          message: 'This pickup verification code has expired.',
        },
        {
          code: 'TOO_MANY_ATTEMPTS',
          message: 'Maximum verification attempts exceeded. Order verification locked for 15 minutes.',
          remaining_attempts: 0,
          locked_until: '2026-12-03T08:35:00Z',
        },
        {
          code: 'CODE_ALREADY_USED',
          message: 'This pickup verification code has already been used.',
          already_collected: true,
        },
      ];

      for (const s of scenarios) {
        (supabase.rpc as jest.Mock).mockResolvedValueOnce({
          data: { success: false, ...s },
          error: null,
        });

        const res = await kdsService.verifyPickupCode({
          orderId: 'pu-err-1',
          code: '1234',
        });

        expect(res.success).toBe(false);
        expect(res.code).toBe(s.code);
        if (s.remaining_attempts !== undefined) {
          expect(res.remainingAttempts).toBe(s.remaining_attempts);
        }
        if (s.locked_until) {
          expect(res.lockedUntil).toBe(s.locked_until);
        }
        if (s.already_collected) {
          expect(res.alreadyCollected).toBe(true);
        }
      }
    });

    it('rejects unauthorized roles, unauthenticated callers, unpaid/non-ready orders, and cross-fulfillment attempts', async () => {
      for (const serverCode of [
        'FORBIDDEN',
        'UNAUTHENTICATED',
        'UNPAID_ORDER',
        'INVALID_SOURCE_STATE',
        'INVALID_FULFILLMENT',
      ] as const) {
        (supabase.rpc as jest.Mock).mockResolvedValueOnce({
          data: { success: false, code: serverCode, message: `Rejected: ${serverCode}` },
          error: null,
        });

        const res = await kdsService.verifyPickupCode({
          orderId: 'pu-sec-1',
          code: '4829',
        });
        expect(res.success).toBe(false);
        expect(res.code).toBe(serverCode);
      }

      // Local store fulfillment guard blocks delivery orders before RPC
      const deliveryInStore = buildKdsOrder({ id: 'del-local-1', fulfillmentType: 'delivery' });
      (kdsService as any).orders.set(deliveryInStore.id, deliveryInStore);
      const localRes = await kdsService.verifyPickupCode({
        orderId: 'del-local-1',
        code: '4829',
      });
      expect(localRes.success).toBe(false);
      expect(localRes.code).toBe('INVALID_FULFILLMENT');

      // Invalid code formats blocked locally before RPC
      for (const bad of ['', '12', '123', '12345', '123456', '12AB']) {
        const badRes = await kdsService.verifyPickupCode({
          orderId: 'pu-fmt-1',
          code: bad,
        });
        expect(badRes.success).toBe(false);
        expect(badRes.code).toBe('INVALID_CODE_FORMAT');
      }
      expect(supabase.rpc).not.toHaveBeenCalledWith(
        'verify_pickup_code',
        expect.objectContaining({ p_order_id: 'del-local-1' })
      );
    });

    it('preserves pickup rejection in rider verifyDeliveryCode and blocks unauthorized KDS roles', async () => {
      (supabase.rpc as jest.Mock).mockResolvedValueOnce({
        data: {
          success: false,
          code: 'INVALID_FULFILLMENT',
          message: 'Delivery verification codes apply only to delivery orders.',
        },
        error: null,
      });

      const riderOnPickup = await verifyDeliveryCode('ord-pu-99', '0042', 'IN_TRANSIT');
      expect(riderOnPickup.success).toBe(false);
      expect(riderOnPickup.code).toBe('INVALID_FULFILLMENT');

      expect(hasPermission('counter', 'COMPLETE_ORDER_HANDOVER')).toBe(true);
      expect(hasPermission('manager', 'COMPLETE_ORDER_HANDOVER')).toBe(true);
      expect(hasPermission('admin', 'COMPLETE_ORDER_HANDOVER')).toBe(true);
      expect(hasPermission('kitchen', 'COMPLETE_ORDER_HANDOVER')).toBe(false);
      expect(hasPermission('rider', 'COMPLETE_ORDER_HANDOVER')).toBe(false);
    });
  });

  // =========================================================================
  // 3. PickupVerificationModal & KDS INTEGRATION + DELIVERY REGRESSION
  // =========================================================================
  describe('3. PickupVerificationModal, KDS Integration & Delivery Handover Regression', () => {
    it('PickupVerificationModal enforces 4-digit leading-zero input, prevents duplicate concurrent submissions, and shows success & error states', async () => {
      const pickupOrder = buildKdsOrder({ id: 'pu-modal-1', status: 'READY_FOR_PICKUP' });

      jest.spyOn(React, 'useRef').mockImplementation(((init: any) => ({ current: init })) as any);
      jest.spyOn(React, 'useEffect').mockImplementation(jest.fn());
      jest.spyOn(React, 'useCallback').mockImplementation(((fn: any) => fn) as any);

      // Simulate state: [codeInput='0042', isSubmitting=false, errorMessage=null, remainingAttempts=null, successMessage=null]
      let idx = 0;
      const setStateMock = jest.fn();
      jest.spyOn(React, 'useState').mockImplementation(((init: any) => {
        const i = idx++;
        if (i === 0) return ['0042', setStateMock];
        return [typeof init === 'function' ? init() : init, setStateMock];
      }) as any);

      let resolveRpc: (v: any) => void = () => {};
      const deferredRpc = new Promise((res) => {
        resolveRpc = res;
      });
      (supabase.rpc as jest.Mock).mockReturnValueOnce(deferredRpc);

      const onVerified = jest.fn();
      const tree = PickupVerificationModal({
        visible: true,
        order: pickupOrder,
        onClose: jest.fn(),
        onVerified,
      });

      const codeInput = findByTestId(tree, 'pickup-verify-code-input');
      expect(codeInput.props.maxLength).toBe(4);
      expect(codeInput.props.placeholder).toBe('0000');
      expect(codeInput.props.keyboardType).toBe('number-pad');
      expect(collectText(tree).replace(/\s+/g, ' ')).toContain('4 / 4 digits');

      const submitBtn = findByTestId(tree, 'pickup-verify-submit-btn');
      expect(submitBtn.props.disabled).toBe(false);

      // Trigger two concurrent presses; only 1 RPC call must fire
      const p1 = submitBtn.props.onPress();
      const p2 = submitBtn.props.onPress();
      expect(supabase.rpc).toHaveBeenCalledTimes(1);

      resolveRpc({
        data: {
          success: true,
          order_id: pickupOrder.id,
          order_number: pickupOrder.orderNumber,
          previous_status: 'READY_FOR_PICKUP',
          new_status: 'DELIVERED',
          version: 4,
        },
        error: null,
      });
      await Promise.all([p1, p2]);

      expect(onVerified).toHaveBeenCalledTimes(1);
      expect(setStateMock).toHaveBeenCalledWith(
        expect.stringContaining(`Order #${pickupOrder.orderNumber} marked collected`)
      );
    });

    it('PickupVerificationModal rejects delivery orders and surfaces remainingAttempts on invalid code', async () => {
      const deliveryOrder = buildKdsOrder({
        id: 'del-modal-blocked',
        fulfillmentType: 'delivery',
        status: 'READY_FOR_PICKUP',
      });

      jest.spyOn(React, 'useRef').mockImplementation(((init: any) => ({ current: init })) as any);
      jest.spyOn(React, 'useEffect').mockImplementation(jest.fn());
      let idx = 0;
      const setStateMock = jest.fn();
      jest.spyOn(React, 'useState').mockImplementation(((init: any) => {
        const i = idx++;
        if (i === 0) return ['1234', setStateMock];
        return [typeof init === 'function' ? init() : init, setStateMock];
      }) as any);

      const delTree = PickupVerificationModal({
        visible: true,
        order: deliveryOrder,
        onClose: jest.fn(),
        onVerified: jest.fn(),
      });
      await findByTestId(delTree, 'pickup-verify-submit-btn').props.onPress();
      expect(supabase.rpc).not.toHaveBeenCalled();
      expect(setStateMock).toHaveBeenCalledWith('Pickup verification codes apply only to counter pickup orders.');

      // Reset for failed pickup attempt showing remainingAttempts
      idx = 0;
      const setStateErr = jest.fn();
      jest.restoreAllMocks();
      jest.spyOn(React, 'useRef').mockImplementation(((init: any) => ({ current: init })) as any);
      jest.spyOn(React, 'useEffect').mockImplementation(jest.fn());
      jest.spyOn(React, 'useState').mockImplementation(((init: any) => {
        const i = idx++;
        if (i === 0) return ['9998', setStateErr];
        if (i === 2) return ['Incorrect code', setStateErr];
        if (i === 3) return [2, setStateErr];
        return [typeof init === 'function' ? init() : init, setStateErr];
      }) as any);

      const errTree = PickupVerificationModal({
        visible: true,
        order: buildKdsOrder({ id: 'pu-fail-ui' }),
        onClose: jest.fn(),
        onVerified: jest.fn(),
      });
      const errBanner = findByTestId(errTree, 'pickup-verify-error-banner');
      expect(errBanner).not.toBeNull();
      expect(collectText(errBanner)).toContain('2 attempts remaining');
    });

    it('KDS shows verification button only for eligible pickup orders and authorized roles while preserving delivery dispatch & rider 4/6-digit flow', async () => {
      const readyPickup = buildKdsOrder({ id: 'pu-kds-1', status: 'READY_FOR_PICKUP', fulfillmentType: 'pickup' });
      const readyDelivery = buildKdsOrder({ id: 'del-kds-1', status: 'READY_FOR_PICKUP', fulfillmentType: 'delivery' });
      const confirmedPickup = buildKdsOrder({ id: 'pu-kds-inc', status: 'CONFIRMED', fulfillmentType: 'pickup' });

      const renderKdsWith = (orders: KdsOrder[], lane: 'incoming' | 'ready', role: 'counter' | 'kitchen') => {
        jest.restoreAllMocks();
        jest.spyOn(React, 'useEffect').mockImplementation(jest.fn());
        jest.spyOn(React, 'useCallback').mockImplementation(((fn: any) => fn) as any);
        jest.spyOn(React, 'useMemo').mockImplementation(((fn: any) => fn()) as any);
        let cursor = 0;
        const indexedStore: any[] = [];
        indexedStore[0] = orders;
        indexedStore[1] = 'CONNECTED';
        indexedStore[2] = false;
        indexedStore[3] = lane;
        jest.spyOn(React, 'useState').mockImplementation(((init: any) => {
          const i = cursor++;
          if (indexedStore[i] === undefined) {
            indexedStore[i] = typeof init === 'function' ? init() : init;
          }
          const setter = (v: any) => {
            indexedStore[i] = typeof v === 'function' ? v(indexedStore[i]) : v;
          };
          return [indexedStore[i], setter];
        }) as any);

        return KitchenDisplaySystem({ currentRole: role });
      };

      // Counter in READY_FOR_PICKUP lane sees pickup verification button + delivery dispatch button (unchanged)
      const counterReady = renderKdsWith([readyPickup, readyDelivery], 'ready', 'counter');
      expect(findByTestId(counterReady, `pickup-handover-btn-${readyPickup.id}`)).not.toBeNull();
      expect(findByTestId(counterReady, `pickup-handover-btn-${readyDelivery.id}`)).toBeNull();
      expect(collectText(counterReady)).toContain('🛵 Dispatch with Rider');

      // Kitchen in READY_FOR_PICKUP lane does NOT see handover button
      const kitchenReady = renderKdsWith([readyPickup], 'ready', 'kitchen');
      expect(findByTestId(kitchenReady, `pickup-handover-btn-${readyPickup.id}`)).toBeNull();
      expect(collectText(kitchenReady)).toContain('⏳ Awaiting Counter Handover');

      // Non-ready CONFIRMED pickup order does NOT show pickup handover button
      const counterIncoming = renderKdsWith([confirmedPickup], 'incoming', 'counter');
      expect(findByTestId(counterIncoming, `pickup-handover-btn-${confirmedPickup.id}`)).toBeNull();

      // Existing RiderDeliveryVerificationModal continues accepting legacy 6-digit active delivery codes
      jest.restoreAllMocks();
      jest.spyOn(React, 'useRef').mockImplementation(((init: any) => ({ current: init })) as any);
      jest.spyOn(React, 'useEffect').mockImplementation(jest.fn());
      jest.spyOn(React, 'useCallback').mockImplementation(((fn: any) => fn) as any);
      let rIdx = 0;
      jest.spyOn(React, 'useState').mockImplementation(((init: any) => {
        const i = rIdx++;
        if (i === 0) return ['482915', jest.fn()];
        return [typeof init === 'function' ? init() : init, jest.fn()];
      }) as any);
      const riderModal = RiderDeliveryVerificationModal({
        visible: true,
        delivery: {
          id: 'del-legacy-1',
          orderNumber: 'AYP-DEL-OLD',
          status: 'IN_TRANSIT',
          fulfillmentType: 'delivery',
          landmarkName: 'Moremi Hall',
          deliveryAddress: 'Room 10',
          deliveryNotes: null,
          guestName: 'Chidi',
          guestPhone: '08011112222',
          assignedRiderId: 'rider-1',
          createdAt: '2026-12-01T12:00:00Z',
          acceptedAt: null,
          preparedAt: null,
          readyAt: null,
          inTransitAt: '2026-12-01T12:20:00Z',
          completedAt: null,
          items: [],
        },
        onClose: jest.fn(),
        onVerified: jest.fn(),
      });
      expect(findByTestId(riderModal, 'rider-verify-submit-btn').props.disabled).toBe(false);
    });
  });
});
