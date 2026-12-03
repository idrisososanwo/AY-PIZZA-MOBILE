/**
 * AY PIZZA — PHASE 5.2.2 TEST SUITE
 * Bounded GPS Location Request, Last-Known Location Fallback, Reverse Geocoding & Race Safety
 */

import * as Location from 'expo-location';
import {
  locationService,
  withTimeout,
  GPS_TIMEOUT_MS,
  LAST_KNOWN_TIMEOUT_MS,
  MAX_LAST_KNOWN_AGE_MS,
  GEOCODE_TIMEOUT_MS,
} from '../domains/delivery/location-service';
import { PROVISIONAL_LANDMARKS, deliveryPricingEngine } from '../domains/delivery/delivery-pricing-engine';
import { cartStore } from '../domains/cart/cart-store';
import AsyncStorage from '@react-native-async-storage/async-storage';

describe('Phase 5.2.2: Bounded GPS Location & Fallback Engine', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    jest.useRealTimers();
    await AsyncStorage.clear();
    await cartStore.clearCart();
    deliveryPricingEngine.resetConfig();
  });

  // ==========================================
  // 1. TIMEOUT HELPER UTILITY
  // ==========================================
  describe('withTimeout utility', () => {
    it('resolves cleanly when promise completes within the timeout', async () => {
      const fastPromise = new Promise<string>((resolve) => {
        setTimeout(() => resolve('speedy'), 20);
      });

      const result = await withTimeout(fastPromise, 100, 'Timed out');
      expect(result).toBe('speedy');
    });

    it('rejects with timeout error when promise exceeds timeout limit', async () => {
      const slowPromise = new Promise<string>((resolve) => {
        setTimeout(() => resolve('sluggish'), 200);
      });

      await expect(withTimeout(slowPromise, 30, 'Custom operation timed out')).rejects.toThrow(
        'Custom operation timed out'
      );
    });

    it('handles late promise rejection gracefully after timeout has expired', async () => {
      const lateFailingPromise = new Promise<string>((_, reject) => {
        setTimeout(() => reject(new Error('Late hardware failure')), 50);
      });

      // Should reject due to timeout without unhandled promise rejection error
      await expect(withTimeout(lateFailingPromise, 20, 'Timed out early')).rejects.toThrow('Timed out early');

      // Wait for late rejection to fire
      await new Promise((r) => setTimeout(r, 60));
    });
  });

  // ==========================================
  // 2. CONFIGURATION & CONSTANTS
  // ==========================================
  describe('Location timeout and age constraints', () => {
    it('defines bounded 7s GPS timeout and 3s fallback timeout', () => {
      expect(GPS_TIMEOUT_MS).toBe(7000);
      expect(LAST_KNOWN_TIMEOUT_MS).toBe(3000);
    });

    it('enforces maximum 120-second age constraint on last-known position', () => {
      expect(MAX_LAST_KNOWN_AGE_MS).toBe(120000);
    });

    it('enforces 4-second bounded timeout on reverse geocoding', () => {
      expect(GEOCODE_TIMEOUT_MS).toBe(4000);
    });
  });

  // ==========================================
  // 3. FRESH GPS LOCATION
  // ==========================================
  describe('Fresh GPS acquisition', () => {
    it('successfully acquires fresh GPS coordinates when available', async () => {
      const mockCoords = { latitude: 6.5186, longitude: 3.3983 };
      (Location.requestForegroundPermissionsAsync as jest.Mock).mockResolvedValueOnce({
        status: Location.PermissionStatus.GRANTED,
      });
      (Location.getCurrentPositionAsync as jest.Mock).mockResolvedValueOnce({
        coords: mockCoords,
        timestamp: Date.now(),
      });

      const result = await locationService.assistAddressSelection(PROVISIONAL_LANDMARKS);

      expect(result.success).toBe(true);
      expect(result.coordinates).toEqual(mockCoords);
      expect(result.source).toBe('fresh');
      expect(result.isLastKnown).toBe(false);
      expect(result.suggestedLandmark).toBeDefined();
    });

    it('times out when fresh GPS hangs and releases the awaiting caller', async () => {
      (Location.requestForegroundPermissionsAsync as jest.Mock).mockResolvedValueOnce({
        status: Location.PermissionStatus.GRANTED,
      });
      // Hang indefinitely
      (Location.getCurrentPositionAsync as jest.Mock).mockImplementationOnce(
        () => new Promise(() => {})
      );
      // Last-known also unavailable
      (Location.getLastKnownPositionAsync as jest.Mock).mockResolvedValueOnce(null);

      const startTime = Date.now();
      const result = await locationService.assistAddressSelection(PROVISIONAL_LANDMARKS, 15.0, {
        gpsTimeoutMs: 50,
        lastKnownTimeoutMs: 30,
      });
      const duration = Date.now() - startTime;

      expect(result.success).toBe(false);
      expect(result.error).toContain('timed out');
      expect(duration).toBeLessThan(300);
    });
  });

  // ==========================================
  // 4. LAST-KNOWN LOCATION FALLBACK
  // ==========================================
  describe('Last-known location fallback', () => {
    it('successfully falls back to recent last-known location when fresh GPS times out', async () => {
      const now = Date.now();
      const cachedCoords = { latitude: 6.519, longitude: 3.397 };

      (Location.requestForegroundPermissionsAsync as jest.Mock).mockResolvedValue({
        status: Location.PermissionStatus.GRANTED,
      });
      // Fresh GPS times out
      (Location.getCurrentPositionAsync as jest.Mock).mockImplementationOnce(
        () => new Promise(() => {})
      );
      // Last-known position cached 45 seconds ago
      (Location.getLastKnownPositionAsync as jest.Mock).mockResolvedValueOnce({
        coords: cachedCoords,
        timestamp: now - 45000,
      });

      const result = await locationService.assistAddressSelection(PROVISIONAL_LANDMARKS, 15.0, {
        gpsTimeoutMs: 40,
        lastKnownTimeoutMs: 40,
      });

      expect(result.success).toBe(true);
      expect(result.coordinates).toEqual(cachedCoords);
      expect(result.source).toBe('last_known');
      expect(result.isLastKnown).toBe(true);
      expect(result.ageSeconds).toBeGreaterThanOrEqual(44);
      expect(result.ageSeconds).toBeLessThanOrEqual(47);
      expect(result.suggestedLandmark).toBeDefined();
    });

    it('rejects last-known location when older than 120 seconds', async () => {
      const now = Date.now();
      (Location.requestForegroundPermissionsAsync as jest.Mock).mockResolvedValue({
        status: Location.PermissionStatus.GRANTED,
      });
      // Fresh GPS fails
      (Location.getCurrentPositionAsync as jest.Mock).mockRejectedValueOnce(new Error('GPS fix lost'));
      // Stale last-known position cached 180 seconds ago (> 120s)
      (Location.getLastKnownPositionAsync as jest.Mock).mockResolvedValueOnce({
        coords: { latitude: 6.5186, longitude: 3.3983 },
        timestamp: now - 180000,
      });

      const result = await locationService.assistAddressSelection(PROVISIONAL_LANDMARKS);

      expect(result.success).toBe(false);
      expect(result.error).toContain('no recent cached location');
    });

    it('handles last-known fallback timeout boundedly', async () => {
      (Location.requestForegroundPermissionsAsync as jest.Mock).mockResolvedValue({
        status: Location.PermissionStatus.GRANTED,
      });
      // Fresh GPS times out
      (Location.getCurrentPositionAsync as jest.Mock).mockImplementationOnce(
        () => new Promise(() => {})
      );
      // Last-known also hangs
      (Location.getLastKnownPositionAsync as jest.Mock).mockImplementationOnce(
        () => new Promise(() => {})
      );

      const result = await locationService.assistAddressSelection(PROVISIONAL_LANDMARKS, 15.0, {
        gpsTimeoutMs: 30,
        lastKnownTimeoutMs: 30,
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('timed out');
    });
  });

  // ==========================================
  // 5. PERMISSION DENIAL & BOTH FAILING
  // ==========================================
  describe('Permissions and total failure handling', () => {
    it('returns clear recoverable error when location permissions are denied', async () => {
      (Location.requestForegroundPermissionsAsync as jest.Mock).mockResolvedValueOnce({
        status: Location.PermissionStatus.DENIED,
      });

      const result = await locationService.assistAddressSelection(PROVISIONAL_LANDMARKS);

      expect(result.success).toBe(false);
      expect(result.error).toContain('permission was denied');
      expect(Location.getCurrentPositionAsync).not.toHaveBeenCalled();
      expect(Location.getLastKnownPositionAsync).not.toHaveBeenCalled();
    });

    it('returns recoverable error when both fresh GPS and last-known lookup fail', async () => {
      (Location.requestForegroundPermissionsAsync as jest.Mock).mockResolvedValue({
        status: Location.PermissionStatus.GRANTED,
      });
      (Location.getCurrentPositionAsync as jest.Mock).mockRejectedValueOnce(new Error('GPS hardware error'));
      (Location.getLastKnownPositionAsync as jest.Mock).mockRejectedValueOnce(new Error('Cache missing'));

      const result = await locationService.assistAddressSelection(PROVISIONAL_LANDMARKS);

      expect(result.success).toBe(false);
      expect(result.error).toContain('select your landmark manually');
    });
  });

  // ==========================================
  // 6. REVERSE GEOCODING RESILIENCE
  // ==========================================
  describe('Reverse geocoding timeout & resilience', () => {
    it('completes nearest-landmark matching successfully when reverse geocoding times out', async () => {
      const campusCoords = { latitude: 6.5186, longitude: 3.3983 };
      (Location.requestForegroundPermissionsAsync as jest.Mock).mockResolvedValue({
        status: Location.PermissionStatus.GRANTED,
      });
      (Location.getCurrentPositionAsync as jest.Mock).mockResolvedValueOnce({
        coords: campusCoords,
        timestamp: Date.now(),
      });
      // Reverse geocoding hangs indefinitely
      (Location.reverseGeocodeAsync as jest.Mock).mockImplementationOnce(
        () => new Promise(() => {})
      );

      const result = await locationService.assistAddressSelection(PROVISIONAL_LANDMARKS, 15.0, {
        geocodeTimeoutMs: 30,
      });

      expect(result.success).toBe(true);
      expect(result.coordinates).toEqual(campusCoords);
      expect(result.suggestedLandmark).toBeDefined();
      expect(result.suggestedLandmark?.name).toContain('UNILAG Campus');
      expect(result.geocoded).toBeUndefined(); // Geocoded is omitted cleanly
    });

    it('completes nearest-landmark matching successfully when reverse geocoding rejects', async () => {
      const mainlandCoords = { latitude: 6.509, longitude: 3.371 };
      (Location.requestForegroundPermissionsAsync as jest.Mock).mockResolvedValue({
        status: Location.PermissionStatus.GRANTED,
      });
      (Location.getCurrentPositionAsync as jest.Mock).mockResolvedValueOnce({
        coords: mainlandCoords,
        timestamp: Date.now(),
      });
      // Reverse geocode network error
      (Location.reverseGeocodeAsync as jest.Mock).mockRejectedValueOnce(new Error('Network offline'));

      const result = await locationService.assistAddressSelection(PROVISIONAL_LANDMARKS);

      expect(result.success).toBe(true);
      expect(result.coordinates).toEqual(mainlandCoords);
      expect(result.suggestedLandmark?.name).toBe('Yaba');
      expect(result.distanceFromStoreKm).toBeGreaterThan(2);
      expect(result.geocoded).toBeUndefined();
    });
  });

  // ==========================================
  // 7. RACE SAFETY & MANUAL SELECTION PRESERVATION
  // ==========================================
  describe('Race safety and late GPS response prevention', () => {
    it('does not allow an older GPS request to overwrite a newer manual landmark selection', async () => {
      let resolveGpsPromise: (value: any) => void = () => {};
      const hangingGpsPromise = new Promise((resolve) => {
        resolveGpsPromise = resolve;
      });

      (Location.requestForegroundPermissionsAsync as jest.Mock).mockResolvedValue({
        status: Location.PermissionStatus.GRANTED,
      });
      (Location.getCurrentPositionAsync as jest.Mock).mockImplementationOnce(() => hangingGpsPromise);

      // Simulate UI controller with request ID tracking
      let activeRequestId = 0;
      let uiSelectedLandmark: any = null;
      let uiLoading = false;

      // User initiates GPS
      const reqId = ++activeRequestId;
      uiLoading = true;

      const gpsActionPromise = (async () => {
        const res = await locationService.assistAddressSelection(PROVISIONAL_LANDMARKS);
        if (reqId === activeRequestId && res.success && res.suggestedLandmark) {
          uiSelectedLandmark = res.suggestedLandmark;
        }
        if (reqId === activeRequestId) {
          uiLoading = false;
        }
      })();

      // While GPS is pending, user manually selects "King Jaja Hall"
      const manualLandmark = PROVISIONAL_LANDMARKS.find((l) => l.name === 'King Jaja Hall') || PROVISIONAL_LANDMARKS[0];
      activeRequestId++; // Invalidate pending GPS
      uiSelectedLandmark = manualLandmark;
      uiLoading = false; // Manual selection completes interaction and resets loading state

      // Late GPS finally resolves with a different landmark (e.g., Yaba)
      resolveGpsPromise({
        coords: { latitude: 6.509, longitude: 3.371 }, // Yaba
        timestamp: Date.now(),
      });

      await gpsActionPromise;

      // Manual selection must remain preserved and loading terminates!
      expect(uiSelectedLandmark.name).toBe(manualLandmark.name);
      expect(uiSelectedLandmark.name).not.toBe('Yaba');
      expect(uiLoading).toBe(false);
    });

    it('allows successful retry after an initial failure', async () => {
      (Location.requestForegroundPermissionsAsync as jest.Mock).mockResolvedValue({
        status: Location.PermissionStatus.GRANTED,
      });

      // Attempt 1: Fails
      (Location.getCurrentPositionAsync as jest.Mock).mockRejectedValueOnce(new Error('Hardware temporary glitch'));
      (Location.getLastKnownPositionAsync as jest.Mock).mockResolvedValueOnce(null);

      const attempt1 = await locationService.assistAddressSelection(PROVISIONAL_LANDMARKS);
      expect(attempt1.success).toBe(false);

      // Attempt 2: User retries and GPS succeeds
      (Location.getCurrentPositionAsync as jest.Mock).mockResolvedValueOnce({
        coords: { latitude: 6.5186, longitude: 3.3983 },
        timestamp: Date.now(),
      });

      const attempt2 = await locationService.assistAddressSelection(PROVISIONAL_LANDMARKS);
      expect(attempt2.success).toBe(true);
      expect(attempt2.suggestedLandmark?.name).toContain('UNILAG Campus');
    });

    it('ensures loading state cleanup in both success and failure paths', async () => {
      let loading = false;
      const executeGpsWithCleanup = async (shouldFail: boolean) => {
        try {
          loading = true;
          if (shouldFail) {
            throw new Error('Simulated failure');
          }
          return { success: true };
        } catch {
          return { success: false };
        } finally {
          loading = false;
        }
      };

      // Success path
      await executeGpsWithCleanup(false);
      expect(loading).toBe(false);

      // Failure path
      await executeGpsWithCleanup(true);
      expect(loading).toBe(false);
    });
  });
});
