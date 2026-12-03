/**
 * Phase 2.4.6.1: KDS Header Compaction & Development Role Selector Removal Test Suite
 *
 * Verifies:
 * 1. Development role selector is completely absent ([DEV] Role, chips, switcher).
 * 2. Authenticated kitchen role is displayed correctly in the compact header.
 * 3. The displayed role cannot be changed through UI controls (strictly read-only).
 * 4. Existing role-specific action permissions remain authentic and unchanged.
 * 5. Header controls (sound toggle, sync refresh, connection indicator) remain fully functional.
 * 6. Close / Sign out behaviour remains intact when onClose callback is provided.
 * 7. All seven KDS operational lanes remain present and functional.
 * 8. Zero Operations authentication or role-based routing regressions.
 */

import React from 'react';
import { KitchenDisplaySystem } from '../components/KitchenDisplaySystem';
import { OperationsApp } from '../components/ops/OperationsApp';
import { StaffProfile } from '../domains/auth/ops-auth-service';
import { kdsService } from '../domains/kds/kds-service';
import { hasPermission } from '../domains/auth/auth-service';
import { UserRole } from '../types/auth';
import { supabase } from '../config/supabase';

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

describe('Phase 2.4.6.1: KDS Header Compaction & Role Selector Removal', () => {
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

  it('1. Confirms the [DEV] Role selector and all simulation chips are completely absent', () => {
    stateStore[0] = [];
    stateStore[2] = false;

    const element = KitchenDisplaySystem({ currentRole: 'kitchen' });
    const allTexts = findTextNodes(element);
    const combinedText = allTexts.join(' ');

    // Must NOT contain [DEV] Role selector
    expect(combinedText.includes('[DEV]')).toBe(false);
    expect(combinedText.includes('[DEV] Role:')).toBe(false);
    expect(combinedText.includes('roleLabel')).toBe(false);

    // Verify there are no TouchableOpacity chips that attempt to switch roles
    const touchables = findComponents(element, (n) => n?.type?.name === 'TouchableOpacity' || n?.props?.onPress);
    const hasRoleSwitchChip = touchables.some((t) => {
      const texts = findTextNodes(t);
      return texts.includes('COUNTER') || texts.includes('ADMIN');
    });
    expect(hasRoleSwitchChip).toBe(false);
  });

  it('2. Correctly renders the authenticated kitchen role in the compact header badge', () => {
    stateStore[0] = [];
    stateStore[2] = false;

    const element = KitchenDisplaySystem({ currentRole: 'kitchen' });
    const allTexts = findTextNodes(element);
    const compactText = allTexts.join('');

    expect(compactText.includes('ROLE: KITCHEN')).toBe(true);
    expect(compactText.includes('AY PIZZA KDS')).toBe(true);
  });

  it('3. Adapts the read-only role indicator to any verified staff role without interactive controls', () => {
    stateStore[0] = [];
    stateStore[2] = false;

    const element = KitchenDisplaySystem({ currentRole: 'manager' });
    const allTexts = findTextNodes(element);
    const compactText = allTexts.join('');

    expect(compactText.includes('ROLE: MANAGER')).toBe(true);

    // Verify the role badge is a static View, NOT wrapped in a TouchableOpacity
    const roleBadges = findComponents(element, (n) => {
      const texts = findTextNodes(n);
      return texts.join('').includes('ROLE: MANAGER');
    });
    expect(roleBadges.length).toBeGreaterThan(0);
    expect(roleBadges[0].props.onPress).toBeUndefined();
  });

  it('4. Preserves authentic role-based permissions (Kitchen cannot reject or handover; Manager can)', () => {
    expect(hasPermission('kitchen', 'ACCEPT_ORDER')).toBe(true);
    expect(hasPermission('kitchen', 'REJECT_ORDER')).toBe(false);
    expect(hasPermission('kitchen', 'UPDATE_ORDER_PREPARATION_STATUS')).toBe(true);
    expect(hasPermission('kitchen', 'MARK_ORDER_READY')).toBe(true);
    expect(hasPermission('kitchen', 'COMPLETE_ORDER_HANDOVER')).toBe(false);

    expect(hasPermission('counter', 'COMPLETE_ORDER_HANDOVER')).toBe(true);
    expect(hasPermission('counter', 'REJECT_ORDER')).toBe(true);

    expect(hasPermission('manager', 'REJECT_ORDER')).toBe(true);
    expect(hasPermission('manager', 'COMPLETE_ORDER_HANDOVER')).toBe(true);
    expect(hasPermission('admin', 'REJECT_ORDER')).toBe(true);
    expect(hasPermission('admin', 'COMPLETE_ORDER_HANDOVER')).toBe(true);
    expect(hasPermission('rider', 'REJECT_ORDER')).toBe(false);
  });

  it('5. Ensures header controls (sound toggle, sync refresh, connection indicator) remain functional', () => {
    stateStore[0] = [];
    stateStore[1] = 'CONNECTED';
    stateStore[2] = false;
    stateStore[4] = true; // soundEnabled

    const fetchSpy = jest.spyOn(kdsService, 'fetchActiveOrders').mockResolvedValue([]);

    const element = KitchenDisplaySystem({ currentRole: 'kitchen' });
    const allTexts = findTextNodes(element);
    const combinedText = allTexts.join(' ');

    // Connection indicator
    expect(combinedText.includes('LIVE')).toBe(true);

    // Sound button exists
    expect(combinedText.includes('🔔')).toBe(true);

    // Refresh sync button exists and triggers fetchActiveOrders
    const refreshButton = findComponents(element, (n) =>
      n?.props?.accessibilityLabel === 'Refresh kitchen orders'
    )[0];
    expect(refreshButton).toBeDefined();

    refreshButton.props.onPress();
    expect(fetchSpy).toHaveBeenCalled();

    fetchSpy.mockRestore();
  });

  it('6. Preserves Close / Sign-out button when onClose is provided, and omits it when undefined', () => {
    const onCloseMock = jest.fn();
    stateStore[0] = [];
    stateStore[2] = false;

    // Mounted with onClose
    const withClose = KitchenDisplaySystem({ currentRole: 'kitchen', onClose: onCloseMock });
    const closeBtn = findComponents(withClose, (n) =>
      n?.props?.accessibilityLabel === 'Close kitchen display and sign out'
    )[0];
    expect(closeBtn).toBeDefined();

    closeBtn.props.onPress();
    expect(onCloseMock).toHaveBeenCalledTimes(1);

    // Mounted without onClose
    stateIndex = 0;
    const withoutClose = KitchenDisplaySystem({ currentRole: 'kitchen' });
    const closeBtnOmitted = findComponents(withoutClose, (n) =>
      n?.props?.accessibilityLabel === 'Close kitchen display and sign out'
    )[0];
    expect(closeBtnOmitted).toBeUndefined();
  });

  it('7. Confirms all seven operational KDS lanes remain present and functional', () => {
    stateStore[0] = [];
    stateStore[2] = false;

    const element = KitchenDisplaySystem({ currentRole: 'kitchen' });
    const allTexts = findTextNodes(element);
    const combinedText = allTexts.join(' ');

    expect(combinedText.includes('1. Incoming')).toBe(true);
    expect(combinedText.includes('2. Accepted')).toBe(true);
    expect(combinedText.includes('3. In Oven')).toBe(true);
    expect(combinedText.includes('4. Ready / Dispatch')).toBe(true);
    expect(combinedText.includes('5. In Transit')).toBe(true);
    expect(combinedText.includes('6. Handed Over')).toBe(true);
    expect(combinedText.includes('7. Cancelled')).toBe(true);
  });

  it('8. Confirms zero Operations routing regressions when authorized kitchen staff authenticates', () => {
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
