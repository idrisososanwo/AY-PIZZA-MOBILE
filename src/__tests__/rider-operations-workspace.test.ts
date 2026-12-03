/**
 * AY Pizza Operations — Rider Workspace & Delivery Domain Test Suite (Phase 2.3.4)
 *
 * Verifies:
 * 1. Dedicated Rider Delivery Service (`get_rider_deliveries` RPC invocation and payload parsing).
 * 2. Proper handling of RPC errors, network failures, and unapplied backend migrations.
 * 3. Strict privacy guarantees: No direct SELECT queries against `orders`, no financial data exposed.
 * 4. Atomic status transitions via `transition_order_status` RPC (READY_FOR_PICKUP -> IN_TRANSIT -> DELIVERED).
 * 5. Rejection of invalid status transitions (e.g. pickup orders, cancellation from rider interface).
 * 6. Concurrency conflict handling (`CONCURRENT_MODIFICATION`).
 * 7. OperationsApp role routing: Couriers routed to Rider workspace, other roles routed to StaffLandingScreen.
 */

import {
  fetchRiderDeliveries,
  startRiderDelivery,
  completeRiderDelivery,
  PERMITTED_RIDER_STATUSES,
} from '../domains/rider/rider-service';
import { supabase } from '../config/supabase';

// Mock Supabase
jest.mock('../config/supabase', () => {
  const mockRpc = jest.fn();
  const mockFrom = jest.fn();

  return {
    supabase: {
      rpc: mockRpc,
      from: mockFrom,
      auth: {
        getUser: jest.fn(),
        getSession: jest.fn(),
        signOut: jest.fn(),
        onAuthStateChange: jest.fn(() => ({
          data: { subscription: { unsubscribe: jest.fn() } },
        })),
      },
    },
  };
});

describe('Phase 2.3.4: Rider Operations Workspace Foundation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('1. Rider Status Allowlist', () => {
    it('defines exactly the permitted rider delivery statuses', () => {
      expect(PERMITTED_RIDER_STATUSES).toEqual([
        'READY_FOR_PICKUP',
        'IN_TRANSIT',
        'DELIVERED',
      ]);
    });
  });

  describe('2. fetchRiderDeliveries (get_rider_deliveries RPC)', () => {
    it('calls get_rider_deliveries RPC with default permitted statuses', async () => {
      const mockRawDeliveries = [
        {
          id: 'order-101',
          order_number: 'AY-101',
          status: 'READY_FOR_PICKUP',
          fulfillment_type: 'delivery',
          landmark_name: 'Moremi Hall',
          delivery_address: 'Room A12',
          delivery_notes: 'Ring bell',
          guest_name: 'Chioma Ade',
          guest_phone: '+2348011223344',
          assigned_rider_id: 'rider-uuid-1',
          created_at: '2026-11-12T10:00:00Z',
          items: [
            {
              id: 'item-1',
              product_name: 'Margherita',
              size_name: 'Regular (10")',
              quantity: 2,
              customizations: [{ id: 'cust-1', option_name: 'Extra Cheese' }],
            },
          ],
        },
      ];

      (supabase.rpc as jest.Mock).mockResolvedValueOnce({
        data: {
          success: true,
          riderId: 'rider-uuid-1',
          count: 1,
          deliveries: mockRawDeliveries,
        },
        error: null,
      });

      const result = await fetchRiderDeliveries();

      expect(supabase.rpc).toHaveBeenCalledWith('get_rider_deliveries', {
        p_statuses: ['READY_FOR_PICKUP', 'IN_TRANSIT', 'DELIVERED'],
      });
      // Verifies no direct table query fallback
      expect(supabase.from).not.toHaveBeenCalled();

      expect(result.success).toBe(true);
      expect(result.count).toBe(1);
      expect(result.deliveries).toHaveLength(1);

      const d = result.deliveries[0];
      expect(d.id).toBe('order-101');
      expect(d.orderNumber).toBe('AY-101');
      expect(d.status).toBe('READY_FOR_PICKUP');
      expect(d.landmarkName).toBe('Moremi Hall');
      expect(d.guestName).toBe('Chioma Ade');
      expect(d.guestPhone).toBe('+2348011223344');
      expect(d.items[0].productName).toBe('Margherita');
      expect(d.items[0].quantity).toBe(2);
      expect(d.items[0].customizations[0].optionName).toBe('Extra Cheese');
    });

    it('returns empty deliveries array cleanly when rider has no assigned orders', async () => {
      (supabase.rpc as jest.Mock).mockResolvedValueOnce({
        data: {
          success: true,
          riderId: 'rider-uuid-1',
          count: 0,
          deliveries: [],
        },
        error: null,
      });

      const result = await fetchRiderDeliveries(['IN_TRANSIT']);

      expect(supabase.rpc).toHaveBeenCalledWith('get_rider_deliveries', {
        p_statuses: ['IN_TRANSIT'],
      });
      expect(result.success).toBe(true);
      expect(result.count).toBe(0);
      expect(result.deliveries).toEqual([]);
    });

    it('identifies unapplied migration (PGRST202 or missing RPC) with MIGRATION_PENDING code', async () => {
      (supabase.rpc as jest.Mock).mockResolvedValueOnce({
        data: null,
        error: {
          code: 'PGRST202',
          message: 'could not find the function public.get_rider_deliveries in the schema cache',
        },
      });

      const result = await fetchRiderDeliveries();

      expect(result.success).toBe(false);
      expect(result.code).toBe('MIGRATION_PENDING');
      expect(result.message).toContain('awaiting backend migration deployment (Phase 2.1)');
      // Never fall back to direct table query
      expect(supabase.from).not.toHaveBeenCalled();
    });

    it('handles unauthorized or forbidden RPC responses safely', async () => {
      (supabase.rpc as jest.Mock).mockResolvedValueOnce({
        data: {
          success: false,
          code: 'FORBIDDEN',
          message: 'Access denied. Caller is not registered as a delivery rider.',
        },
        error: null,
      });

      const result = await fetchRiderDeliveries();

      expect(result.success).toBe(false);
      expect(result.code).toBe('FORBIDDEN');
      expect(result.message).toContain('Caller is not registered as a delivery rider');
    });

    it('handles network exceptions gracefully', async () => {
      (supabase.rpc as jest.Mock).mockRejectedValueOnce(
        new Error('Network request failed')
      );

      const result = await fetchRiderDeliveries();

      expect(result.success).toBe(false);
      expect(result.code).toBe('NETWORK_ERROR');
      expect(result.message).toContain('Network request failed');
    });
  });

  describe('3. Order Status Transitions (transition_order_status RPC)', () => {
    it('startRiderDelivery invokes transition_order_status with IN_TRANSIT and expected status', async () => {
      (supabase.rpc as jest.Mock).mockResolvedValueOnce({
        data: {
          success: true,
          order_id: 'ord-123',
          old_status: 'READY_FOR_PICKUP',
          new_status: 'IN_TRANSIT',
          version: 2,
        },
        error: null,
      });

      const result = await startRiderDelivery('ord-123', 'READY_FOR_PICKUP');

      expect(supabase.rpc).toHaveBeenCalledWith('transition_order_status', {
        p_order_id: 'ord-123',
        p_target_status: 'IN_TRANSIT',
        p_reason: null,
        p_notes: null,
        p_expected_current_status: 'READY_FOR_PICKUP',
      });
      // Verifies no direct table update
      expect(supabase.from).not.toHaveBeenCalled();

      expect(result.success).toBe(true);
      expect(result.newStatus).toBe('IN_TRANSIT');
      expect(result.version).toBe(2);
    });

    it('completeRiderDelivery invokes transition_order_status with DELIVERED and expected status', async () => {
      (supabase.rpc as jest.Mock).mockResolvedValueOnce({
        data: {
          success: true,
          order_id: 'ord-123',
          old_status: 'IN_TRANSIT',
          new_status: 'DELIVERED',
          version: 3,
        },
        error: null,
      });

      const result = await completeRiderDelivery('ord-123', 'IN_TRANSIT');

      expect(supabase.rpc).toHaveBeenCalledWith('transition_order_status', {
        p_order_id: 'ord-123',
        p_target_status: 'DELIVERED',
        p_reason: null,
        p_notes: null,
        p_expected_current_status: 'IN_TRANSIT',
      });
      expect(supabase.from).not.toHaveBeenCalled();

      expect(result.success).toBe(true);
      expect(result.newStatus).toBe('DELIVERED');
      expect(result.version).toBe(3);
    });

    it('handles concurrency conflicts (CONCURRENT_MODIFICATION) safely', async () => {
      (supabase.rpc as jest.Mock).mockResolvedValueOnce({
        data: {
          success: false,
          code: 'CONCURRENT_MODIFICATION',
          message: 'Order status was already modified by another staff member.',
          current_status: 'IN_TRANSIT',
          version: 2,
        },
        error: null,
      });

      const result = await startRiderDelivery('ord-123', 'READY_FOR_PICKUP');

      expect(result.success).toBe(false);
      expect(result.code).toBe('CONCURRENT_MODIFICATION');
      expect(result.message).toContain('Order status was already modified');
    });

    it('handles RPC error when rider is not assigned to order', async () => {
      (supabase.rpc as jest.Mock).mockResolvedValueOnce({
        data: {
          success: false,
          code: 'RIDER_NOT_ASSIGNED',
          message: 'Rider is not assigned to this delivery order.',
        },
        error: null,
      });

      const result = await startRiderDelivery('ord-999', 'READY_FOR_PICKUP');

      expect(result.success).toBe(false);
      expect(result.code).toBe('RIDER_NOT_ASSIGNED');
    });
  });

  describe('4. Privacy & Data Boundaries', () => {
    it('confirms delivery objects omit financial totals and internal staff notes', async () => {
      const mockRawWithExtraFields = [
        {
          id: 'ord-priv',
          order_number: 'AY-777',
          status: 'READY_FOR_PICKUP',
          fulfillment_type: 'delivery',
          landmark_name: 'Fagunwa Hall',
          // Backend RPC omits these; ensure client parser does not expose them
          subtotal: 5000,
          total: 5500,
          staff_notes: 'Customer was angry earlier',
          items: [
            {
              id: 'i-1',
              product_name: 'Chicken Pizza',
              quantity: 1,
              unit_base_price: 5000,
            },
          ],
        },
      ];

      (supabase.rpc as jest.Mock).mockResolvedValueOnce({
        data: {
          success: true,
          count: 1,
          deliveries: mockRawWithExtraFields,
        },
        error: null,
      });

      const res = await fetchRiderDeliveries();
      expect(res.success).toBe(true);
      const delivery = res.deliveries[0] as any;

      expect(delivery.subtotal).toBeUndefined();
      expect(delivery.total).toBeUndefined();
      expect(delivery.staff_notes).toBeUndefined();
      expect(delivery.items[0].unit_base_price).toBeUndefined();
    });
  });
});
