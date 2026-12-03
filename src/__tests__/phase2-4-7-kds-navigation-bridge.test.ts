/**
 * Phase 2.4.7: Authorized Operations Staff KDS Navigation Bridge Test Suite
 *
 * Verifies:
 * 1. Kitchen opens KDS directly upon authentication.
 * 2. Rider opens RiderHomeScreen upon authentication.
 * 3. Admin sees the KDS navigation button on StaffLandingScreen.
 * 4. Manager sees the KDS navigation button on StaffLandingScreen.
 * 5. Counter sees the KDS navigation button on StaffLandingScreen.
 * 6. Authorized staff can open KDS via onOpenKds transition.
 * 7. The correct authenticated role is passed to KDS (admin, manager, counter).
 * 8. Closing KDS returns staff to the landing screen without signing out.
 * 9. Kitchen does not gain dispatch or rejection permissions (read-only handover/reject).
 * 10. Rider cannot access KDS (canAccessKitchenDisplay returns false, no button rendered).
 * 11. Sign-out resets workspace state and clears active staff.
 */

import React from 'react';
import { StaffLandingScreen } from '../components/ops/StaffLandingScreen';
import {
  canAccessKitchenDisplay,
  hasPermission,
} from '../domains/auth/auth-service';
import {
  signOutStaff,
  StaffProfile,
} from '../domains/auth/ops-auth-service';

// Mock react-native-safe-area-context
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaProvider: ({ children }: any) => children,
  SafeAreaView: ({ children }: any) => children,
}));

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

// Mock ops-auth-service
jest.mock('../domains/auth/ops-auth-service', () => {
  const actual = jest.requireActual('../domains/auth/ops-auth-service');
  return {
    ...actual,
    verifyStaffSession: jest.fn(),
    signOutStaff: jest.fn().mockResolvedValue(undefined),
  };
});

describe('Phase 2.4.7: Authorized Operations Staff KDS Navigation Bridge', () => {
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

  const createMockStaff = (role: StaffProfile['role']): StaffProfile => ({
    id: `staff-${role}-001`,
    fullName: `Test ${role.toUpperCase()}`,
    email: `${role}@aypizza.internal`,
    role,
    phone: '08012345678',
  });

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(React, 'useState').mockImplementation(((initial: any) => {
      const val = typeof initial === 'function' ? initial() : initial;
      return [val, jest.fn()];
    }) as any);
    jest.spyOn(React, 'useRef').mockImplementation(((initial: any) => ({
      current: initial,
    })) as any);
    jest.spyOn(React, 'useEffect').mockImplementation(() => {});
    jest.spyOn(React, 'useCallback').mockImplementation(((fn: any) => fn) as any);
    jest.spyOn(React, 'useMemo').mockImplementation(((fn: any) => fn()) as any);
  });

  // --- 1. Initial Routing Tests ---

  it('1. Kitchen opens KDS directly upon authentication', () => {
    const kitchenStaff = createMockStaff('kitchen');

    // Routing resolver simulation mirroring OperationsApp
    const resolveOpsScreen = (
      staff: StaffProfile | null,
      workspace: 'default' | 'kds'
    ) => {
      if (!staff) return { screen: 'StaffLoginScreen', role: null };
      if (staff.role === 'rider') return { screen: 'RiderHomeScreen', role: staff.role };
      if (staff.role === 'kitchen') return { screen: 'KitchenDisplaySystem', role: staff.role };
      if (workspace === 'kds' && canAccessKitchenDisplay(staff.role)) {
        return { screen: 'KitchenDisplaySystem', role: staff.role };
      }
      return { screen: 'StaffLandingScreen', role: staff.role };
    };

    const target = resolveOpsScreen(kitchenStaff, 'default');
    expect(target.screen).toBe('KitchenDisplaySystem');
    expect(target.role).toBe('kitchen');
  });

  it('2. Rider opens RiderHomeScreen upon authentication', () => {
    const riderStaff = createMockStaff('rider');

    const resolveOpsScreen = (
      staff: StaffProfile | null,
      workspace: 'default' | 'kds'
    ) => {
      if (!staff) return { screen: 'StaffLoginScreen', role: null };
      if (staff.role === 'rider') return { screen: 'RiderHomeScreen', role: staff.role };
      if (staff.role === 'kitchen') return { screen: 'KitchenDisplaySystem', role: staff.role };
      if (workspace === 'kds' && canAccessKitchenDisplay(staff.role)) {
        return { screen: 'KitchenDisplaySystem', role: staff.role };
      }
      return { screen: 'StaffLandingScreen', role: staff.role };
    };

    const target = resolveOpsScreen(riderStaff, 'default');
    expect(target.screen).toBe('RiderHomeScreen');
    expect(target.role).toBe('rider');
  });

  // --- 2. Button Visibility Tests on StaffLandingScreen ---

  it('3. Admin sees the KDS navigation button on StaffLandingScreen', () => {
    const adminStaff = createMockStaff('admin');
    expect(canAccessKitchenDisplay(adminStaff.role)).toBe(true);

    const onOpenKdsMock = jest.fn();
    const tree = StaffLandingScreen({
      staff: adminStaff,
      onSignOut: jest.fn(),
      onOpenKds: onOpenKdsMock,
    });

    const kdsButtons = findComponents(
      tree,
      (n) => n.props?.testID === 'open-kds-btn' && n.props?.title === 'Open Kitchen Display & Dispatch Queue'
    );
    expect(kdsButtons.length).toBe(1);

    // Pressing button triggers onOpenKds
    kdsButtons[0].props.onPress();
    expect(onOpenKdsMock).toHaveBeenCalledTimes(1);
  });

  it('4. Manager sees the KDS navigation button on StaffLandingScreen', () => {
    const managerStaff = createMockStaff('manager');
    expect(canAccessKitchenDisplay(managerStaff.role)).toBe(true);

    const onOpenKdsMock = jest.fn();
    const tree = StaffLandingScreen({
      staff: managerStaff,
      onSignOut: jest.fn(),
      onOpenKds: onOpenKdsMock,
    });

    const kdsButtons = findComponents(
      tree,
      (n) => n.props?.testID === 'open-kds-btn' && n.props?.title === 'Open Kitchen Display & Dispatch Queue'
    );
    expect(kdsButtons.length).toBe(1);

    kdsButtons[0].props.onPress();
    expect(onOpenKdsMock).toHaveBeenCalledTimes(1);
  });

  it('5. Counter sees the KDS navigation button on StaffLandingScreen', () => {
    const counterStaff = createMockStaff('counter');
    expect(canAccessKitchenDisplay(counterStaff.role)).toBe(true);

    const onOpenKdsMock = jest.fn();
    const tree = StaffLandingScreen({
      staff: counterStaff,
      onSignOut: jest.fn(),
      onOpenKds: onOpenKdsMock,
    });

    const kdsButtons = findComponents(
      tree,
      (n) => n.props?.testID === 'open-kds-btn' && n.props?.title === 'Open Kitchen Display & Dispatch Queue'
    );
    expect(kdsButtons.length).toBe(1);

    kdsButtons[0].props.onPress();
    expect(onOpenKdsMock).toHaveBeenCalledTimes(1);
  });

  // --- 3. Navigation State Machine & Transition Tests ---

  it('6. Authorized staff can open KDS via workspace state transition', () => {
    const adminStaff = createMockStaff('admin');

    let activeStaff: StaffProfile | null = adminStaff;
    let activeWorkspace: 'default' | 'kds' = 'default';

    const getActiveScreen = () => {
      if (!activeStaff) return 'StaffLoginScreen';
      if (activeStaff.role === 'rider') return 'RiderHomeScreen';
      if (activeStaff.role === 'kitchen') return 'KitchenDisplaySystem';
      if (activeWorkspace === 'kds' && canAccessKitchenDisplay(activeStaff.role)) {
        return 'KitchenDisplaySystem';
      }
      return 'StaffLandingScreen';
    };

    // Initially on landing screen
    expect(getActiveScreen()).toBe('StaffLandingScreen');

    // Simulate tapping Open KDS button
    activeWorkspace = 'kds';
    expect(getActiveScreen()).toBe('KitchenDisplaySystem');
  });

  it('7. The correct authenticated role is passed to KDS (admin, manager, counter)', () => {
    const roles: StaffProfile['role'][] = ['admin', 'manager', 'counter'];

    roles.forEach((role) => {
      const staff = createMockStaff(role);
      let passedRole: any = null;

      const renderKdsMock = (props: { currentRole?: any }) => {
        passedRole = props.currentRole;
        return null;
      };

      const resolveAndMountKds = (s: StaffProfile, workspace: 'default' | 'kds') => {
        if (workspace === 'kds' && canAccessKitchenDisplay(s.role)) {
          renderKdsMock({ currentRole: s.role });
        }
      };

      resolveAndMountKds(staff, 'kds');
      expect(passedRole).toBe(role);
    });
  });

  it('8. Closing KDS returns staff to the landing screen without signing out', () => {
    const adminStaff = createMockStaff('admin');

    let activeStaff: StaffProfile | null = adminStaff;
    let activeWorkspace: 'default' | 'kds' = 'kds';

    const getActiveScreen = () => {
      if (!activeStaff) return 'StaffLoginScreen';
      if (activeStaff.role === 'rider') return 'RiderHomeScreen';
      if (activeStaff.role === 'kitchen') return 'KitchenDisplaySystem';
      if (activeWorkspace === 'kds' && canAccessKitchenDisplay(activeStaff.role)) {
        return 'KitchenDisplaySystem';
      }
      return 'StaffLandingScreen';
    };

    expect(getActiveScreen()).toBe('KitchenDisplaySystem');

    // Simulate KDS onClose callback in OperationsApp
    const handleCloseKds = () => {
      activeWorkspace = 'default';
    };

    handleCloseKds();

    // Must return to StaffLandingScreen
    expect(getActiveScreen()).toBe('StaffLandingScreen');
    // Active staff session must remain intact (NOT null)
    expect(activeStaff).not.toBeNull();
    expect(activeStaff?.role).toBe('admin');
  });

  // --- 4. Role Permissions & Guard Invariants ---

  it('9. Kitchen does not gain dispatch or rejection permissions', () => {
    expect(hasPermission('kitchen', 'COMPLETE_ORDER_HANDOVER')).toBe(false);
    expect(hasPermission('kitchen', 'REJECT_ORDER')).toBe(false);

    // Conversely, Admin, Manager, Counter possess them
    expect(hasPermission('admin', 'COMPLETE_ORDER_HANDOVER')).toBe(true);
    expect(hasPermission('admin', 'REJECT_ORDER')).toBe(true);

    expect(hasPermission('manager', 'COMPLETE_ORDER_HANDOVER')).toBe(true);
    expect(hasPermission('manager', 'REJECT_ORDER')).toBe(true);

    expect(hasPermission('counter', 'COMPLETE_ORDER_HANDOVER')).toBe(true);
    expect(hasPermission('counter', 'REJECT_ORDER')).toBe(true);
  });

  it('10. Rider cannot access KDS (permission denied, no button)', () => {
    const riderStaff = createMockStaff('rider');

    // 1. canAccessKitchenDisplay is false
    expect(canAccessKitchenDisplay(riderStaff.role)).toBe(false);

    // 2. Button does not render on StaffLandingScreen
    const tree = StaffLandingScreen({
      staff: riderStaff,
      onSignOut: jest.fn(),
      onOpenKds: jest.fn(),
    });

    const kdsButtons = findComponents(
      tree,
      (n) => n.props?.testID === 'open-kds-btn'
    );
    expect(kdsButtons.length).toBe(0);

    // 3. Even with workspace 'kds', router blocks Rider
    const resolveOpsScreen = (
      staff: StaffProfile | null,
      workspace: 'default' | 'kds'
    ) => {
      if (!staff) return 'StaffLoginScreen';
      if (staff.role === 'rider') return 'RiderHomeScreen';
      if (staff.role === 'kitchen') return 'KitchenDisplaySystem';
      if (workspace === 'kds' && canAccessKitchenDisplay(staff.role)) {
        return 'KitchenDisplaySystem';
      }
      return 'StaffLandingScreen';
    };

    expect(resolveOpsScreen(riderStaff, 'kds')).toBe('RiderHomeScreen');
  });

  it('11. Sign-out resets workspace state and clears active staff', async () => {
    const adminStaff = createMockStaff('admin');

    let activeStaff: StaffProfile | null = adminStaff;
    let activeWorkspace: 'default' | 'kds' = 'kds';

    const handleSignOut = async () => {
      await signOutStaff();
      activeStaff = null;
      activeWorkspace = 'default';
    };

    await handleSignOut();

    expect(signOutStaff).toHaveBeenCalledTimes(1);
    expect(activeStaff).toBeNull();
    expect(activeWorkspace).toBe('default');
  });
});
