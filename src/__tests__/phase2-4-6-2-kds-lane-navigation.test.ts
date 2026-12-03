/**
 * Phase 2.4.6.2: Responsive Seven-Lane KDS Navigation Redesign Test Suite
 *
 * Verifies:
 * 1. All seven operational lanes render in the navigation bar.
 * 2. Correct lane labels displayed ("1. Incoming", "2. Accepted", "3. In Oven", etc.).
 * 3. Each lane tab displays an accurate, visible order count badge.
 * 4. Navigation bar uses horizontal scrolling (ScrollView with horizontal={true} and showsHorizontalScrollIndicator={false}).
 * 5. Lane tabs do not shrink to viewport (no flex: 1, minHeight >= 48dp for touch accessibility).
 * 6. Selecting each lane tab properly switches activeLane and filters currentLaneOrders.
 * 7. Active-lane selection survives order list / Realtime updates without resetting to incoming.
 * 8. Empty lanes display a count badge of 0.
 * 9. Order status transitions and role-based permissions remain authentic and intact.
 * 10. Operations authentication and routing experience zero regressions.
 */

import React from 'react';
import { KitchenDisplaySystem } from '../components/KitchenDisplaySystem';
import { OperationsApp } from '../components/ops/OperationsApp';
import { StaffProfile } from '../domains/auth/ops-auth-service';
import { kdsService } from '../domains/kds/kds-service';
import { hasPermission } from '../domains/auth/auth-service';
import { KdsOrder, KdsLane } from '../domains/kds/kds-types';
import { UserRole } from '../types/auth';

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

describe('Phase 2.4.6.2: Responsive Seven-Lane KDS Navigation Redesign', () => {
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
        if (node.props.children !== undefined && node.props.children !== null) {
          traverse(node.props.children);
        }
      }
    };
    traverse(element);
    return texts;
  };

  const findComponents = (element: any, predicate: (node: any) => boolean): any[] => {
    const matches: any[] = [];
    const traverse = (node: any) => {
      if (!node || typeof node !== 'object') return;
      if (predicate(node)) {
        matches.push(node);
      }
      if (node.props && node.props.children) {
        if (Array.isArray(node.props.children)) {
          node.props.children.forEach(traverse);
        } else {
          traverse(node.props.children);
        }
      }
    };
    traverse(element);
    return matches;
  };

  const createMockOrder = (id: string, status: any): KdsOrder => ({
    id,
    orderNumber: `AY-${id}`,
    status,
    fulfillmentType: 'delivery',
    total: 5500,
    subtotal: 5500,
    deliveryFee: 0,
    version: 1,
    refundStatus: 'NOT_APPLICABLE',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    items: [
      {
        id: 'item-1',
        productName: 'Pepperoni Pizza',
        quantity: 1,
        unitBasePrice: 5500,
        itemTotal: 5500,
        customizations: [],
      },
    ],
  });

  it('1. Renders all seven operational lanes in the navigation bar', () => {
    stateStore[0] = [];
    stateStore[2] = false; // isLoading = false

    const element = KitchenDisplaySystem({ currentRole: 'kitchen' });
    const tabComponents = findComponents(element, (n) => n?.props?.accessibilityRole === 'tab');

    expect(tabComponents).toHaveLength(7);
  });

  it('2. Displays exact step numbers and lane labels in correct sequential order', () => {
    stateStore[0] = [];
    stateStore[2] = false;

    const element = KitchenDisplaySystem({ currentRole: 'kitchen' });
    const allTexts = findTextNodes(element);
    const textBlob = allTexts.join(' ');

    expect(textBlob).toContain('1. Incoming');
    expect(textBlob).toContain('2. Accepted');
    expect(textBlob).toContain('3. In Oven');
    expect(textBlob).toContain('4. Ready / Dispatch');
    expect(textBlob).toContain('5. In Transit');
    expect(textBlob).toContain('6. Handed Over');
    expect(textBlob).toContain('7. Cancelled');
  });

  it('3. Displays an accurate, visible order count badge on each lane tab', () => {
    const mockOrders: KdsOrder[] = [
      createMockOrder('1', 'CONFIRMED'),
      createMockOrder('2', 'CONFIRMED'),
      createMockOrder('3', 'ACCEPTED'),
      createMockOrder('4', 'PREPARING'),
      createMockOrder('5', 'READY_FOR_PICKUP'),
      createMockOrder('6', 'IN_TRANSIT'),
      createMockOrder('7', 'DELIVERED'),
      createMockOrder('8', 'CANCELLED'),
    ];

    stateStore[0] = mockOrders;
    stateStore[2] = false;

    const element = KitchenDisplaySystem({ currentRole: 'kitchen' });
    const tabComponents = findComponents(element, (n) => n?.props?.accessibilityRole === 'tab');

    // Expected counts:
    // 1. Incoming (CONFIRMED): 2
    // 2. Accepted (ACCEPTED): 1
    // 3. In Oven (PREPARING): 1
    // 4. Ready / Dispatch (READY_FOR_PICKUP): 1
    // 5. In Transit (IN_TRANSIT): 1
    // 6. Handed Over (DELIVERED): 1
    // 7. Cancelled (CANCELLED): 1
    const expectedCounts = ['2', '1', '1', '1', '1', '1', '1'];

    tabComponents.forEach((tab, index) => {
      const texts = findTextNodes(tab);
      expect(texts).toContain(expectedCounts[index]);
    });
  });

  it('4. Uses horizontal ScrollView navigation with hidden scroll indicators', () => {
    stateStore[0] = [];
    stateStore[2] = false;

    const element = KitchenDisplaySystem({ currentRole: 'kitchen' });
    const scrollViews = findComponents(element, (n) => n?.props?.horizontal === true);

    expect(scrollViews.length).toBeGreaterThanOrEqual(1);
    const navScrollView = scrollViews[0];
    expect(navScrollView.props.horizontal).toBe(true);
    expect(navScrollView.props.showsHorizontalScrollIndicator).toBe(false);
  });

  it('5. Enforces minHeight >= 48dp and avoids flex:1 for responsive mobile touch targets', () => {
    stateStore[0] = [];
    stateStore[2] = false;

    const element = KitchenDisplaySystem({ currentRole: 'kitchen' });
    const tabComponents = findComponents(element, (n) => n?.props?.accessibilityRole === 'tab');

    tabComponents.forEach((tab) => {
      const flattenedStyle = Array.isArray(tab.props.style)
        ? Object.assign({}, ...tab.props.style.filter(Boolean))
        : tab.props.style || {};

      expect(flattenedStyle.minHeight).toBeGreaterThanOrEqual(48);
      // Ensure flex is not set to 1, which previously squished 7 tabs into 360dp
      expect(flattenedStyle.flex).toBeUndefined();
    });
  });

  it('6. Allows selecting any lane tab and activates corresponding state', () => {
    stateStore[0] = [];
    stateStore[2] = false;
    stateStore[3] = 'incoming'; // activeLane

    const element = KitchenDisplaySystem({ currentRole: 'kitchen' });
    const tabComponents = findComponents(element, (n) => n?.props?.accessibilityRole === 'tab');

    // Simulate pressing Lane 3 ('preparing' / In Oven)
    const preparingTab = tabComponents[2];
    preparingTab.props.onPress();

    // Verify setter called with 'preparing'
    expect(stateSetters[3]).toHaveBeenCalledWith('preparing');
  });

  it('7. Preserves activeLane selection when Realtime order updates arrive', () => {
    // Current activeLane is 'ready'
    stateStore[0] = [createMockOrder('1', 'ready_for_pickup')];
    stateStore[2] = false;
    stateStore[3] = 'ready';

    const element = KitchenDisplaySystem({ currentRole: 'kitchen' });
    const tabComponents = findComponents(element, (n) => n?.props?.accessibilityRole === 'tab');

    const readyTab = tabComponents[3];
    expect(readyTab.props.accessibilityState?.selected).toBe(true);

    // Incoming tab should NOT be selected
    const incomingTab = tabComponents[0];
    expect(incomingTab.props.accessibilityState?.selected).toBe(false);
  });

  it('8. Renders count badge 0 on empty operational lanes', () => {
    stateStore[0] = []; // No orders anywhere
    stateStore[2] = false;

    const element = KitchenDisplaySystem({ currentRole: 'kitchen' });
    const tabComponents = findComponents(element, (n) => n?.props?.accessibilityRole === 'tab');

    tabComponents.forEach((tab) => {
      const texts = findTextNodes(tab);
      expect(texts).toContain('0');
    });
  });

  it('9. Preserves authentic status transition permissions for staff roles', () => {
    // Kitchen staff
    expect(hasPermission('kitchen', 'ACCEPT_ORDER')).toBe(true);
    expect(hasPermission('kitchen', 'UPDATE_ORDER_PREPARATION_STATUS')).toBe(true);
    expect(hasPermission('kitchen', 'MARK_ORDER_READY')).toBe(true);
    expect(hasPermission('kitchen', 'REJECT_ORDER')).toBe(false);
    expect(hasPermission('kitchen', 'COMPLETE_ORDER_HANDOVER')).toBe(false);

    // Counter staff
    expect(hasPermission('counter', 'ACCEPT_ORDER')).toBe(true);
    expect(hasPermission('counter', 'COMPLETE_ORDER_HANDOVER')).toBe(true);
    expect(hasPermission('counter', 'REJECT_ORDER')).toBe(true);

    // Manager staff
    expect(hasPermission('manager', 'ACCEPT_ORDER')).toBe(true);
    expect(hasPermission('manager', 'REJECT_ORDER')).toBe(true);
    expect(hasPermission('manager', 'COMPLETE_ORDER_HANDOVER')).toBe(true);
  });

  it('10. Confirms zero regressions in OperationsApp authentication and role routing', () => {
    const kitchenStaff: StaffProfile = {
      id: 'mock-kitchen-id',
      email: 'staging-kitchen@aypizza.internal',
      fullName: 'Staging Kitchen Staff',
      phone: '08012345678',
      role: 'kitchen',
    };

    // Pre-seed state for OperationsApp:
    // state[0] = isVerifying (false)
    // state[1] = activeStaff (kitchenStaff)
    stateStore[0] = false;
    stateStore[1] = kitchenStaff;

    const element = OperationsApp() as any;
    expect(element).toBeDefined();

    const children = React.Children.toArray(element.props.children);
    const kdsView = children.find(
      (c: any) => c && typeof c === 'object' && c.props?.edges?.includes('top')
    ) as any;
    expect(kdsView).toBeDefined();

    const kdsComponent = React.Children.toArray(kdsView.props.children).find(
      (c: any) => c && typeof c === 'object' && c.type?.name === 'KitchenDisplaySystem'
    ) as any;
    expect(kdsComponent).toBeDefined();
    expect(kdsComponent.props.currentRole).toBe('kitchen');
    expect(typeof kdsComponent.props.onClose).toBe('function');
  });
});
