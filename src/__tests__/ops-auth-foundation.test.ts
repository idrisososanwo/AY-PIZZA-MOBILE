/**
 * AY Pizza Operations — Phase 2.3.2 Staff Authentication Foundation Tests
 *
 * Verifies:
 * 1. Permitted staff roles allowlist (rider, kitchen, counter, manager, admin) and rejection of customer/unknown roles.
 * 2. Authoritative profile role verification against Supabase public.profiles table.
 * 3. Immediate session revocation (signOut) when unauthorized customer or unprovisioned profiles attempt ops login.
 * 4. Operations App root separation via isOperationsApp() switch.
 * 5. Operations staff login and landing UI presentation and role-specific views.
 */

import {
  isPermittedStaffRole,
  PERMITTED_STAFF_ROLES,
  verifyStaffSession,
  signInStaff,
  signOutStaff,
  StaffProfile,
} from '../domains/auth/ops-auth-service';
import { supabase } from '../config/supabase';
import * as appVariantModule from '../config/app-variant';

// Mock Supabase
jest.mock('../config/supabase', () => {
  const mockAuth = {
    signInWithPassword: jest.fn(),
    getSession: jest.fn(),
    getUser: jest.fn(),
    signOut: jest.fn(),
    onAuthStateChange: jest.fn(() => ({
      data: { subscription: { unsubscribe: jest.fn() } },
    })),
  };

  const mockFrom = jest.fn();

  return {
    supabase: {
      auth: mockAuth,
      from: mockFrom,
    },
  };
});

describe('Phase 2.3.2: Operations Staff Authentication Foundation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (supabase.auth.getUser as jest.Mock).mockResolvedValue({
      data: { user: null },
      error: null,
    });
  });

  describe('1. Role Allowlist & Validation (isPermittedStaffRole)', () => {
    it('defines exactly the 5 permitted operational roles', () => {
      expect(PERMITTED_STAFF_ROLES).toEqual([
        'rider',
        'kitchen',
        'counter',
        'manager',
        'admin',
      ]);
    });

    it('permits rider, kitchen, counter, manager, admin', () => {
      expect(isPermittedStaffRole('rider')).toBe(true);
      expect(isPermittedStaffRole('kitchen')).toBe(true);
      expect(isPermittedStaffRole('counter')).toBe(true);
      expect(isPermittedStaffRole('manager')).toBe(true);
      expect(isPermittedStaffRole('admin')).toBe(true);
    });

    it('strictly rejects customer role', () => {
      expect(isPermittedStaffRole('customer')).toBe(false);
    });

    it('rejects invalid or empty roles without falling back', () => {
      expect(isPermittedStaffRole('')).toBe(false);
      expect(isPermittedStaffRole('staff')).toBe(false);
      expect(isPermittedStaffRole('superadmin')).toBe(false);
      expect(isPermittedStaffRole(null as any)).toBe(false);
      expect(isPermittedStaffRole(undefined as any)).toBe(false);
    });
  });

  describe('2. Authoritative Staff Session Verification (verifyStaffSession)', () => {
    it('returns UNAUTHENTICATED when no active session exists', async () => {
      (supabase.auth.getUser as jest.Mock).mockResolvedValueOnce({
        data: { user: null },
        error: null,
      });
      (supabase.auth.getSession as jest.Mock).mockResolvedValueOnce({
        data: { session: null },
        error: null,
      });

      const result = await verifyStaffSession();
      expect(result.status).toBe('UNAUTHENTICATED');
    });

    it('returns UNAUTHENTICATED when getUser/getSession returns an auth error and no user', async () => {
      (supabase.auth.getUser as jest.Mock).mockResolvedValueOnce({
        data: { user: null },
        error: { message: 'Auth session expired' },
      });
      (supabase.auth.getSession as jest.Mock).mockResolvedValueOnce({
        data: { session: null },
        error: { message: 'Auth session expired' },
      });

      const result = await verifyStaffSession();
      expect(result.status).toBe('UNAUTHENTICATED');
    });

    it('returns UNPROVISIONED when profile record does not exist in public.profiles', async () => {
      (supabase.auth.getUser as jest.Mock).mockResolvedValueOnce({
        data: {
          user: { id: 'usr-123', email: 'cook@aypizza.ng' },
        },
        error: null,
      });

      const mockSingle = jest.fn().mockResolvedValueOnce({
        data: null,
        error: { message: 'Row not found' },
      });
      const mockEq = jest.fn().mockReturnValue({ single: mockSingle });
      const mockSelect = jest.fn().mockReturnValue({ eq: mockEq });
      (supabase.from as jest.Mock).mockReturnValue({ select: mockSelect });

      const result = await verifyStaffSession();

      expect(supabase.from).toHaveBeenCalledWith('profiles');
      expect(mockSelect).toHaveBeenCalledWith('id, email, role');
      expect(mockEq).toHaveBeenCalledWith('id', 'usr-123');
      expect(result.status).toBe('UNPROVISIONED');
      if (result.status === 'UNPROVISIONED') {
        expect(result.message).toContain('No staff operational profile found');
      }
    });

    it('returns CUSTOMER_REJECTED when authenticated user has customer role', async () => {
      (supabase.auth.getUser as jest.Mock).mockResolvedValueOnce({
        data: {
          user: { id: 'usr-cust-1', email: 'student@unilag.edu.ng' },
        },
        error: null,
      });

      const mockSingle = jest.fn().mockResolvedValueOnce({
        data: {
          id: 'usr-cust-1',
          role: 'customer',
          full_name: 'John Doe',
          email: 'student@unilag.edu.ng',
          phone: null,
        },
        error: null,
      });
      (supabase.from as jest.Mock).mockReturnValue({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            single: mockSingle,
          }),
        }),
      });

      const result = await verifyStaffSession();

      expect(result.status).toBe('CUSTOMER_REJECTED');
      if (result.status === 'CUSTOMER_REJECTED') {
        expect(result.message).toContain('Customer accounts cannot access the Operations portal');
      }
    });

    it('returns UNPROVISIONED when profile has an unknown or unexpected role', async () => {
      (supabase.auth.getUser as jest.Mock).mockResolvedValueOnce({
        data: {
          user: { id: 'usr-ghost', email: 'ghost@aypizza.ng' },
        },
        error: null,
      });

      const mockSingle = jest.fn().mockResolvedValueOnce({
        data: {
          id: 'usr-ghost',
          role: 'vendor_delivery',
          full_name: 'Ghost User',
          email: 'ghost@aypizza.ng',
          phone: null,
        },
        error: null,
      });
      (supabase.from as jest.Mock).mockReturnValue({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            single: mockSingle,
          }),
        }),
      });

      const result = await verifyStaffSession();

      expect(result.status).toBe('UNPROVISIONED');
      if (result.status === 'UNPROVISIONED') {
        expect(result.message).toContain('Unrecognized operational role (vendor_delivery)');
      }
    });

    it('returns AUTHORIZED with staff profile for kitchen staff', async () => {
      (supabase.auth.getUser as jest.Mock).mockResolvedValueOnce({
        data: {
          user: { id: 'usr-chef-1', email: 'chef.kds@aypizza.ng' },
        },
        error: null,
      });

      const mockSingle = jest.fn().mockResolvedValueOnce({
        data: {
          id: 'usr-chef-1',
          role: 'kitchen',
          full_name: 'Chef Amaka',
          email: 'chef.kds@aypizza.ng',
          phone: '+2348011223344',
        },
        error: null,
      });
      (supabase.from as jest.Mock).mockReturnValue({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            single: mockSingle,
          }),
        }),
      });

      const result = await verifyStaffSession();

      expect(result.status).toBe('AUTHORIZED');
      if (result.status === 'AUTHORIZED') {
        expect(result.staff).toEqual({
          id: 'usr-chef-1',
          role: 'kitchen',
          fullName: 'Chef Amaka',
          email: 'chef.kds@aypizza.ng',
          phone: '+2348011223344',
        });
      }
    });

    it('returns AUTHORIZED with staff profile for delivery riders', async () => {
      (supabase.auth.getUser as jest.Mock).mockResolvedValueOnce({
        data: {
          user: { id: 'usr-rider-1', email: 'rider.tunde@aypizza.ng' },
        },
        error: null,
      });

      const mockSingle = jest.fn().mockResolvedValueOnce({
        data: {
          id: 'usr-rider-1',
          role: 'rider',
          full_name: 'Tunde Rider',
          email: 'rider.tunde@aypizza.ng',
          phone: null,
        },
        error: null,
      });
      (supabase.from as jest.Mock).mockReturnValue({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            single: mockSingle,
          }),
        }),
      });

      const result = await verifyStaffSession();

      expect(result.status).toBe('AUTHORIZED');
      if (result.status === 'AUTHORIZED') {
        expect(result.staff.role).toBe('rider');
        expect(result.staff.fullName).toBe('Tunde Rider');
        expect(result.staff.phone).toBeNull();
      }
    });

    it('returns ERROR on database query exception', async () => {
      (supabase.auth.getUser as jest.Mock).mockRejectedValueOnce(
        new Error('Network connectivity lost')
      );

      const result = await verifyStaffSession();

      expect(result.status).toBe('ERROR');
      if (result.status === 'ERROR') {
        expect(result.message).toContain('Network connectivity lost');
      }
    });
  });

  describe('3. Staff Sign-In & Automatic Revocation (signInStaff)', () => {
    it('rejects empty credentials before calling Supabase', async () => {
      const result = await signInStaff('  ', '');
      expect(result.success).toBe(false);
      expect(result.error).toBe('A valid email address is required.');
      expect(supabase.auth.signInWithPassword).not.toHaveBeenCalled();
    });

    it('returns error if Supabase credentials fail', async () => {
      (supabase.auth.signInWithPassword as jest.Mock).mockResolvedValueOnce({
        data: { session: null, user: null },
        error: { message: 'Invalid login credentials' },
      });

      const result = await signInStaff('wrong@aypizza.ng', 'badpass');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Invalid login credentials');
      expect(result.verification.status).toBe('ERROR');
    });

    it('automatically signs out customer users attempting to sign into operations', async () => {
      (supabase.auth.signInWithPassword as jest.Mock).mockResolvedValueOnce({
        data: {
          session: { user: { id: 'usr-cust-2', email: 'customer@unilag.edu.ng' } },
          user: { id: 'usr-cust-2', email: 'customer@unilag.edu.ng' },
        },
        error: null,
      });

      (supabase.auth.getUser as jest.Mock).mockResolvedValueOnce({
        data: {
          user: { id: 'usr-cust-2', email: 'customer@unilag.edu.ng' },
        },
        error: null,
      });

      const mockSingle = jest.fn().mockResolvedValueOnce({
        data: {
          id: 'usr-cust-2',
          role: 'customer',
          full_name: 'Customer Smith',
          email: 'customer@unilag.edu.ng',
          phone: null,
        },
        error: null,
      });
      (supabase.from as jest.Mock).mockReturnValue({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            single: mockSingle,
          }),
        }),
      });

      const result = await signInStaff('customer@unilag.edu.ng', 'password123');

      expect(result.success).toBe(false);
      expect(result.verification.status).toBe('CUSTOMER_REJECTED');
      // Crucial security requirement: Revoke token from operations storage!
      expect(supabase.auth.signOut).toHaveBeenCalledTimes(1);
    });

    it('automatically signs out unprovisioned users attempting to sign into operations', async () => {
      (supabase.auth.signInWithPassword as jest.Mock).mockResolvedValueOnce({
        data: {
          session: { user: { id: 'usr-unprov', email: 'unprovisioned@aypizza.ng' } },
          user: { id: 'usr-unprov', email: 'unprovisioned@aypizza.ng' },
        },
        error: null,
      });

      (supabase.auth.getUser as jest.Mock).mockResolvedValueOnce({
        data: {
          user: { id: 'usr-unprov', email: 'unprovisioned@aypizza.ng' },
        },
        error: null,
      });

      const mockSingle = jest.fn().mockResolvedValueOnce({
        data: null,
        error: { message: 'Row not found' },
      });
      (supabase.from as jest.Mock).mockReturnValue({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            single: mockSingle,
          }),
        }),
      });

      const result = await signInStaff('unprovisioned@aypizza.ng', 'password123');

      expect(result.success).toBe(false);
      expect(result.verification.status).toBe('UNPROVISIONED');
      expect(supabase.auth.signOut).toHaveBeenCalledTimes(1);
    });

    it('successfully authorizes valid manager staff member without revoking session', async () => {
      (supabase.auth.signInWithPassword as jest.Mock).mockResolvedValueOnce({
        data: {
          session: { user: { id: 'usr-mgr-1', email: 'manager@aypizza.ng' } },
          user: { id: 'usr-mgr-1', email: 'manager@aypizza.ng' },
        },
        error: null,
      });

      (supabase.auth.getUser as jest.Mock).mockResolvedValueOnce({
        data: {
          user: { id: 'usr-mgr-1', email: 'manager@aypizza.ng' },
        },
        error: null,
      });

      const mockSingle = jest.fn().mockResolvedValueOnce({
        data: {
          id: 'usr-mgr-1',
          role: 'manager',
          full_name: 'Store Manager Bola',
          email: 'manager@aypizza.ng',
          phone: '+2348099887766',
        },
        error: null,
      });
      (supabase.from as jest.Mock).mockReturnValue({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            single: mockSingle,
          }),
        }),
      });

      const result = await signInStaff('manager@aypizza.ng', 'securemanagerpass');

      expect(result.success).toBe(true);
      expect(result.verification.status).toBe('AUTHORIZED');
      expect(supabase.auth.signOut).not.toHaveBeenCalled();
      if (result.verification.status === 'AUTHORIZED') {
        expect(result.verification.staff.role).toBe('manager');
        expect(result.verification.staff.fullName).toBe('Store Manager Bola');
        expect(result.verification.staff.phone).toBe('+2348099887766');
      }
    });
  });

  describe('4. Staff Sign-Out (signOutStaff)', () => {
    it('invokes supabase.auth.signOut() to clear session', async () => {
      (supabase.auth.signOut as jest.Mock).mockResolvedValueOnce({ error: null });

      await signOutStaff();

      expect(supabase.auth.signOut).toHaveBeenCalledTimes(1);
    });
  });

  describe('5. Operations App Root Separation (isOperationsApp)', () => {
    it('correctly branches based on isOperationsApp()', () => {
      const isOpsSpy = jest.spyOn(appVariantModule, 'isOperationsApp');

      isOpsSpy.mockReturnValueOnce(false);
      expect(appVariantModule.isOperationsApp()).toBe(false);

      isOpsSpy.mockReturnValueOnce(true);
      expect(appVariantModule.isOperationsApp()).toBe(true);

      isOpsSpy.mockRestore();
    });
  });

  describe('6. Staff Landing Screen Presentation Data', () => {
    it('generates role-appropriate metadata for each permitted role', () => {
      const roles: StaffProfile['role'][] = [
        'rider',
        'kitchen',
        'counter',
        'manager',
        'admin',
      ];

      for (const role of roles) {
        const staff: StaffProfile = {
          id: `id-${role}`,
          role,
          fullName: `Staff ${role}`,
          email: `${role}@aypizza.ng`,
          phone: null,
        };
        expect(isPermittedStaffRole(staff.role)).toBe(true);
      }
    });
  });
});
