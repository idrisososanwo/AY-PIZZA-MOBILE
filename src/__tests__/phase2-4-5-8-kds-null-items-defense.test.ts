/**
 * Phase 2.4.5.8: KDS Null-Items Defensive Correction Test Suite
 *
 * Verifies:
 * 1. Normal order with multiple valid items preserves its item array and contents.
 * 2. Order with items: null is safely normalized to items: [] at the service boundary.
 * 3. Order with items: undefined is safely normalized to items: [] at the service boundary.
 * 4. Valid item arrays remain strictly unchanged during normalization.
 * 5. All other order fields (id, orderNumber, status, timestamps, notes, total) remain preserved.
 * 6. RPC ingestion (get_kds_orders) normalizes missing/null items into empty arrays.
 * 7. Fallback-query ingestion normalizes missing/null items into empty arrays.
 * 8. KitchenDisplaySystem renders "ITEMS (0)" without throwing for an empty/null-items order.
 * 9. Other orders and KDS lanes remain fully renderable when one or more orders have no items.
 */

import React from 'react';
import { kdsService } from '../domains/kds/kds-service';
import { KdsOrder, KdsOrderItem } from '../domains/kds/kds-types';
import { KitchenDisplaySystem } from '../components/KitchenDisplaySystem';
import { supabase } from '../config/supabase';

// Mock Supabase client
jest.mock('../config/supabase', () => {
  const mockChannel: any = {
    on: jest.fn(),
    subscribe: jest.fn(),
  };
  mockChannel.on.mockReturnValue(mockChannel);
  mockChannel.subscribe.mockImplementation((cb: any) => {
    if (cb) cb('SUBSCRIBED');
    return mockChannel;
  });

  return {
    supabase: {
      auth: {
        getUser: jest.fn(),
        getSession: jest.fn(),
        signOut: jest.fn().mockResolvedValue({ error: null }),
        onAuthStateChange: jest.fn(() => ({
          data: { subscription: { unsubscribe: jest.fn() } },
        })),
      },
      from: jest.fn(),
      rpc: jest.fn(),
      channel: jest.fn(() => mockChannel),
      removeChannel: jest.fn(),
    },
  };
});

describe('Phase 2.4.5.8: KDS Service Null-Items Normalization', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    kdsService.disconnect();
  });

  const validItem1: KdsOrderItem = {
    id: 'item-uuid-1',
    productName: 'Pepperoni Supreme',
    sizeName: 'Large',
    quantity: 2,
    unitBasePrice: 4500,
    itemTotal: 9000,
    halfSecondaryFlavor: null,
    flavors: ['pepperoni', 'cheese'],
    specialInstructions: 'Extra crispy crust',
    customizations: [
      { id: 'cust-1', optionName: 'Extra Cheese', price: 500 },
    ],
  };

  const validItem2: KdsOrderItem = {
    id: 'item-uuid-2',
    productName: 'Chicken Suya Pizza',
    sizeName: 'Medium',
    quantity: 1,
    unitBasePrice: 4000,
    itemTotal: 4000,
    halfSecondaryFlavor: 'BBQ Chicken',
    flavors: ['chicken-suya'],
    specialInstructions: null,
    customizations: [],
  };

  it('1. Preserves normal order with multiple valid items exactly as provided', () => {
    const rawOrder: any = {
      id: 'ord-normal-001',
      orderNumber: 'AYP-20261117-0001',
      status: 'CONFIRMED',
      fulfillmentType: 'delivery',
      subtotal: 13000,
      deliveryFee: 1000,
      total: 14000,
      version: 1,
      refundStatus: 'NOT_APPLICABLE',
      createdAt: '2026-11-17T12:00:00Z',
      updatedAt: '2026-11-17T12:00:00Z',
      items: [validItem1, validItem2],
    };

    (kdsService as any).updateLocalStore([rawOrder]);
    const orders = kdsService.getSortedOrders();

    expect(orders).toHaveLength(1);
    expect(orders[0].items).toHaveLength(2);
    expect(orders[0].items[0]).toEqual(validItem1);
    expect(orders[0].items[1]).toEqual(validItem2);
  });

  it('2. Normalizes order with items: null into a safe empty array items: []', () => {
    const rawOrderWithNullItems: any = {
      id: 'ord-null-items-002',
      orderNumber: 'ORD-SIM-TEST-001',
      status: 'CONFIRMED',
      fulfillmentType: 'pickup',
      subtotal: 3500,
      deliveryFee: 0,
      total: 3500,
      version: 1,
      refundStatus: 'NOT_APPLICABLE',
      createdAt: '2026-11-17T12:01:00Z',
      updatedAt: '2026-11-17T12:01:00Z',
      items: null,
    };

    (kdsService as any).updateLocalStore([rawOrderWithNullItems]);
    const orders = kdsService.getSortedOrders();

    expect(orders).toHaveLength(1);
    expect(Array.isArray(orders[0].items)).toBe(true);
    expect(orders[0].items).toEqual([]);
    expect(orders[0].items.length).toBe(0);
  });

  it('3. Normalizes order with items: undefined into a safe empty array items: []', () => {
    const rawOrderWithUndefinedItems: any = {
      id: 'ord-undef-items-003',
      orderNumber: 'AYP-20261117-0003',
      status: 'CONFIRMED',
      fulfillmentType: 'delivery',
      subtotal: 5000,
      deliveryFee: 500,
      total: 5500,
      version: 1,
      refundStatus: 'NOT_APPLICABLE',
      createdAt: '2026-11-17T12:02:00Z',
      updatedAt: '2026-11-17T12:02:00Z',
      // items omitted
    };

    (kdsService as any).updateLocalStore([rawOrderWithUndefinedItems]);
    const orders = kdsService.getSortedOrders();

    expect(orders).toHaveLength(1);
    expect(Array.isArray(orders[0].items)).toBe(true);
    expect(orders[0].items).toEqual([]);
  });

  it('4. Confirms valid item arrays remain completely unchanged without mutation', () => {
    const originalItems = [validItem1];
    const rawOrder: any = {
      id: 'ord-preserve-004',
      orderNumber: 'AYP-20261117-0004',
      status: 'ACCEPTED',
      fulfillmentType: 'pickup',
      subtotal: 9000,
      deliveryFee: 0,
      total: 9000,
      version: 2,
      refundStatus: 'NOT_APPLICABLE',
      createdAt: '2026-11-17T12:03:00Z',
      updatedAt: '2026-11-17T12:03:00Z',
      items: originalItems,
    };

    (kdsService as any).updateLocalStore([rawOrder]);
    const orders = kdsService.getSortedOrders();

    expect(orders[0].items).toBe(originalItems);
    expect(orders[0].items[0].productName).toBe('Pepperoni Supreme');
    expect(orders[0].items[0].customizations).toHaveLength(1);
  });

  it('5. Preserves all other order fields intact during null-items normalization', () => {
    const rawOrder: any = {
      id: 'ord-fields-check-005',
      orderNumber: 'AYP-FULL-CHECK',
      status: 'ACCEPTED',
      fulfillmentType: 'delivery',
      landmarkName: 'New Hall',
      deliveryAddress: 'Room B204',
      deliveryNotes: 'Leave with porter',
      subtotal: 6000,
      deliveryFee: 500,
      total: 6500,
      guestName: 'Ada Lovelace',
      guestPhone: '08012345678',
      rejectionReason: null,
      staffNotes: 'VIP customer',
      version: 3,
      refundStatus: 'NOT_APPLICABLE',
      createdAt: '2026-11-17T12:04:00Z',
      updatedAt: '2026-11-17T12:04:30Z',
      acceptedAt: '2026-11-17T12:04:15Z',
      preparedAt: null,
      readyAt: null,
      completedAt: null,
      items: null,
    };

    (kdsService as any).updateLocalStore([rawOrder]);
    const order = kdsService.getSortedOrders()[0];

    expect(order.id).toBe('ord-fields-check-005');
    expect(order.orderNumber).toBe('AYP-FULL-CHECK');
    expect(order.status).toBe('ACCEPTED');
    expect(order.fulfillmentType).toBe('delivery');
    expect(order.landmarkName).toBe('New Hall');
    expect(order.deliveryAddress).toBe('Room B204');
    expect(order.deliveryNotes).toBe('Leave with porter');
    expect(order.subtotal).toBe(6000);
    expect(order.deliveryFee).toBe(500);
    expect(order.total).toBe(6500);
    expect(order.guestName).toBe('Ada Lovelace');
    expect(order.guestPhone).toBe('08012345678');
    expect(order.staffNotes).toBe('VIP customer');
    expect(order.acceptedAt).toBe('2026-11-17T12:04:15Z');
    expect(order.items).toEqual([]);
  });

  it('6. Ingests RPC get_kds_orders results and normalizes missing items across all orders', async () => {
    const mockRpcOrders = [
      {
        id: 'ord-rpc-1',
        orderNumber: 'AYP-RPC-001',
        status: 'CONFIRMED',
        fulfillmentType: 'pickup',
        subtotal: 3500,
        deliveryFee: 0,
        total: 3500,
        createdAt: '2026-11-17T12:05:00Z',
        updatedAt: '2026-11-17T12:05:00Z',
        items: null, // PostgreSQL jsonb_agg produced null due to 0 items
      },
      {
        id: 'ord-rpc-2',
        orderNumber: 'AYP-RPC-002',
        status: 'CONFIRMED',
        fulfillmentType: 'delivery',
        subtotal: 5000,
        deliveryFee: 500,
        total: 5500,
        createdAt: '2026-11-17T12:05:30Z',
        updatedAt: '2026-11-17T12:05:30Z',
        items: [validItem1],
      },
    ];

    (supabase.rpc as jest.Mock).mockResolvedValueOnce({
      data: mockRpcOrders,
      error: null,
    });

    const orders = await kdsService.fetchActiveOrders();

    expect(orders).toHaveLength(2);
    expect(orders[0].id).toBe('ord-rpc-1');
    expect(orders[0].items).toEqual([]);
    expect(orders[1].id).toBe('ord-rpc-2');
    expect(orders[1].items).toHaveLength(1);
    expect(orders[1].items[0].productName).toBe('Pepperoni Supreme');
  });

  it('7. Ingests fallback table query results and normalizes missing items across all orders', async () => {
    // 1. Force RPC to fail so fallback table query executes
    (supabase.rpc as jest.Mock).mockResolvedValueOnce({
      data: null,
      error: { message: 'function get_kds_orders does not exist' },
    });

    // 2. Mock table query response where order_items joined is null
    const mockTableRows = [
      {
        id: 'ord-table-fallback-1',
        order_number: 'AYP-TBL-001',
        status: 'CONFIRMED',
        fulfillment_type: 'pickup',
        subtotal: 4500,
        delivery_fee: 0,
        total: 4500,
        created_at: '2026-11-17T12:06:00Z',
        updated_at: '2026-11-17T12:06:00Z',
        order_items: null, // Joined relation returned null
      },
    ];

    const mockSelect = jest.fn().mockReturnValue({
      in: jest.fn().mockReturnValue({
        order: jest.fn().mockResolvedValue({
          data: mockTableRows,
          error: null,
        }),
      }),
    });

    (supabase.from as jest.Mock).mockReturnValue({
      select: mockSelect,
    });

    const orders = await kdsService.fetchActiveOrders();

    expect(orders).toHaveLength(1);
    expect(orders[0].id).toBe('ord-table-fallback-1');
    expect(Array.isArray(orders[0].items)).toBe(true);
    expect(orders[0].items).toEqual([]);
  });
});

describe('Phase 2.4.5.8: KitchenDisplaySystem Component Rendering Resilience', () => {
  let stateStore: any[] = [];
  let stateIndex = 0;

  beforeEach(() => {
    jest.clearAllMocks();
    stateStore = [];
    stateIndex = 0;

    // React hooks simulation for functional component testing
    jest.spyOn(React, 'useState').mockImplementation(((initial: any) => {
      const idx = stateIndex++;
      if (stateStore[idx] === undefined) {
        stateStore[idx] = typeof initial === 'function' ? initial() : initial;
      }
      const setter = jest.fn((val: any) => {
        stateStore[idx] = typeof val === 'function' ? val(stateStore[idx]) : val;
      });
      return [stateStore[idx], setter];
    }) as any);

    jest.spyOn(React, 'useRef').mockImplementation(((initial: any) => ({
      current: initial,
    })) as any);

    jest.spyOn(React, 'useCallback').mockImplementation(((fn: any) => fn) as any);
    jest.spyOn(React, 'useMemo').mockImplementation(((fn: any) => fn()) as any);
    jest.spyOn(React, 'useEffect').mockImplementation(() => {});
  });

  const findTextNodes = (element: any): string[] => {
    const texts: string[] = [];
    const traverse = (node: any) => {
      if (node === null || node === undefined || node === false) return;
      if (typeof node === 'string' || typeof node === 'number') {
        texts.push(String(node));
        return;
      }
      if (Array.isArray(node)) {
        node.forEach(traverse);
        return;
      }
      if (node.props) {
        if (node.props.children) {
          traverse(node.props.children);
        }
      }
    };
    traverse(element);
    return texts;
  };

  it('8. Renders "ITEMS (0)" without crashing when an order with items: null is in the active lane', () => {
    const rawOrderWithNullItems: any = {
      id: 'ord-sim-001',
      orderNumber: 'ORD-SIM-TEST-001',
      status: 'CONFIRMED',
      fulfillmentType: 'pickup',
      subtotal: 3500,
      deliveryFee: 0,
      total: 3500,
      guestName: 'Campus Tester',
      createdAt: '2026-11-17T12:00:00Z',
      updatedAt: '2026-11-17T12:00:00Z',
      items: null, // Explicitly null to test component-level defensive fallback
    };

    // Pre-seed state:
    // state[0] = orders (array of KdsOrder)
    // state[2] = isLoading (false, so orders are displayed)
    // state[3] = activeLane ('incoming', which matches 'CONFIRMED')
    stateStore[0] = [rawOrderWithNullItems];
    stateStore[2] = false;
    stateStore[3] = 'incoming';

    // Must execute without throwing TypeError: Cannot read property 'length' of null
    let element: any;
    expect(() => {
      element = KitchenDisplaySystem({ currentRole: 'kitchen' });
    }).not.toThrow();

    expect(element).toBeDefined();

    // Verify "ITEMS (0)" is rendered in the tree
    const allTexts = findTextNodes(element);
    const combinedText = allTexts.join('');
    expect(combinedText.includes('ITEMS (0)')).toBe(true);

    // Verify order header is rendered properly
    expect(combinedText.includes('ORD-SIM-TEST-001')).toBe(true);
  });

  it('9. Other orders and KDS lanes remain fully renderable when one order has no items', () => {
    const emptyOrder: any = {
      id: 'ord-empty-001',
      orderNumber: 'ORD-EMPTY-001',
      status: 'CONFIRMED',
      fulfillmentType: 'pickup',
      subtotal: 3000,
      deliveryFee: 0,
      total: 3000,
      guestName: 'First Customer',
      createdAt: '2026-11-17T12:00:00Z',
      updatedAt: '2026-11-17T12:00:00Z',
      items: null,
    };

    const populatedOrder: any = {
      id: 'ord-populated-002',
      orderNumber: 'ORD-POP-002',
      status: 'CONFIRMED',
      fulfillmentType: 'delivery',
      subtotal: 9000,
      deliveryFee: 1000,
      total: 10000,
      guestName: 'Second Customer',
      createdAt: '2026-11-17T12:01:00Z',
      updatedAt: '2026-11-17T12:01:00Z',
      items: [
        {
          id: 'item-1',
          productName: 'BBQ Chicken Pizza',
          sizeName: 'Large',
          quantity: 2,
          unitBasePrice: 4500,
          itemTotal: 9000,
          customizations: [],
        },
      ],
    };

    // Pre-seed state with both orders
    stateStore[0] = [emptyOrder, populatedOrder];
    stateStore[2] = false;
    stateStore[3] = 'incoming';

    let element: any;
    expect(() => {
      element = KitchenDisplaySystem({ currentRole: 'kitchen' });
    }).not.toThrow();

    const allTexts = findTextNodes(element);
    const combinedText = allTexts.join('');

    // Both orders are rendered in the incoming lane
    expect(combinedText.includes('ORD-EMPTY-001')).toBe(true);
    expect(combinedText.includes('ITEMS (0)')).toBe(true);
    expect(combinedText.includes('ORD-POP-002')).toBe(true);
    expect(combinedText.includes('ITEMS (1)')).toBe(true);
    expect(combinedText.includes('BBQ Chicken Pizza')).toBe(true);
  });
});
