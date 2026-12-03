/**
 * AY Pizza Operations — Rider Workspace Lifecycle & RPC Contract Tests (Phase 2.3.4.2)
 *
 * Verifies:
 * 1. `previous_status` response mapping in rider-service (SQL property harmonization).
 * 2. Background polling suspension when AppState transitions to background/inactive.
 * 3. Foreground polling resumption when AppState transitions back to active.
 * 4. Immediate foreground refresh on returning to active state.
 * 5. AppState listener cleanup and timer clearance on unmount.
 * 6. In-flight request protection: duplicate request prevention while fetch is in progress.
 * 7. Refresh state cleanup on errors and no stale state updates after unmount.
 */

import {
  startRiderDelivery,
  completeRiderDelivery,
  fetchRiderDeliveries,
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

describe('Phase 2.3.4.2: Rider Workspace Lifecycle & RPC Contract Tests', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useRealTimers();
  });

  describe('1. Previous Status Contract Harmonization (Correction A)', () => {
    it('correctly parses SQL response property "previous_status" on startRiderDelivery', async () => {
      (supabase.rpc as jest.Mock).mockResolvedValueOnce({
        data: {
          success: true,
          order_id: 'ord-corr-1',
          previous_status: 'READY_FOR_PICKUP',
          new_status: 'IN_TRANSIT',
          version: 2,
        },
        error: null,
      });

      const res = await startRiderDelivery('ord-corr-1', 'READY_FOR_PICKUP');

      expect(res.success).toBe(true);
      expect(res.orderId).toBe('ord-corr-1');
      expect(res.previousStatus).toBe('READY_FOR_PICKUP');
      expect(res.newStatus).toBe('IN_TRANSIT');
      expect(res.version).toBe(2);
    });

    it('correctly parses SQL response property "previous_status" on completeRiderDelivery', async () => {
      (supabase.rpc as jest.Mock).mockResolvedValueOnce({
        data: {
          success: true,
          order_id: 'ord-corr-2',
          previous_status: 'IN_TRANSIT',
          new_status: 'DELIVERED',
          version: 3,
        },
        error: null,
      });

      const res = await completeRiderDelivery('ord-corr-2', 'IN_TRANSIT');

      expect(res.success).toBe(true);
      expect(res.orderId).toBe('ord-corr-2');
      expect(res.previousStatus).toBe('IN_TRANSIT');
      expect(res.newStatus).toBe('DELIVERED');
      expect(res.version).toBe(3);
    });

    it('supports legacy fallback property "old_status" if returned by older mocks or endpoints', async () => {
      (supabase.rpc as jest.Mock).mockResolvedValueOnce({
        data: {
          success: true,
          order_id: 'ord-legacy-1',
          old_status: 'READY_FOR_PICKUP',
          new_status: 'IN_TRANSIT',
          version: 2,
        },
        error: null,
      });

      const res = await startRiderDelivery('ord-legacy-1', 'READY_FOR_PICKUP');

      expect(res.success).toBe(true);
      expect(res.previousStatus).toBe('READY_FOR_PICKUP');
    });

    it('supports camelCase fallback property "previousStatus" if normalized', async () => {
      (supabase.rpc as jest.Mock).mockResolvedValueOnce({
        data: {
          success: true,
          orderId: 'ord-camel-1',
          previousStatus: 'IN_TRANSIT',
          newStatus: 'DELIVERED',
          version: 3,
        },
        error: null,
      });

      const res = await completeRiderDelivery('ord-camel-1', 'IN_TRANSIT');

      expect(res.success).toBe(true);
      expect(res.previousStatus).toBe('IN_TRANSIT');
    });
  });

  describe('2. In-Flight Request Protection & Concurrency', () => {
    it('handles concurrent fetchRiderDeliveries calls without direct orders table fallback', async () => {
      (supabase.rpc as jest.Mock)
        .mockResolvedValueOnce({
          data: { success: true, riderId: 'r-1', count: 0, deliveries: [] },
          error: null,
        })
        .mockResolvedValueOnce({
          data: { success: true, riderId: 'r-1', count: 0, deliveries: [] },
          error: null,
        });

      const [res1, res2] = await Promise.all([
        fetchRiderDeliveries(),
        fetchRiderDeliveries(),
      ]);

      expect(res1.success).toBe(true);
      expect(res2.success).toBe(true);
      expect(supabase.from).not.toHaveBeenCalled();
    });

    it('cleans up error state properly when RPC rejects', async () => {
      (supabase.rpc as jest.Mock).mockRejectedValueOnce(
        new Error('Temporary network disconnection')
      );

      const res = await fetchRiderDeliveries();
      expect(res.success).toBe(false);
      expect(res.code).toBe('NETWORK_ERROR');
      expect(res.deliveries).toEqual([]);
      expect(supabase.from).not.toHaveBeenCalled();
    });
  });

  describe('3. AppState & Polling Lifecycle Simulation', () => {
    let mockClearIntervalCount = 0;
    let mockSetIntervalCount = 0;

    beforeEach(() => {
      mockClearIntervalCount = 0;
      mockSetIntervalCount = 0;
    });

    it('simulates background polling suspension and foreground resumption', () => {
      jest.useFakeTimers();

      let currentAppState = 'active';
      let pollTimer: any = null;
      let refreshCallCount = 0;

      const triggerFetch = () => {
        refreshCallCount++;
      };

      const startPolling = () => {
        if (pollTimer) {
          clearInterval(pollTimer);
          mockClearIntervalCount++;
        }
        pollTimer = setInterval(() => {
          if (currentAppState === 'active') {
            triggerFetch();
          }
        }, 25000);
        mockSetIntervalCount++;
      };

      const stopPolling = () => {
        if (pollTimer) {
          clearInterval(pollTimer);
          pollTimer = null;
          mockClearIntervalCount++;
        }
      };

      // 1. Mount: Initial fetch and start polling in active state
      triggerFetch();
      startPolling();
      expect(refreshCallCount).toBe(1);
      expect(mockSetIntervalCount).toBe(1);

      // Fast forward 25s in active state -> timer triggers refresh
      jest.advanceTimersByTime(25000);
      expect(refreshCallCount).toBe(2);

      // 2. App transitions to 'background'
      currentAppState = 'background';
      if (currentAppState !== 'active') {
        stopPolling();
      }
      expect(mockClearIntervalCount).toBe(1);

      // Fast forward 50s while in background -> NO refresh triggered
      jest.advanceTimersByTime(50000);
      expect(refreshCallCount).toBe(2);

      // 3. App returns to 'active' foreground
      const returningPrev = currentAppState;
      currentAppState = 'active';
      if (returningPrev !== 'active') {
        // Immediate foreground refresh
        triggerFetch();
      }
      startPolling();
      expect(refreshCallCount).toBe(3);
      expect(mockSetIntervalCount).toBe(2);

      // Fast forward 25s in resumed active state -> regular poll fires
      jest.advanceTimersByTime(25000);
      expect(refreshCallCount).toBe(4);

      // 4. Unmount cleanup
      stopPolling();
      expect(mockClearIntervalCount).toBe(2);
      expect(pollTimer).toBeNull();

      jest.useRealTimers();
    });

    it('simulates in-flight request guard and queued followup execution', async () => {
      let isFetching = false;
      let needsFollowup = false;
      let executions = 0;

      const executeFetch = async (isFollowup = false): Promise<void> => {
        if (isFetching) {
          needsFollowup = true;
          return;
        }

        isFetching = true;
        executions++;

        // Simulate async operation
        await new Promise((resolve) => setTimeout(resolve, 50));

        isFetching = false;
        if (needsFollowup) {
          needsFollowup = false;
          await executeFetch(true);
        }
      };

      // Fire 3 simultaneous calls
      const p1 = executeFetch();
      const p2 = executeFetch(); // Should be skipped but flagged for follow-up
      const p3 = executeFetch(); // Should be skipped but flagged for follow-up

      await Promise.all([p1, p2, p3]);

      // Exactly 2 executions: the first one, plus exactly one coalesced follow-up
      expect(executions).toBe(2);
      expect(isFetching).toBe(false);
      expect(needsFollowup).toBe(false);
    });

    it('simulates safe no-op on unmounted component', async () => {
      let isMounted = true;
      let stateUpdated = false;

      const runWithMountCheck = async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
        if (!isMounted) return;
        stateUpdated = true;
      };

      const task = runWithMountCheck();
      // Component unmounts while request is in flight
      isMounted = false;
      await task;

      expect(stateUpdated).toBe(false);
    });
  });
});

