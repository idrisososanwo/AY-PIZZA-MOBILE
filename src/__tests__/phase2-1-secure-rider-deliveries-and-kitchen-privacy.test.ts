/**
 * Phase 2.1 / 2.1.1: Secure Rider Access & Kitchen Customer-Privacy Corrections
 * Unit, Migration Contract & Security Verification Test Suite
 */

import { maskPhoneNumber } from '../utils/privacy';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path');
declare const __dirname: string;

describe('Phase 2.1.1: Rider RPC Security Hardening & KDS Privacy Verification', () => {
  const migrationPath = path.resolve(
    __dirname,
    '../../supabase/migrations/20261112000001_phase2_1_secure_rider_deliveries.sql'
  );
  const kdsSourcePath = path.resolve(__dirname, '../components/KitchenDisplaySystem.tsx');

  let migrationSql = '';
  let kdsSource = '';

  beforeAll(() => {
    migrationSql = fs.readFileSync(migrationPath, 'utf8');
    kdsSource = fs.readFileSync(kdsSourcePath, 'utf8');
  });

  // ===========================================================================
  // 1. MIGRATION CONTRACT & SECURITY PROPERTIES (Source Inspection)
  // ===========================================================================
  describe('1. Database Migration & RPC Security Contract', () => {
    it('creates public.get_rider_deliveries with SECURITY DEFINER and restricted search_path', () => {
      expect(migrationSql).toContain('CREATE OR REPLACE FUNCTION public.get_rider_deliveries');
      expect(migrationSql).toContain('SECURITY DEFINER');
      expect(migrationSql).toContain("SET search_path = ''");
    });

    it('requires a non-null auth.uid() on every invocation without service_role bypass', () => {
      expect(migrationSql).toContain('v_caller_id := auth.uid()');
      expect(migrationSql).toContain("'UNAUTHENTICATED'");
      expect(migrationSql).toContain('IF v_caller_id IS NULL THEN');
      // Must NOT allow service_role to bypass auth.uid()
      expect(migrationSql).not.toContain('IF v_caller_id IS NULL AND NOT v_is_service_role');
    });

    it('verifies that the caller possesses the rider role without exception', () => {
      expect(migrationSql).toMatch(/SELECT role INTO v_caller_role\s+FROM public\.profiles\s+WHERE id = v_caller_id/);
      expect(migrationSql).toContain("v_caller_role != 'rider'");
      expect(migrationSql).toContain("'FORBIDDEN'");
    });

    it('validates p_statuses against a server-side allowlist and rejects invalid or NULL statuses', () => {
      expect(migrationSql).toContain("v_status_item IS NULL OR v_status_item NOT IN ('READY_FOR_PICKUP', 'IN_TRANSIT', 'DELIVERED')");
      expect(migrationSql).toContain("'INVALID_STATUS'");
    });

    it('strictly enforces ownership: assigned_rider_id = v_caller_id without external rider ID parameter', () => {
      const signatureMatch = migrationSql.match(/FUNCTION public\.get_rider_deliveries\(([^)]*)\)/);
      expect(signatureMatch).not.toBeNull();
      const params = signatureMatch![1];
      expect(params).not.toContain('p_rider_id');

      expect(migrationSql).toContain('o.assigned_rider_id = v_caller_id');
    });

    it('excludes pickup orders and enforces fulfillment_type = delivery', () => {
      expect(migrationSql).toContain("o.fulfillment_type = 'delivery'");
    });

    it('omits financial totals and staff notes from returned json payload', () => {
      // Must NOT include subtotal, delivery_fee, total, staff_notes in returned JSON object
      expect(migrationSql).not.toMatch(/'subtotal',\s*o\.subtotal/);
      expect(migrationSql).not.toMatch(/'deliveryFee',\s*o\.delivery_fee/);
      expect(migrationSql).not.toMatch(/'total',\s*o\.total/);
      expect(migrationSql).not.toMatch(/'staffNotes',\s*o\.staff_notes/);
      expect(migrationSql).not.toMatch(/'unitBasePrice'/);
      expect(migrationSql).not.toMatch(/'itemTotal'/);
    });

    it('revokes execution from PUBLIC, anon, and service_role; grants ONLY to authenticated', () => {
      expect(migrationSql).toContain('REVOKE ALL ON FUNCTION public.get_rider_deliveries(public.order_status[]) FROM PUBLIC, anon, service_role;');
      expect(migrationSql).toContain('GRANT EXECUTE ON FUNCTION public.get_rider_deliveries(public.order_status[]) TO authenticated;');
      expect(migrationSql).not.toContain('TO authenticated, service_role;');
    });

    it('does not broaden is_staff_or_admin or grant broad RLS on orders', () => {
      expect(migrationSql).not.toContain('is_staff_or_admin');
      expect(migrationSql).not.toContain('CREATE POLICY');
      expect(migrationSql).not.toContain('ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY');
    });
  });

  // ===========================================================================
  // 2. SIMULATED RPC LOGIC & ROLE-BASED ACCESS CONTROL
  // ===========================================================================
  describe('2. Simulated RPC Logic & Security Enforcement', () => {
    interface MockProfile {
      id: string;
      role: string;
    }

    interface MockOrderItem {
      id: string;
      productName: string;
      sizeName: string | null;
      quantity: number;
      unitBasePrice?: number;
      itemTotal?: number;
      halfSecondaryFlavor?: string | null;
      flavors?: string[] | null;
      specialInstructions?: string | null;
      customizations?: { id: string; optionName: string; price?: number }[];
    }

    interface MockOrder {
      id: string;
      orderNumber: string;
      fulfillmentType: string;
      status: string;
      assignedRiderId: string | null;
      landmarkName: string;
      deliveryAddress: string;
      deliveryNotes?: string | null;
      guestName: string;
      guestPhone: string;
      subtotal?: number;
      deliveryFee?: number;
      total?: number;
      staffNotes?: string | null;
      items: MockOrderItem[];
    }

    const profiles: MockProfile[] = [
      { id: 'rider-uuid-1', role: 'rider' },
      { id: 'rider-uuid-2', role: 'rider' },
      { id: 'kitchen-uuid-1', role: 'kitchen' },
      { id: 'customer-uuid-1', role: 'customer' },
      { id: 'admin-uuid-1', role: 'admin' },
    ];

    const orders: MockOrder[] = [
      {
        id: 'ord-del-1',
        orderNumber: 'AY-101',
        fulfillmentType: 'delivery',
        status: 'READY_FOR_PICKUP',
        assignedRiderId: 'rider-uuid-1',
        landmarkName: 'New Hall',
        deliveryAddress: 'Room B12, Block C',
        deliveryNotes: 'Call at the gate',
        guestName: 'Chioma Adebayo',
        guestPhone: '08012345678',
        subtotal: 10000,
        deliveryFee: 500,
        total: 10500,
        staffNotes: 'VIP Customer; ensure pizza is extra hot',
        items: [
          {
            id: 'item-1',
            productName: 'Pepperoni Supreme',
            sizeName: 'Large',
            quantity: 1,
            unitBasePrice: 8500,
            itemTotal: 9200,
            customizations: [{ id: 'cust-1', optionName: 'Extra Cheese', price: 700 }],
          },
        ],
      },
      {
        id: 'ord-del-2',
        orderNumber: 'AY-102',
        fulfillmentType: 'delivery',
        status: 'IN_TRANSIT',
        assignedRiderId: 'rider-uuid-1',
        landmarkName: 'King Jaja Hall',
        deliveryAddress: 'Main Entrance',
        guestName: 'Babatunde Fashola',
        guestPhone: '08123456789',
        subtotal: 5000,
        deliveryFee: 500,
        total: 5500,
        staffNotes: 'Double packaging',
        items: [
          {
            id: 'item-2',
            productName: 'Chicken Suya Pizza',
            sizeName: 'Medium',
            quantity: 1,
            unitBasePrice: 5000,
            itemTotal: 5000,
          },
        ],
      },
      {
        id: 'ord-del-other-rider',
        orderNumber: 'AY-103',
        fulfillmentType: 'delivery',
        status: 'IN_TRANSIT',
        assignedRiderId: 'rider-uuid-2',
        landmarkName: 'Moremi Hall',
        deliveryAddress: 'Gate 2',
        guestName: 'Emeka Okafor',
        guestPhone: '09011112222',
        items: [],
      },
      {
        id: 'ord-pickup',
        orderNumber: 'AY-104',
        fulfillmentType: 'pickup',
        status: 'READY_FOR_PICKUP',
        assignedRiderId: 'rider-uuid-1',
        landmarkName: 'AY Stand',
        deliveryAddress: 'Counter',
        guestName: 'Kofo Williams',
        guestPhone: '08099998888',
        items: [],
      },
      {
        id: 'ord-unassigned',
        orderNumber: 'AY-105',
        fulfillmentType: 'delivery',
        status: 'READY_FOR_PICKUP',
        assignedRiderId: null,
        landmarkName: 'Faculty of Arts',
        deliveryAddress: 'Dean Office',
        guestName: 'Titi Shonowo',
        guestPhone: '07033334444',
        items: [],
      },
    ];

    const PERMITTED_STATUSES = ['READY_FOR_PICKUP', 'IN_TRANSIT', 'DELIVERED'];

    // Reference implementation mirroring hardened SQL logic
    function simulateHardenedGetRiderDeliveries(
      callerId: string | null,
      statuses: string[] | null = null
    ): {
      success: boolean;
      code?: string;
      message?: string;
      riderId?: string | null;
      count?: number;
      deliveries?: any[];
    } {
      if (!callerId) {
        return { success: false, code: 'UNAUTHENTICATED', message: 'Authentication required for rider delivery access.' };
      }

      const callerProfile = profiles.find((p) => p.id === callerId);
      if (!callerProfile || callerProfile.role !== 'rider') {
        return { success: false, code: 'FORBIDDEN', message: 'Access denied. Caller is not registered as a delivery rider.' };
      }

      const targetStatuses = statuses && statuses.length > 0 ? statuses : PERMITTED_STATUSES;

      for (const s of targetStatuses) {
        if (!s || !PERMITTED_STATUSES.includes(s)) {
          return {
            success: false,
            code: 'INVALID_STATUS',
            message: 'Requested statuses contain values not permitted for delivery riders. Permitted: READY_FOR_PICKUP, IN_TRANSIT, DELIVERED.',
          };
        }
      }

      const filteredOrders = orders.filter((o) => {
        return (
          o.fulfillmentType === 'delivery' &&
          o.assignedRiderId === callerId &&
          targetStatuses.includes(o.status)
        );
      });

      // Map to strictly scoped rider fields (no financials, no staff notes)
      const sanitizedDeliveries = filteredOrders.map((o) => ({
        id: o.id,
        orderNumber: o.orderNumber,
        status: o.status,
        fulfillmentType: o.fulfillmentType,
        landmarkName: o.landmarkName,
        deliveryAddress: o.deliveryAddress,
        deliveryNotes: o.deliveryNotes ?? null,
        guestName: o.guestName,
        guestPhone: o.guestPhone,
        assignedRiderId: o.assignedRiderId,
        items: o.items.map((i) => ({
          id: i.id,
          productName: i.productName,
          sizeName: i.sizeName,
          quantity: i.quantity,
          halfSecondaryFlavor: i.halfSecondaryFlavor ?? null,
          flavors: i.flavors ?? null,
          specialInstructions: i.specialInstructions ?? null,
          customizations: (i.customizations || []).map((c) => ({
            id: c.id,
            optionName: c.optionName,
          })),
        })),
      }));

      return {
        success: true,
        riderId: callerId,
        count: sanitizedDeliveries.length,
        deliveries: sanitizedDeliveries,
      };
    }

    it('rejects unauthenticated callers', () => {
      const res = simulateHardenedGetRiderDeliveries(null);
      expect(res.success).toBe(false);
      expect(res.code).toBe('UNAUTHENTICATED');
    });

    it('rejects non-rider callers (kitchen, customer, admin)', () => {
      expect(simulateHardenedGetRiderDeliveries('kitchen-uuid-1').code).toBe('FORBIDDEN');
      expect(simulateHardenedGetRiderDeliveries('customer-uuid-1').code).toBe('FORBIDDEN');
      expect(simulateHardenedGetRiderDeliveries('admin-uuid-1').code).toBe('FORBIDDEN');
    });

    it('rejects invalid or disallowed statuses (DRAFT, CONFIRMED, PREPARING, CANCELLED)', () => {
      const invalidRes1 = simulateHardenedGetRiderDeliveries('rider-uuid-1', ['CONFIRMED']);
      expect(invalidRes1.success).toBe(false);
      expect(invalidRes1.code).toBe('INVALID_STATUS');

      const invalidRes2 = simulateHardenedGetRiderDeliveries('rider-uuid-1', ['PREPARING']);
      expect(invalidRes2.success).toBe(false);
      expect(invalidRes2.code).toBe('INVALID_STATUS');

      const invalidRes3 = simulateHardenedGetRiderDeliveries('rider-uuid-1', ['READY_FOR_PICKUP', 'CANCELLED']);
      expect(invalidRes3.success).toBe(false);
      expect(invalidRes3.code).toBe('INVALID_STATUS');

      const nullStatusRes = simulateHardenedGetRiderDeliveries('rider-uuid-1', ['IN_TRANSIT', null as any]);
      expect(nullStatusRes.success).toBe(false);
      expect(nullStatusRes.code).toBe('INVALID_STATUS');
    });

    it('accepts only approved statuses (READY_FOR_PICKUP, IN_TRANSIT, DELIVERED)', () => {
      const res = simulateHardenedGetRiderDeliveries('rider-uuid-1', ['IN_TRANSIT']);
      expect(res.success).toBe(true);
      expect(res.count).toBe(1);
      expect(res.deliveries![0].id).toBe('ord-del-2');
    });

    it('returns only orders assigned to the authenticated rider', () => {
      const res = simulateHardenedGetRiderDeliveries('rider-uuid-1');
      expect(res.success).toBe(true);
      expect(res.count).toBe(2);
      expect(res.deliveries!.map((d) => d.id)).toEqual(['ord-del-1', 'ord-del-2']);
      expect(res.deliveries!.some((d) => d.id === 'ord-del-other-rider')).toBe(false);
    });

    it('excludes pickup orders and unassigned orders', () => {
      const res = simulateHardenedGetRiderDeliveries('rider-uuid-1');
      expect(res.deliveries!.some((d) => d.id === 'ord-pickup')).toBe(false);
      expect(res.deliveries!.some((d) => d.id === 'ord-unassigned')).toBe(false);
    });

    it('strictly does not return financial totals or internal staff notes in rider payload', () => {
      const res = simulateHardenedGetRiderDeliveries('rider-uuid-1');
      const delivery = res.deliveries![0];

      // Financials must be omitted
      expect(delivery.subtotal).toBeUndefined();
      expect(delivery.deliveryFee).toBeUndefined();
      expect(delivery.total).toBeUndefined();

      // Staff notes must be omitted
      expect(delivery.staffNotes).toBeUndefined();

      // Item-level unit prices and total prices must be omitted
      expect(delivery.items[0].unitBasePrice).toBeUndefined();
      expect(delivery.items[0].itemTotal).toBeUndefined();
      if (delivery.items[0].customizations.length > 0) {
        expect(delivery.items[0].customizations[0].price).toBeUndefined();
      }

      // Essential delivery fields must be present
      expect(delivery.landmarkName).toBe('New Hall');
      expect(delivery.deliveryAddress).toBe('Room B12, Block C');
      expect(delivery.deliveryNotes).toBe('Call at the gate');
      expect(delivery.guestName).toBe('Chioma Adebayo');
      expect(delivery.guestPhone).toBe('08012345678');
    });
  });

  // ===========================================================================
  // 3. KITCHEN CUSTOMER PRIVACY & PHONE NUMBER MASKING
  // ===========================================================================
  describe('3. Customer Phone Number Masking Utility', () => {
    it('masks standard Nigerian 11-digit local phone numbers', () => {
      expect(maskPhoneNumber('08012345678')).toBe('080****5678');
      expect(maskPhoneNumber('08187654321')).toBe('081****4321');
      expect(maskPhoneNumber('09098765432')).toBe('090****5432');
      expect(maskPhoneNumber('07033334444')).toBe('070****4444');
    });

    it('masks Nigerian international format (+234...) numbers', () => {
      expect(maskPhoneNumber('+2348012345678')).toBe('+234 80****5678');
      expect(maskPhoneNumber('+234 812 345 6789')).toBe('+234 81****6789');
      expect(maskPhoneNumber('2348098765432')).toBe('+234 80****5432');
    });

    it('masks generic 10-digit phone numbers', () => {
      expect(maskPhoneNumber('0801234567')).toBe('080***4567');
    });

    it('handles short or malformed phone numbers safely without crashing', () => {
      expect(maskPhoneNumber('12345')).toBe('1***5');
      expect(maskPhoneNumber('12')).toBe('1***2');
      expect(maskPhoneNumber('9')).toBe('9***9');
    });

    it('handles null, undefined, empty, and whitespace strings safely', () => {
      expect(maskPhoneNumber(null)).toBe('');
      expect(maskPhoneNumber(undefined)).toBe('');
      expect(maskPhoneNumber('')).toBe('');
      expect(maskPhoneNumber('   ')).toBe('');
    });
  });

  // ===========================================================================
  // 4. KDS INTEGRATION & PRIVACY VERIFICATION (Source Inspection)
  // ===========================================================================
  describe('4. Kitchen Display System Integration & Privacy Verification', () => {
    it('imports maskPhoneNumber in KitchenDisplaySystem.tsx', () => {
      expect(kdsSource).toMatch(/import\s*\{\s*maskPhoneNumber\s*\}\s*from\s*['"]\.\.\/utils\/privacy['"]/);
    });

    it('applies maskPhoneNumber to guestPhone when rendering customer header in KDS', () => {
      expect(kdsSource).toContain('maskPhoneNumber(order.guestPhone)');
      expect(kdsSource).not.toMatch(/\{order\.guestPhone\s*\?\s*`\(\$\{order\.guestPhone\}\)`\s*:\s*''\}/);
    });

    it('does not expose unmasked customer phone numbers in logs or debug output', () => {
      expect(kdsSource).not.toMatch(/console\.(log|info|warn|error)\(.*guestPhone.*\)/);
    });

    it('preserves order number, customer name, elapsed timer, and item details in KDS cards', () => {
      expect(kdsSource).toContain('order.orderNumber');
      expect(kdsSource).toContain("order.guestName || 'Customer'");
      expect(kdsSource).toContain('styles.timerContainer');
      expect(kdsSource).toContain('order.items');
    });
  });
});
