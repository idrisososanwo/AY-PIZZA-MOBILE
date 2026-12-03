/**
 * Phase 2.4.6.3: KDS Order Card Timer Overflow & Role-Aware Rejection UI Test Suite
 *
 * Verifies:
 * 1. Long customer / order names do not force the timer outside the card (flex: 1, minWidth: 0, flexShrink: 0).
 * 2. Timer badge and elapsed time remain completely visible and readable.
 * 3. Kitchen role cannot see or invoke the rejection action (button hidden and function guarded).
 * 4. Manager role retains full rejection capability (button visible, modal functional, transition allowed).
 * 5. Existing responsive seven-lane KDS navigation remains intact.
 * 6. Existing order transitions and staff authorizations remain unchanged.
 */

import React from 'react';
import { KitchenDisplaySystem } from '../components/KitchenDisplaySystem';
import { OperationsApp } from '../components/ops/OperationsApp';
import { StaffProfile } from '../domains/auth/ops-auth-service';
import { kdsService } from '../domains/kds/kds-service';
import { hasPermission } from '../domains/auth/auth-service';
import { KdsOrder, KdsLane } from '../domains/kds/kds-types';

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

describe('Phase 2.4.6.3: KDS Order Card Timer Overflow & Role-Aware Rejection UI', () => {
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

  const createMockOrder = (
    id: string,
    status: any,
    overrides?: Partial<KdsOrder>
  ): KdsOrder => ({
    id,
    orderNumber: `AY-${id}`,
    status,
    fulfillmentType: 'delivery',
    guestName: 'Standard Customer',
    guestPhone: '08012345678',
    total: 6500,
    subtotal: 6500,
    deliveryFee: 0,
    version: 1,
    refundStatus: 'NOT_APPLICABLE',
    createdAt: new Date(Date.now() - 15 * 60 * 1000).toISOString(), // 15 mins ago
    updatedAt: new Date().toISOString(),
    items: [
      {
        id: 'item-1',
        productName: 'Pepperoni Supreme Pizza',
        quantity: 1,
        unitBasePrice: 6500,
        itemTotal: 6500,
        customizations: [],
      },
    ],
    ...overrides,
  });

  it('1. Prevents timer overflow by constraining customer info with flex: 1, minWidth: 0 and timer with flexShrink: 0', () => {
    const longNameOrder = createMockOrder('001', 'CONFIRMED', {
      orderNumber: 'AY-20261118-LONG-ORDER-0099',
      guestName: 'Professor Babatunde Olusegun Adeyemi-Okonkwo of King Jaja Hall Faculty of Engineering',
      guestPhone: '08099887766',
    });

    stateStore[0] = [longNameOrder];
    stateStore[2] = false; // isLoading = false
    stateStore[3] = 'incoming'; // activeLane = incoming

    const element = KitchenDisplaySystem({ currentRole: 'kitchen' });

    // Find the header info container (styles.cardHeaderInfo: flex: 1, minWidth: 0)
    const headerInfoContainers = findComponents(element, (n) => {
      const flattened = Array.isArray(n?.props?.style)
        ? Object.assign({}, ...n.props.style.filter(Boolean))
        : n?.props?.style || {};
      return flattened.flex === 1 && flattened.minWidth === 0 && flattened.marginRight === 4;
    });

    expect(headerInfoContainers.length).toBe(1);

    // Find the timer container (styles.timerContainer: flexShrink: 0)
    const timerContainers = findComponents(element, (n) => {
      const flattened = Array.isArray(n?.props?.style)
        ? Object.assign({}, ...n.props.style.filter(Boolean))
        : n?.props?.style || {};
      return flattened.flexShrink === 0 && flattened.alignItems === 'flex-end';
    });

    expect(timerContainers.length).toBe(1);

    // Inspect customerName Text node in subordinate customerRow (numberOfLines: 1, ellipsizeMode: 'tail')
    const customerNameNode = findComponents(element, (n) => {
      return (n?.props?.numberOfLines === 1 || n?.props?.numberOfLines === 2) && n?.props?.ellipsizeMode === 'tail';
    });

    expect(customerNameNode.length).toBe(1);
  });

  it('2. Preserves timer visibility, elapsed calculation, and priority badge regardless of text length', () => {
    // 25 minutes ago should trigger URGENT priority
    const urgentOrder = createMockOrder('002', 'CONFIRMED', {
      createdAt: new Date(Date.now() - 25 * 60 * 1000).toISOString(),
      guestName: 'Very Long Customer Name That Could Otherwise Displace The Timer Out Of Mobile Screen Bounds',
    });

    stateStore[0] = [urgentOrder];
    stateStore[2] = false;
    stateStore[3] = 'incoming';

    const element = KitchenDisplaySystem({ currentRole: 'kitchen' });
    const allTexts = findTextNodes(element);
    const combinedText = allTexts.join(' ');

    // Timer text and priority badge must be rendered
    expect(combinedText).toMatch(/⏱\s*\d+m/);
    expect(combinedText).toContain('PRIORITY');
  });

  it('3. Ensures Kitchen role cannot see or invoke order rejection on incoming orders', () => {
    const incomingOrder = createMockOrder('003', 'CONFIRMED');

    stateStore[0] = [incomingOrder];
    stateStore[2] = false;
    stateStore[3] = 'incoming';

    const element = KitchenDisplaySystem({ currentRole: 'kitchen' });
    const allTexts = findTextNodes(element);
    const combinedText = allTexts.join(' ');

    // Kitchen staff must NOT see the reject button or '(Mgr Only)' label
    expect(combinedText).not.toContain('✕ Reject');
    expect(combinedText).not.toContain('Mgr Only');

    // Accept Order button MUST be visible for Kitchen
    expect(combinedText).toContain('✓ Accept Order');

    // Confirm that hasPermission('kitchen', 'REJECT_ORDER') is strictly false
    expect(hasPermission('kitchen', 'REJECT_ORDER')).toBe(false);
  });

  it('4. Retains full rejection capability and button for Manager role', () => {
    const incomingOrder = createMockOrder('004', 'CONFIRMED');

    stateStore[0] = [incomingOrder];
    stateStore[2] = false;
    stateStore[3] = 'incoming';

    const element = KitchenDisplaySystem({ currentRole: 'manager' });
    const allTexts = findTextNodes(element);
    const combinedText = allTexts.join(' ');

    // Manager staff MUST see the Reject button
    expect(combinedText).toContain('✕ Reject');
    expect(combinedText).toContain('✓ Accept Order');

    // Find the Reject TouchableOpacity button
    const rejectButtons = findComponents(element, (n) => {
      const texts = findTextNodes(n);
      return texts.includes('✕ Reject') && typeof n?.props?.onPress === 'function';
    });

    expect(rejectButtons.length).toBe(1);
    expect(rejectButtons[0].props.accessibilityRole).toBe('button');

    // Confirm that hasPermission('manager', 'REJECT_ORDER') is strictly true
    expect(hasPermission('manager', 'REJECT_ORDER')).toBe(true);
  });

  it('5. Maintains responsive seven-lane KDS navigation bar without disruption', () => {
    stateStore[0] = [];
    stateStore[2] = false;

    const element = KitchenDisplaySystem({ currentRole: 'kitchen' });
    const tabComponents = findComponents(element, (n) => n?.props?.accessibilityRole === 'tab');

    expect(tabComponents).toHaveLength(7);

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

  it('6. Preserves existing order transition authorization rules across staff roles', () => {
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

    // Rider staff
    expect(hasPermission('rider', 'UPDATE_DELIVERY_STATUS')).toBe(true);
    expect(hasPermission('rider', 'ACCEPT_ORDER')).toBe(false);
    expect(hasPermission('rider', 'REJECT_ORDER')).toBe(false);
  });

  it('7. Confirms OperationsApp routing remains stable for authenticated kitchen staff', () => {
    const kitchenStaff: StaffProfile = {
      id: 'staff-kitchen-002',
      email: 'staging-kitchen@aypizza.internal',
      fullName: 'Staging Kitchen Staff',
      phone: '08012345678',
      role: 'kitchen',
    };

    stateStore[0] = false; // authLoading = false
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
  });
});
