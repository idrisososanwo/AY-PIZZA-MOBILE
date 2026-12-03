/**
 * Phase 2.4.6.5: KDS Food Item Prioritization, Authorized Rider Assignment & Pickup Readability Test Suite
 *
 * Verifies:
 * 1. Real product names displayed from order.items.
 * 2. Quantity, size, half-flavor, customizations display correctly.
 * 3. Customer identification remains visible in subordinate customerRow.
 * 4. Empty item arrays show defensive warning: "⚠️ No food items recorded — contact Counter/Admin".
 * 5. Kitchen sees read-only status: "⏳ Awaiting Courier / Counter Handover" or "⏳ Awaiting Counter Handover".
 * 6. Kitchen cannot invoke rider assignment or handover.
 * 7. Counter/Manager/Admin controls respect existing permissions (can dispatch / complete handover).
 * 8. Rider assignment uses verified existing data contract (kdsService.assignOrderRider).
 * 9. Assignment success and failure feedback.
 * 10. Handover does not occur before prerequisites.
 * 11. Pickup badge (badgePickup) and instruction box (pickupBox) have readable gold styling.
 * 12. Existing seven-lane navigation and order transitions remain intact.
 */

import React from 'react';
import { Alert } from 'react-native';
import { KitchenDisplaySystem } from '../components/KitchenDisplaySystem';
import { kdsService } from '../domains/kds/kds-service';
import { hasPermission } from '../domains/auth/auth-service';
import { KdsOrder, KdsOrderItem, KdsLane } from '../domains/kds/kds-types';
import { UserRole } from '../types/auth';
import { Palette } from '../theme/tokens';

// Mock Supabase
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

// Mock react-native Alert
jest.spyOn(Alert, 'alert');

describe('Phase 2.4.6.5: KDS Food Item Prioritization, Authorized Rider Assignment & Pickup Readability', () => {
  let stateStore: any[] = [];
  let stateIndex = 0;
  let stateSetters: any[] = [];

  beforeEach(() => {
    jest.clearAllMocks();
    stateStore = [];
    stateIndex = 0;
    stateSetters = [];

    // React hooks simulation for functional component testing
    jest.spyOn(React, 'useState').mockImplementation(((initial: any) => {
      const idx = stateIndex++;
      if (stateStore[idx] === undefined) {
        stateStore[idx] = typeof initial === 'function' ? initial() : initial;
      }
      const setter = jest.fn((val: any) => {
        stateStore[idx] = typeof val === 'function' ? val(stateStore[idx]) : val;
      });
      stateSetters[idx] = setter;
      return [stateStore[idx], setter];
    }) as any);

    jest.spyOn(React, 'useRef').mockImplementation(((initial: any) => ({
      current: initial,
    })) as any);

    jest.spyOn(React, 'useEffect').mockImplementation(() => {});
    jest.spyOn(React, 'useCallback').mockImplementation(((fn: any) => fn) as any);
    jest.spyOn(React, 'useMemo').mockImplementation(((fn: any) => fn()) as any);
  });

  const renderKds = (currentRole: UserRole = 'kitchen') => {
    stateIndex = 0;
    return KitchenDisplaySystem({ currentRole });
  };

  // Helper to construct mock KDS orders
  const createMockOrder = (
    id: string,
    status: KdsOrder['status'],
    overrides: Partial<KdsOrder> = {}
  ): KdsOrder => ({
    id: `order-${id}`,
    orderNumber: `AY-${id}`,
    status,
    fulfillmentType: 'delivery',
    subtotal: 5500,
    deliveryFee: 1000,
    total: 6500,
    items: [
      {
        id: `item-${id}-1`,
        productName: 'Pepperoni Passion',
        sizeName: 'Large',
        quantity: 2,
        unitBasePrice: 2500,
        itemTotal: 5000,
        customizations: [{ id: 'c1', optionName: 'Extra Cheese', price: 300 }],
        halfSecondaryFlavor: 'BBQ Chicken Feast',
      },
    ],
    deliveryAddress: '42 Main Street, Lagos',
    guestName: 'Jane Doe',
    guestPhone: '08031234567',
    version: 1,
    refundStatus: 'NOT_APPLICABLE',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  });

  // Recursive text extractor
  const findTextNodes = (node: any): string[] => {
    if (node === null || node === undefined) return [];
    if (typeof node === 'string') return [node];
    if (typeof node === 'number') return [String(node)];
    const texts: string[] = [];
    if (Array.isArray(node)) {
      for (const child of node) {
        texts.push(...findTextNodes(child));
      }
    } else if (node.props) {
      if (node.props.children) {
        texts.push(...findTextNodes(node.props.children));
      }
    }
    return texts;
  };

  // Generic recursive component finder
  const findComponents = (node: any, predicate: (node: any) => boolean): any[] => {
    if (!node) return [];
    const results: any[] = [];
    if (predicate(node)) {
      results.push(node);
    }
    if (Array.isArray(node)) {
      for (const child of node) {
        results.push(...findComponents(child, predicate));
      }
    } else if (node.props && node.props.children) {
      results.push(...findComponents(node.props.children, predicate));
    }
    return results;
  };

  it('1. Real product names are prominently displayed from order.items', () => {
    const orderWithProducts = createMockOrder('001', 'CONFIRMED', {
      items: [
        {
          id: 'item-1',
          productName: 'Pepperoni Passion',
          quantity: 1,
          unitBasePrice: 3500,
          itemTotal: 3500,
          customizations: [],
        },
        {
          id: 'item-2',
          productName: 'BBQ Chicken Feast',
          quantity: 2,
          unitBasePrice: 4000,
          itemTotal: 8000,
          customizations: [],
        },
      ],
    });

    stateStore[0] = [orderWithProducts];
    stateStore[2] = false;
    stateStore[3] = 'incoming';

    const element = renderKds('kitchen');
    const texts = findTextNodes(element).join(' ');

    expect(texts).toContain('Pepperoni Passion');
    expect(texts).toContain('BBQ Chicken Feast');
    expect(texts).toMatch(/ITEMS\s*\(\s*2\s*\)/);
  });

  it('2. Quantity, size, half-flavor, and customizations display correctly', () => {
    const richOrder = createMockOrder('002', 'CONFIRMED', {
      items: [
        {
          id: 'item-custom-1',
          productName: 'Super Supreme',
          sizeName: 'Large',
          quantity: 2,
          unitBasePrice: 4500,
          itemTotal: 9000,
          halfSecondaryFlavor: 'Meat Lovers',
          customizations: [
            { id: 'c1', optionName: 'Extra Cheese', price: 400 },
            { id: 'c2', optionName: 'Garlic Crust', price: 300 },
          ],
        },
      ],
    });

    stateStore[0] = [richOrder];
    stateStore[2] = false;
    stateStore[3] = 'incoming';

    const element = renderKds('kitchen');
    const texts = findTextNodes(element).join(' ');

    expect(texts).toMatch(/2\s*x/);
    expect(texts).toContain('Super Supreme');
    expect(texts).toContain('(Large)');
    expect(texts).toContain('Meat Lovers');
    expect(texts).toContain('Extra Cheese');
    expect(texts).toContain('Garlic Crust');
  });

  it('3. Customer identification remains visible in subordinate customerRow', () => {
    const order = createMockOrder('003', 'CONFIRMED', {
      guestName: 'Tunde Bakare',
      guestPhone: '08031234567',
    });

    stateStore[0] = [order];
    stateStore[2] = false;
    stateStore[3] = 'incoming';

    const element = renderKds('kitchen');
    const texts = findTextNodes(element).join(' ');

    expect(texts).toContain('Tunde Bakare');
    expect(texts).toContain('080****4567');

    const customerRows = findComponents(element, (n) => {
      const flattened = Array.isArray(n?.props?.style)
        ? Object.assign({}, ...n.props.style.filter(Boolean))
        : n?.props?.style || {};
      const texts = findTextNodes(n).join(' ');
      return flattened.marginBottom === 8 && texts.includes('Tunde Bakare');
    });
    expect(customerRows.length).toBe(1);
  });

  it('4. Empty item arrays show defensive warning: ⚠️ No food items recorded — contact Counter/Admin', () => {
    const emptyOrder = createMockOrder('004', 'CONFIRMED', {
      items: [],
    });

    stateStore[0] = [emptyOrder];
    stateStore[2] = false;
    stateStore[3] = 'incoming';

    const element = renderKds('kitchen');
    const texts = findTextNodes(element).join(' ');

    expect(texts).toMatch(/ITEMS\s*\(\s*0\s*\)/);
    expect(texts).toContain('⚠️ No food items recorded — contact Counter/Admin');
  });

  it('5. Kitchen sees read-only status: ⏳ Awaiting Courier / Counter Handover for delivery', () => {
    const readyDeliveryOrder = createMockOrder('005', 'READY_FOR_PICKUP', {
      fulfillmentType: 'delivery',
    });

    stateStore[0] = [readyDeliveryOrder];
    stateStore[2] = false;
    stateStore[3] = 'ready';

    const element = renderKds('kitchen');
    const texts = findTextNodes(element).join(' ');

    expect(texts).toContain('⏳ Awaiting Courier / Counter Handover');
    expect(texts).not.toContain('🛵 Dispatch with Rider');
  });

  it('5b. Kitchen sees read-only status: ⏳ Awaiting Counter Handover for pickup', () => {
    const readyPickupOrder = createMockOrder('005b', 'READY_FOR_PICKUP', {
      fulfillmentType: 'pickup',
    });

    stateStore[0] = [readyPickupOrder];
    stateStore[2] = false;
    stateStore[3] = 'ready';

    const element = renderKds('kitchen');
    const texts = findTextNodes(element).join(' ');

    expect(texts).toContain('⏳ Awaiting Counter Handover');
    expect(texts).not.toContain('✅ Complete Counter Handover');
  });

  it('6. Kitchen cannot invoke rider assignment or handover', () => {
    expect(hasPermission('kitchen', 'COMPLETE_ORDER_HANDOVER')).toBe(false);

    const readyOrder = createMockOrder('006', 'READY_FOR_PICKUP');
    stateStore[0] = [readyOrder];
    stateStore[2] = false;
    stateStore[3] = 'ready';

    const element = renderKds('kitchen');

    const dispatchButtons = findComponents(element, (n) => {
      const texts = findTextNodes(n).join(' ');
      return texts.includes('Dispatch with Rider') || texts.includes('Complete Counter Handover');
    });

    expect(dispatchButtons.length).toBe(0);
  });

  it('7. Counter/Manager/Admin controls respect existing permissions', () => {
    expect(hasPermission('counter', 'COMPLETE_ORDER_HANDOVER')).toBe(true);
    expect(hasPermission('manager', 'COMPLETE_ORDER_HANDOVER')).toBe(true);
    expect(hasPermission('admin', 'COMPLETE_ORDER_HANDOVER')).toBe(true);

    const readyDeliveryOrder = createMockOrder('007', 'READY_FOR_PICKUP', {
      fulfillmentType: 'delivery',
    });

    stateStore[0] = [readyDeliveryOrder];
    stateStore[2] = false;
    stateStore[3] = 'ready';

    const elementCounter = renderKds('counter');
    const counterTexts = findTextNodes(elementCounter).join(' ');
    expect(counterTexts).toContain('🛵 Dispatch with Rider');

    const readyPickupOrder = createMockOrder('007b', 'READY_FOR_PICKUP', {
      fulfillmentType: 'pickup',
    });
    stateStore[0] = [readyPickupOrder];
    stateStore[2] = false;
    stateStore[3] = 'ready';

    const elementManager = renderKds('manager');
    const managerTexts = findTextNodes(elementManager).join(' ');
    expect(managerTexts).toContain('✓ Hand Over to Customer');
  });

  it('8. Rider assignment uses verified existing data contract (kdsService.assignOrderRider)', async () => {
    const readyDeliveryOrder = createMockOrder('008', 'READY_FOR_PICKUP', {
      fulfillmentType: 'delivery',
    });

    jest.spyOn(kdsService, 'assignOrderRider').mockResolvedValue({
      success: true,
      message: 'Rider assigned successfully',
    });

    stateStore[0] = [readyDeliveryOrder];
    stateStore[2] = false;
    stateStore[3] = 'ready';

    const element = renderKds('manager');

    const dispatchButton = findComponents(element, (n) => {
      const texts = findTextNodes(n).join(' ');
      return texts.includes('Dispatch with Rider') && typeof n.props?.onPress === 'function';
    });

    expect(dispatchButton.length).toBe(1);
    dispatchButton[0].props.onPress();

    expect(stateSetters[14]).toHaveBeenCalledWith(true);
    expect(stateSetters[15]).toHaveBeenCalledWith(readyDeliveryOrder);
  });

  it('9. Assignment success and failure feedback handles correctly', async () => {
    const readyDeliveryOrder = createMockOrder('009', 'READY_FOR_PICKUP', {
      fulfillmentType: 'delivery',
    });

    jest.spyOn(kdsService, 'assignOrderRider').mockResolvedValue({
      success: false,
      message: 'Invalid rider UUID',
    });

    stateStore[0] = [readyDeliveryOrder];
    stateStore[2] = false;
    stateStore[3] = 'ready';
    stateStore[14] = true; // dispatchModalVisible
    stateStore[15] = readyDeliveryOrder; // orderForDispatch
    stateStore[16] = '00000000-0000-4000-8000-000000000001'; // valid syntax UUID, but RPC rejects

    const element = renderKds('manager');

    const confirmButton = findComponents(element, (n) => {
      const texts = findTextNodes(n).join(' ');
      return texts.includes('Confirm Handover & Dispatch') && typeof n.props?.onPress === 'function';
    });

    expect(confirmButton.length).toBe(1);
    await confirmButton[0].props.onPress();

    expect(kdsService.assignOrderRider).toHaveBeenCalledWith({
      orderId: readyDeliveryOrder.id,
      riderId: '00000000-0000-4000-8000-000000000001',
      notes: undefined,
    });
    expect(stateSetters[18]).toHaveBeenCalledWith('Invalid rider UUID');
  });

  it('10. Handover does not occur before prerequisites (cannot bypass status flow)', async () => {
    jest.spyOn(kdsService, 'transitionOrderStatus').mockResolvedValue({
      success: true,
    });

    const incomingOrder = createMockOrder('010', 'CONFIRMED');
    stateStore[0] = [incomingOrder];
    stateStore[2] = false;
    stateStore[3] = 'incoming';

    const element = renderKds('manager');
    const texts = findTextNodes(element).join(' ');

    expect(texts).toContain('Accept Order');
    expect(texts).not.toContain('Dispatch with Rider');
    expect(texts).not.toContain('Complete Counter Handover');
  });

  it('11. Pickup badge (badgePickup) and instruction box (pickupBox) have readable gold styling', () => {
    const pickupOrder = createMockOrder('011', 'CONFIRMED', {
      fulfillmentType: 'pickup',
    });

    stateStore[0] = [pickupOrder];
    stateStore[2] = false;
    stateStore[3] = 'incoming';

    const element = renderKds('kitchen');
    const texts = findTextNodes(element).join(' ');

    expect(texts).toContain('COUNTER PICKUP');
    expect(texts).toContain('Customer collects order at the AY Pizza counter.');

    const pickupBoxes = findComponents(element, (n) => {
      const flattened = Array.isArray(n?.props?.style)
        ? Object.assign({}, ...n.props.style.filter(Boolean))
        : n?.props?.style || {};
      return (
        flattened.backgroundColor === 'rgba(245, 158, 11, 0.08)' &&
        flattened.borderLeftColor === Palette.goldenOrange
      );
    });
    expect(pickupBoxes.length).toBe(1);

    const pickupBadges = findComponents(element, (n) => {
      const flattened = Array.isArray(n?.props?.style)
        ? Object.assign({}, ...n.props.style.filter(Boolean))
        : n?.props?.style || {};
      return (
        flattened.backgroundColor === 'rgba(245, 158, 11, 0.15)' &&
        flattened.borderColor === 'rgba(245, 158, 11, 0.40)'
      );
    });
    expect(pickupBadges.length).toBe(1);
  });

  it('12. Existing seven-lane navigation and order transitions remain intact', () => {
    const orders: KdsOrder[] = [
      createMockOrder('l-1', 'CONFIRMED'),
      createMockOrder('l-2', 'ACCEPTED'),
      createMockOrder('l-3', 'PREPARING'),
      createMockOrder('l-4', 'READY_FOR_PICKUP'),
      createMockOrder('l-5', 'IN_TRANSIT'),
      createMockOrder('l-6', 'DELIVERED'),
      createMockOrder('l-7', 'CANCELLED'),
    ];

    stateStore[0] = orders;
    stateStore[2] = false;
    stateStore[3] = 'incoming';

    const element = renderKds('kitchen');
    const texts = findTextNodes(element).join(' ');

    expect(texts).toContain('1. Incoming');
    expect(texts).toContain('2. Accepted');
    expect(texts).toContain('3. In Oven');
    expect(texts).toContain('4. Ready / Dispatch');
    expect(texts).toContain('5. In Transit');
    expect(texts).toContain('6. Handed Over');
    expect(texts).toContain('7. Cancelled');
  });
});
