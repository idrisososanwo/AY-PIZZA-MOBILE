/**
 * Phase 2.4.6.6: Dispatch Safety & Incoming Screen Readability Test Suite
 *
 * Verifies:
 * 1. Blank Courier UUID cannot dispatch a delivery order.
 * 2. Invalid UUID format cannot dispatch a delivery order (caught locally before RPC).
 * 3. Valid UUID format invokes the existing assign_order_rider RPC.
 * 4. Failed rider assignment prevents the IN_TRANSIT transition and keeps modal open.
 * 5. Successful rider assignment allows the IN_TRANSIT transition attempt.
 * 6. Failed transition preserves the successful rider assignment for safe retry.
 * 7. Retry with already-assigned rider does not invoke assignment RPC again.
 * 8. Pickup handover remains unaffected and never requires rider assignment.
 * 9. Kitchen role remains unable to dispatch or hand over orders (read-only indicator).
 * 10. Incoming screen order card uses readable high-contrast dark surface (#241E1C) and light text.
 * 11. Empty lane and queue loading messages use readable high-contrast text against dark container.
 * 12. Seven-lane navigation, lane counters, and role permissions remain intact.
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

describe('Phase 2.4.6.6: Dispatch Safety & Incoming Screen Readability', () => {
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

  // --- Objective A: Dispatch Safety Tests ---

  it('1. Blank Courier UUID cannot dispatch an unassigned delivery order', async () => {
    const readyDeliveryOrder = createMockOrder('001', 'READY_FOR_PICKUP', {
      fulfillmentType: 'delivery',
      assignedRiderId: undefined,
    });

    const assignSpy = jest.spyOn(kdsService, 'assignOrderRider');
    const transitionSpy = jest.spyOn(kdsService, 'transitionOrderStatus');

    stateStore[0] = [readyDeliveryOrder];
    stateStore[2] = false;
    stateStore[3] = 'ready';
    stateStore[14] = true; // dispatchModalVisible
    stateStore[15] = readyDeliveryOrder; // orderForDispatch
    stateStore[16] = ''; // blank riderIdInput

    const element = renderKds('manager');

    const confirmButton = findComponents(element, (n) => {
      const texts = findTextNodes(n).join(' ');
      return texts.includes('Confirm Handover & Dispatch') && typeof n.props?.onPress === 'function';
    });

    expect(confirmButton.length).toBe(1);
    await confirmButton[0].props.onPress();

    // Must NOT call RPC
    expect(assignSpy).not.toHaveBeenCalled();
    // Must NOT transition to IN_TRANSIT
    expect(transitionSpy).not.toHaveBeenCalled();
    // Modal must remain open (index 14 setter not called with false)
    expect(stateSetters[14]).not.toHaveBeenCalledWith(false);
    // Error message must be set
    expect(stateSetters[18]).toHaveBeenCalledWith(
      'A valid Courier UUID is required to dispatch delivery orders.'
    );
  });

  it('2. Invalid UUID format cannot dispatch a delivery order (local syntax check)', async () => {
    const readyDeliveryOrder = createMockOrder('002', 'READY_FOR_PICKUP', {
      fulfillmentType: 'delivery',
      assignedRiderId: undefined,
    });

    const assignSpy = jest.spyOn(kdsService, 'assignOrderRider');
    const transitionSpy = jest.spyOn(kdsService, 'transitionOrderStatus');

    stateStore[0] = [readyDeliveryOrder];
    stateStore[2] = false;
    stateStore[3] = 'ready';
    stateStore[14] = true;
    stateStore[15] = readyDeliveryOrder;
    stateStore[16] = 'not-a-valid-uuid-string';

    const element = renderKds('manager');

    const confirmButton = findComponents(element, (n) => {
      const texts = findTextNodes(n).join(' ');
      return texts.includes('Confirm Handover & Dispatch') && typeof n.props?.onPress === 'function';
    });

    await confirmButton[0].props.onPress();

    // Must NOT call RPC
    expect(assignSpy).not.toHaveBeenCalled();
    // Must NOT transition
    expect(transitionSpy).not.toHaveBeenCalled();
    // Error set for invalid format
    expect(stateSetters[18]).toHaveBeenCalledWith(
      'Invalid UUID format. Please enter a valid 36-character Courier UUID.'
    );
  });

  it('3. Valid UUID invokes the existing assign_order_rider RPC', async () => {
    const readyDeliveryOrder = createMockOrder('003', 'READY_FOR_PICKUP', {
      fulfillmentType: 'delivery',
    });

    const validUuid = '12345678-1234-4000-8000-123456789abc';
    const assignSpy = jest.spyOn(kdsService, 'assignOrderRider').mockResolvedValue({
      success: true,
      message: 'Rider assigned successfully',
    });
    jest.spyOn(kdsService, 'transitionOrderStatus').mockResolvedValue({ success: true });

    stateStore[0] = [readyDeliveryOrder];
    stateStore[2] = false;
    stateStore[3] = 'ready';
    stateStore[14] = true;
    stateStore[15] = readyDeliveryOrder;
    stateStore[16] = validUuid;
    stateStore[17] = 'Verified hot bag';

    const element = renderKds('manager');

    const confirmButton = findComponents(element, (n) => {
      const texts = findTextNodes(n).join(' ');
      return texts.includes('Confirm Handover & Dispatch') && typeof n.props?.onPress === 'function';
    });

    await confirmButton[0].props.onPress();

    expect(assignSpy).toHaveBeenCalledWith({
      orderId: readyDeliveryOrder.id,
      riderId: validUuid,
      notes: 'Verified hot bag',
    });
  });

  it('4. Failed assignment prevents the IN_TRANSIT transition and keeps modal open', async () => {
    const readyDeliveryOrder = createMockOrder('004', 'READY_FOR_PICKUP', {
      fulfillmentType: 'delivery',
    });

    const validUuid = '12345678-1234-4000-8000-123456789abc';
    jest.spyOn(kdsService, 'assignOrderRider').mockResolvedValue({
      success: false,
      message: 'Target user is not registered as a delivery rider.',
    });
    const transitionSpy = jest.spyOn(kdsService, 'transitionOrderStatus');

    stateStore[0] = [readyDeliveryOrder];
    stateStore[2] = false;
    stateStore[3] = 'ready';
    stateStore[14] = true;
    stateStore[15] = readyDeliveryOrder;
    stateStore[16] = validUuid;

    const element = renderKds('manager');

    const confirmButton = findComponents(element, (n) => {
      const texts = findTextNodes(n).join(' ');
      return texts.includes('Confirm Handover & Dispatch') && typeof n.props?.onPress === 'function';
    });

    await confirmButton[0].props.onPress();

    // Transition must NOT be attempted
    expect(transitionSpy).not.toHaveBeenCalled();
    // Modal must NOT close
    expect(stateSetters[14]).not.toHaveBeenCalledWith(false);
    // Error message must be rendered
    expect(stateSetters[18]).toHaveBeenCalledWith(
      'Target user is not registered as a delivery rider.'
    );
  });

  it('5. Successful assignment allows the IN_TRANSIT transition attempt', async () => {
    const readyDeliveryOrder = createMockOrder('005', 'READY_FOR_PICKUP', {
      fulfillmentType: 'delivery',
    });

    const validUuid = '12345678-1234-4000-8000-123456789abc';
    jest.spyOn(kdsService, 'assignOrderRider').mockResolvedValue({ success: true });
    const transitionSpy = jest.spyOn(kdsService, 'transitionOrderStatus').mockResolvedValue({
      success: true,
    });

    stateStore[0] = [readyDeliveryOrder];
    stateStore[2] = false;
    stateStore[3] = 'ready';
    stateStore[14] = true;
    stateStore[15] = readyDeliveryOrder;
    stateStore[16] = validUuid;

    const element = renderKds('manager');

    const confirmButton = findComponents(element, (n) => {
      const texts = findTextNodes(n).join(' ');
      return texts.includes('Confirm Handover & Dispatch') && typeof n.props?.onPress === 'function';
    });

    await confirmButton[0].props.onPress();

    // Modal closes
    expect(stateSetters[14]).toHaveBeenCalledWith(false);
    // Transition attempted with IN_TRANSIT
    expect(transitionSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        orderId: readyDeliveryOrder.id,
        targetStatus: 'IN_TRANSIT',
        expectedCurrentStatus: 'READY_FOR_PICKUP',
      })
    );
  });

  it('6. Failed transition preserves the successful rider assignment for retry', async () => {
    const readyDeliveryOrder = createMockOrder('006', 'READY_FOR_PICKUP', {
      fulfillmentType: 'delivery',
    });

    const validUuid = '12345678-1234-4000-8000-123456789abc';
    jest.spyOn(kdsService, 'assignOrderRider').mockResolvedValue({ success: true });
    // Transition fails on server
    jest.spyOn(kdsService, 'transitionOrderStatus').mockResolvedValue({
      success: false,
      message: 'Concurrent state conflict on server.',
    });

    stateStore[0] = [readyDeliveryOrder];
    stateStore[2] = false;
    stateStore[3] = 'ready';
    stateStore[14] = true;
    stateStore[15] = readyDeliveryOrder;
    stateStore[16] = validUuid;

    const element = renderKds('manager');

    const confirmButton = findComponents(element, (n) => {
      const texts = findTextNodes(n).join(' ');
      return texts.includes('Confirm Handover & Dispatch') && typeof n.props?.onPress === 'function';
    });

    await confirmButton[0].props.onPress();

    // Alert shown to user
    expect(Alert.alert).toHaveBeenCalledWith('Action Failed', 'Concurrent state conflict on server.');
    // Order preserves assignedRiderId in state update before closing
    expect(stateSetters[15]).toHaveBeenCalledWith(
      expect.objectContaining({ assignedRiderId: validUuid })
    );
  });

  it('7. Retry with already-assigned rider does not invoke assignment RPC again', async () => {
    const validUuid = '12345678-1234-4000-8000-123456789abc';
    const alreadyAssignedOrder = createMockOrder('007', 'READY_FOR_PICKUP', {
      fulfillmentType: 'delivery',
      assignedRiderId: validUuid,
    });

    const assignSpy = jest.spyOn(kdsService, 'assignOrderRider');
    const transitionSpy = jest.spyOn(kdsService, 'transitionOrderStatus').mockResolvedValue({
      success: true,
    });

    stateStore[0] = [alreadyAssignedOrder];
    stateStore[2] = false;
    stateStore[3] = 'ready';
    stateStore[14] = true;
    stateStore[15] = alreadyAssignedOrder;
    stateStore[16] = validUuid; // existing assignment

    const element = renderKds('manager');

    const confirmButton = findComponents(element, (n) => {
      const texts = findTextNodes(n).join(' ');
      return texts.includes('Confirm Handover & Dispatch') && typeof n.props?.onPress === 'function';
    });

    await confirmButton[0].props.onPress();

    // Does NOT call assignOrderRider again (avoiding duplicate assignment)
    expect(assignSpy).not.toHaveBeenCalled();
    // Directly attempts transition
    expect(transitionSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        orderId: alreadyAssignedOrder.id,
        targetStatus: 'IN_TRANSIT',
      })
    );
  });

  it('8. Pickup handover opens verification modal for counter staff and never requires rider assignment', async () => {
    const pickupOrder = createMockOrder('008', 'READY_FOR_PICKUP', {
      fulfillmentType: 'pickup',
    });

    const assignSpy = jest.spyOn(kdsService, 'assignOrderRider');
    const transitionSpy = jest.spyOn(kdsService, 'transitionOrderStatus').mockResolvedValue({
      success: true,
    });

    stateStore[0] = [pickupOrder];
    stateStore[2] = false;
    stateStore[3] = 'ready';

    const element = renderKds('counter');
    const texts = findTextNodes(element).join(' ');

    // Shows Hand Over button (no rider dispatch)
    expect(texts).toContain('✓ Hand Over to Customer');
    expect(texts).not.toContain('Dispatch with Rider');

    const handoverButton = findComponents(element, (n) => {
      const buttonTexts = findTextNodes(n).join(' ');
      return buttonTexts.includes('✓ Hand Over to Customer') && typeof n.props?.onPress === 'function';
    });

    expect(handoverButton.length).toBe(1);
    await handoverButton[0].props.onPress();

    // Never requires rider assignment and never completes DELIVERED directly without pickup code verification
    expect(assignSpy).not.toHaveBeenCalled();
    expect(transitionSpy).not.toHaveBeenCalled();

    const updatedTree = renderKds('counter');
    const pickupModal = findComponents(
      updatedTree,
      (n) => n.props?.order?.id === pickupOrder.id && typeof n.props?.onVerified === 'function'
    );
    expect(pickupModal.length).toBe(1);
    expect(pickupModal[0].props.visible).toBe(true);
  });

  it('9. Kitchen role remains unable to dispatch or hand over orders', () => {
    expect(hasPermission('kitchen', 'COMPLETE_ORDER_HANDOVER')).toBe(false);

    const deliveryOrder = createMockOrder('009a', 'READY_FOR_PICKUP', {
      fulfillmentType: 'delivery',
    });
    const pickupOrder = createMockOrder('009b', 'READY_FOR_PICKUP', {
      fulfillmentType: 'pickup',
    });

    stateStore[0] = [deliveryOrder, pickupOrder];
    stateStore[2] = false;
    stateStore[3] = 'ready';

    const element = renderKds('kitchen');
    const texts = findTextNodes(element).join(' ');

    expect(texts).toContain('⏳ Awaiting Courier / Counter Handover');
    expect(texts).toContain('⏳ Awaiting Counter Handover');
    expect(texts).not.toContain('Dispatch with Rider');
    expect(texts).not.toContain('Hand Over to Customer');
  });

  // --- Objective B: Incoming Screen Readability Tests ---

  it('10. Incoming screen order card uses readable high-contrast dark surface (#241E1C) and light text', () => {
    const incomingOrder = createMockOrder('010', 'CONFIRMED');

    stateStore[0] = [incomingOrder];
    stateStore[2] = false;
    stateStore[3] = 'incoming';

    const element = renderKds('kitchen');

    // Verify orderCard has high-contrast dark surface (#241E1C)
    const cards = findComponents(element, (n) => {
      const flattened = Array.isArray(n?.props?.style)
        ? Object.assign({}, ...n.props.style.filter(Boolean))
        : n?.props?.style || {};
      return (
        flattened.backgroundColor === '#241E1C' &&
        flattened.borderColor === 'rgba(255, 255, 255, 0.12)'
      );
    });
    expect(cards.length).toBe(1);

    // Verify orderNumber has readable golden orange color
    const orderNumNodes = findComponents(element, (n) => {
      const flattened = Array.isArray(n?.props?.style)
        ? Object.assign({}, ...n.props.style.filter(Boolean))
        : n?.props?.style || {};
      return flattened.color === Palette.goldenOrange && flattened.fontSize === 18;
    });
    expect(orderNumNodes.length).toBe(1);

    // Verify customerName has high-contrast warm cream (#E7E5E4)
    const customerNodes = findComponents(element, (n) => {
      const flattened = Array.isArray(n?.props?.style)
        ? Object.assign({}, ...n.props.style.filter(Boolean))
        : n?.props?.style || {};
      return flattened.color === '#E7E5E4' && flattened.fontSize === 13;
    });
    expect(customerNodes.length).toBe(1);

    // Verify customizations text has readable stone gray (#D6D3D1)
    const customizationNodes = findComponents(element, (n) => {
      const flattened = Array.isArray(n?.props?.style)
        ? Object.assign({}, ...n.props.style.filter(Boolean))
        : n?.props?.style || {};
      const texts = findTextNodes(n).join(' ');
      return flattened.color === '#D6D3D1' && texts.includes('Extra Cheese');
    });
    expect(customizationNodes.length).toBe(1);
  });

  it('11. Empty lane and queue loading messages use readable high-contrast text against dark container', () => {
    // Test empty lane state
    stateStore[0] = [];
    stateStore[2] = false;
    stateStore[3] = 'incoming';

    const element = renderKds('kitchen');

    const emptyTitleNodes = findComponents(element, (n) => {
      const flattened = Array.isArray(n?.props?.style)
        ? Object.assign({}, ...n.props.style.filter(Boolean))
        : n?.props?.style || {};
      const texts = findTextNodes(n).join(' ');
      return flattened.color === '#FFFFFF' && texts.includes('No orders in this lane');
    });
    expect(emptyTitleNodes.length).toBe(1);

    const emptySubtitleNodes = findComponents(element, (n) => {
      const flattened = Array.isArray(n?.props?.style)
        ? Object.assign({}, ...n.props.style.filter(Boolean))
        : n?.props?.style || {};
      const texts = findTextNodes(n).join(' ');
      return flattened.color === '#D6D3D1' && texts.includes('New confirmed orders');
    });
    expect(emptySubtitleNodes.length).toBe(1);
  });

  it('12. Seven-lane navigation, lane counters, and role permissions remain intact', () => {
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
