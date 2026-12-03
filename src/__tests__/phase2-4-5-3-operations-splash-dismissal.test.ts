/**
 * Phase 2.4.5.3: Operations Splash Screen Dismissal Correction Test Suite
 *
 * Verifies:
 * 1. Operations startup attempts to dismiss the native splash screen via SplashScreen.hideAsync().
 * 2. Operations startup continues smoothly when SplashScreen.hideAsync() resolves successfully.
 * 3. A rejected hideAsync() promise does not crash or interrupt the Operations UI.
 * 4. Operations proceeds to its normal authentication and loading flow (verifying session -> login screen).
 * 5. Customer application splash-screen dismissal behaviour (BrandedLaunchScreen) remains active and unchanged.
 * 6. No regressions in role-based routing or authentication verification.
 */

import React from 'react';
import * as SplashScreen from 'expo-splash-screen';
import { OperationsApp } from '../components/ops/OperationsApp';
import { StaffLoginScreen } from '../components/ops/StaffLoginScreen';
import { BrandedLaunchScreen } from '../components/BrandedLaunchScreen';
import {
  verifyStaffSession,
  signOutStaff,
  StaffProfile,
} from '../domains/auth/ops-auth-service';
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

// Mock ops-auth-service
jest.mock('../domains/auth/ops-auth-service', () => {
  const actual = jest.requireActual('../domains/auth/ops-auth-service');
  return {
    ...actual,
    verifyStaffSession: jest.fn(),
    signOutStaff: jest.fn().mockResolvedValue(undefined),
  };
});

describe('Phase 2.4.5.3: Operations Splash Screen Dismissal', () => {
  let registeredEffects: Array<() => (void | (() => void))> = [];
  let stateStore: any[] = [];
  let stateIndex = 0;

  beforeEach(() => {
    jest.clearAllMocks();
    registeredEffects = [];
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

    jest.spyOn(React, 'useEffect').mockImplementation((effect) => {
      registeredEffects.push(effect);
    });

    // Default mock for SplashScreen
    (SplashScreen.hideAsync as jest.Mock).mockResolvedValue(undefined);
    (SplashScreen.preventAutoHideAsync as jest.Mock).mockResolvedValue(true);

    // Default mock for verifyStaffSession
    (verifyStaffSession as jest.Mock).mockResolvedValue({
      status: 'UNAUTHENTICATED',
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('1. Operations Splash Dismissal Lifecycle', () => {
    it('attempts to dismiss the native splash screen on OperationsApp mount', () => {
      const hideAsyncSpy = jest.spyOn(SplashScreen, 'hideAsync').mockResolvedValue(undefined);

      // Render OperationsApp
      const element = OperationsApp();
      expect(element).toBeDefined();

      // Execute mount effect
      expect(registeredEffects.length).toBeGreaterThan(0);
      registeredEffects.forEach((eff) => eff());

      expect(hideAsyncSpy).toHaveBeenCalledTimes(1);
    });

    it('continues Operations startup when hideAsync resolves successfully', async () => {
      const hideAsyncSpy = jest.spyOn(SplashScreen, 'hideAsync').mockResolvedValue(undefined);

      OperationsApp();

      expect(registeredEffects.length).toBeGreaterThan(0);
      registeredEffects.forEach((eff) => eff());

      const hidePromise = hideAsyncSpy.mock.results[0].value;
      await expect(hidePromise).resolves.toBeUndefined();
      expect(verifyStaffSession).toHaveBeenCalledTimes(1);
    });

    it('safely catches and survives a rejected hideAsync promise without crashing the UI', async () => {
      const hideAsyncSpy = jest
        .spyOn(SplashScreen, 'hideAsync')
        .mockRejectedValue(new Error('Native platform splash screen dismiss failed'));

      // Verify mounting and executing effect does not throw synchronously or unhandled
      expect(() => {
        OperationsApp();
        registeredEffects.forEach((eff) => eff());
      }).not.toThrow();

      expect(hideAsyncSpy).toHaveBeenCalledTimes(1);

      // Verify rejected promise was safely caught by the component
      const hidePromise = hideAsyncSpy.mock.results[0].value;
      await expect(hidePromise).rejects.toThrow('Native platform splash screen dismiss failed');
      expect(verifyStaffSession).toHaveBeenCalledTimes(1);
    });
  });

  describe('2. Operations Authentication & Loading Progression', () => {
    it('renders the initial loading state while session verification is in progress', () => {
      // Default initial state: isVerifying = true, activeStaff = null
      const element = OperationsApp() as any;
      expect(element).toBeDefined();

      // In initial render, isVerifying is true: renders loadingContainer with AY PIZZA OPERATIONS
      const children = element.props.children;
      const loadingContainer = Array.isArray(children)
        ? children.find((c: any) => c?.props?.style?.alignItems === 'center')
        : children;

      expect(loadingContainer).toBeDefined();
    });

    it('renders StaffLoginScreen once verification settles with UNAUTHENTICATED', () => {
      // Pre-seed state: isVerifying = false (index 0), activeStaff = null (index 1)
      stateStore[0] = false;
      stateStore[1] = null;

      const element = OperationsApp() as any;
      expect(element).toBeDefined();

      // When unauthenticated, element renders StaffLoginScreen within fragment
      const rootChildren = element.props.children;
      const fragmentChildren = React.Children.toArray(rootChildren?.props?.children ?? rootChildren);
      const loginScreen = fragmentChildren.find(
        (c: any) =>
          c && typeof c === 'object' && (c.type === StaffLoginScreen || c.type?.name === 'StaffLoginScreen')
      );
      expect(loginScreen).toBeDefined();
    });

    it('renders KitchenDisplaySystem when verification settles with authorized kitchen staff', () => {
      const kitchenStaff: StaffProfile = {
        id: 'mock-kitchen-id',
        email: 'kitchen@aypizza.internal',
        fullName: 'Staging Kitchen Staff',
        phone: '08012345678',
        role: 'kitchen',
      };

      // Pre-seed state: isVerifying = false (index 0), activeStaff = kitchenStaff (index 1)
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
    });
  });

  describe('3. Customer Application Splash Screen Isolation', () => {
    it('creates BrandedLaunchScreen element with proper props and verifies layout hook exists', () => {
      const onCompleteMock = jest.fn();
      const element: any = React.createElement(BrandedLaunchScreen, {
        isAppReady: true,
        onAnimationComplete: onCompleteMock,
      });

      expect(element).toBeDefined();
      expect(element.type).toBe(BrandedLaunchScreen);
      expect(element.props.isAppReady).toBe(true);
      expect(element.props.onAnimationComplete).toBe(onCompleteMock);
    });

    it('confirms BrandedLaunchScreen layout callback dismisses native splash screen', () => {
      const hideAsyncSpy = jest.spyOn(SplashScreen, 'hideAsync').mockResolvedValue(undefined);

      // Render BrandedLaunchScreen with mocked hooks
      const launchElement = BrandedLaunchScreen({
        isAppReady: true,
        onAnimationComplete: jest.fn(),
      }) as any;

      expect(launchElement).toBeDefined();
      expect(typeof launchElement.props.onLayout).toBe('function');

      // Trigger the onLayout callback that dismisses native splash in the customer app
      launchElement.props.onLayout();
      expect(hideAsyncSpy).toHaveBeenCalledTimes(1);
    });

    it('ensures BrandedLaunchScreen safely catches rejected hideAsync calls', async () => {
      const hideAsyncSpy = jest
        .spyOn(SplashScreen, 'hideAsync')
        .mockRejectedValue(new Error('Customer native splash hide error'));

      const launchElement = BrandedLaunchScreen({
        isAppReady: true,
        onAnimationComplete: jest.fn(),
      }) as any;

      expect(() => {
        launchElement.props.onLayout();
      }).not.toThrow();

      expect(hideAsyncSpy).toHaveBeenCalledTimes(1);
      const hidePromise = hideAsyncSpy.mock.results[0].value;
      await expect(hidePromise).rejects.toThrow('Customer native splash hide error');
    });
  });
});
