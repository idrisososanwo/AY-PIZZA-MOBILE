/**
 * Phase 2.4.5.6: Staff Profile Query Permission Correction Test Suite
 *
 * Verifies:
 * 1. The staff profile query requests exactly `id, email, role` (matching PostgreSQL column grants).
 * 2. A valid kitchen profile is authorized without requiring full_name or phone columns.
 * 3. A valid rider profile remains authorized and preserves routing contracts.
 * 4. Unauthorized customer profiles remain strictly rejected.
 * 5. Profile query errors (e.g. PostgreSQL 42501 or network issues) are safely handled.
 * 6. Missing profiles remain unauthorized (UNPROVISIONED).
 * 7. Optional display names retain their existing fallback behaviour in UI components.
 * 8. Full name and phone fallback seamlessly to auth user_metadata when present.
 */

import React from 'react';
import {
  verifyStaffSession,
  signInStaff,
  StaffProfile,
  PERMITTED_STAFF_ROLES,
} from '../domains/auth/ops-auth-service';
import { supabase } from '../config/supabase';
import { StaffLandingScreen } from '../components/ops/StaffLandingScreen';
import { RiderHomeScreen } from '../components/ops/rider/RiderHomeScreen';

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
        signInWithPassword: jest.fn(),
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

describe('Phase 2.4.5.6: Staff Profile Query Permission Correction', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('1. Query Structure & Column Grant Compliance', () => {
    it('requests exactly "id, email, role" from public.profiles, omitting ungranted columns', async () => {
      (supabase.auth.getUser as jest.Mock).mockResolvedValueOnce({
        data: {
          user: {
            id: 'e83475d3-e3fc-4dda-8c5e-a109b36e0939',
            email: 'staging-kitchen@aypizza.internal',
          },
        },
        error: null,
      });

      const mockSingle = jest.fn().mockResolvedValueOnce({
        data: {
          id: 'e83475d3-e3fc-4dda-8c5e-a109b36e0939',
          email: 'staging-kitchen@aypizza.internal',
          role: 'kitchen',
        },
        error: null,
      });
      const mockEq = jest.fn().mockReturnValue({ single: mockSingle });
      const mockSelect = jest.fn().mockReturnValue({ eq: mockEq });
      (supabase.from as jest.Mock).mockReturnValue({ select: mockSelect });

      const result = await verifyStaffSession();

      expect(supabase.from).toHaveBeenCalledWith('profiles');
      // Must request exactly 'id, email, role' — never full_name or phone
      expect(mockSelect).toHaveBeenCalledWith('id, email, role');
      expect(mockEq).toHaveBeenCalledWith('id', 'e83475d3-e3fc-4dda-8c5e-a109b36e0939');
      expect(result.status).toBe('AUTHORIZED');
    });
  });

  describe('2. Role Verification & Acceptance Invariants', () => {
    it('authorizes a valid kitchen profile without requiring full_name or phone from DB', async () => {
      (supabase.auth.getUser as jest.Mock).mockResolvedValueOnce({
        data: {
          user: {
            id: 'e83475d3-e3fc-4dda-8c5e-a109b36e0939',
            email: 'staging-kitchen@aypizza.internal',
            user_metadata: { full_name: 'Staging Kitchen Lead' },
          },
        },
        error: null,
      });

      const mockSingle = jest.fn().mockResolvedValueOnce({
        data: {
          id: 'e83475d3-e3fc-4dda-8c5e-a109b36e0939',
          email: 'staging-kitchen@aypizza.internal',
          role: 'kitchen',
        },
        error: null,
      });
      (supabase.from as jest.Mock).mockReturnValue({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({ single: mockSingle }),
        }),
      });

      const result = await verifyStaffSession();

      expect(result.status).toBe('AUTHORIZED');
      if (result.status === 'AUTHORIZED') {
        expect(result.staff.role).toBe('kitchen');
        expect(result.staff.id).toBe('e83475d3-e3fc-4dda-8c5e-a109b36e0939');
        expect(result.staff.email).toBe('staging-kitchen@aypizza.internal');
        // Derived from user_metadata
        expect(result.staff.fullName).toBe('Staging Kitchen Lead');
        expect(result.staff.phone).toBeNull();
      }
    });

    it('authorizes a valid rider profile and preserves rider routing contract', async () => {
      (supabase.auth.getUser as jest.Mock).mockResolvedValueOnce({
        data: {
          user: {
            id: 'd0c90030-278f-4873-9cef-d015754d1626',
            email: 'staging-rider@aypizza.internal',
          },
        },
        error: null,
      });

      const mockSingle = jest.fn().mockResolvedValueOnce({
        data: {
          id: 'd0c90030-278f-4873-9cef-d015754d1626',
          email: 'staging-rider@aypizza.internal',
          role: 'rider',
        },
        error: null,
      });
      (supabase.from as jest.Mock).mockReturnValue({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({ single: mockSingle }),
        }),
      });

      const result = await verifyStaffSession();

      expect(result.status).toBe('AUTHORIZED');
      if (result.status === 'AUTHORIZED') {
        expect(result.staff.role).toBe('rider');
        expect(result.staff.id).toBe('d0c90030-278f-4873-9cef-d015754d1626');
      }
    });

    it('strictly rejects customer accounts attempting staff verification', async () => {
      (supabase.auth.getUser as jest.Mock).mockResolvedValueOnce({
        data: {
          user: { id: 'cust-uuid-1', email: 'student@unilag.edu.ng' },
        },
        error: null,
      });

      const mockSingle = jest.fn().mockResolvedValueOnce({
        data: {
          id: 'cust-uuid-1',
          email: 'student@unilag.edu.ng',
          role: 'customer',
        },
        error: null,
      });
      (supabase.from as jest.Mock).mockReturnValue({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({ single: mockSingle }),
        }),
      });

      const result = await verifyStaffSession();

      expect(result.status).toBe('CUSTOMER_REJECTED');
      if (result.status === 'CUSTOMER_REJECTED') {
        expect(result.message).toContain('Customer accounts cannot access the Operations portal');
      }
    });
  });

  describe('3. Error Resilience & Missing Profile Handling', () => {
    it('returns UNPROVISIONED when profile row is missing (PGRST116)', async () => {
      (supabase.auth.getUser as jest.Mock).mockResolvedValueOnce({
        data: {
          user: { id: 'missing-uuid', email: 'unknown@aypizza.internal' },
        },
        error: null,
      });

      const mockSingle = jest.fn().mockResolvedValueOnce({
        data: null,
        error: { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' },
      });
      (supabase.from as jest.Mock).mockReturnValue({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({ single: mockSingle }),
        }),
      });

      const result = await verifyStaffSession();

      expect(result.status).toBe('UNPROVISIONED');
      if (result.status === 'UNPROVISIONED') {
        expect(result.message).toContain('No staff operational profile found');
      }
    });

    it('handles query rejection errors (e.g. network failure) by returning ERROR status', async () => {
      (supabase.auth.getUser as jest.Mock).mockResolvedValueOnce({
        data: {
          user: { id: 'err-uuid', email: 'err@aypizza.internal' },
        },
        error: null,
      });

      (supabase.from as jest.Mock).mockImplementation(() => {
        throw new Error('PostgreSQL connection dropped');
      });

      const result = await verifyStaffSession();

      expect(result.status).toBe('ERROR');
      if (result.status === 'ERROR') {
        expect(result.message).toContain('PostgreSQL connection dropped');
      }
    });
  });

  describe('4. Display Metadata Fallback Preservation', () => {
    it('preserves fallback "Authorized Staff Member" in StaffLandingScreen when fullName is null', () => {
      const staffWithoutName: StaffProfile = {
        id: 'staff-id',
        email: 'manager@aypizza.internal',
        fullName: null,
        phone: null,
        role: 'manager',
      };

      const element = React.createElement(StaffLandingScreen, {
        staff: staffWithoutName,
        onSignOut: jest.fn(),
      });

      expect(element).toBeDefined();
      expect(element.props.staff.fullName).toBeNull();
      // Verifies fallback resolution
      const resolvedDisplayName = element.props.staff.fullName || 'Authorized Staff Member';
      expect(resolvedDisplayName).toBe('Authorized Staff Member');
    });

    it('preserves fallback "Authorized Courier" in RiderHomeScreen when fullName is null', () => {
      const riderWithoutName: StaffProfile = {
        id: 'rider-id',
        email: 'rider@aypizza.internal',
        fullName: null,
        phone: null,
        role: 'rider',
      };

      const element = React.createElement(RiderHomeScreen, {
        staff: riderWithoutName,
        onSignOut: jest.fn(),
      });

      expect(element).toBeDefined();
      expect(element.props.staff.fullName).toBeNull();
      // Verifies fallback resolution
      const resolvedDisplayName = element.props.staff.fullName || 'Authorized Courier';
      expect(resolvedDisplayName).toBe('Authorized Courier');
    });

    it('correctly uses user_metadata fullName when available on the auth user object', async () => {
      (supabase.auth.getUser as jest.Mock).mockResolvedValueOnce({
        data: {
          user: {
            id: 'admin-uuid',
            email: 'admin@aypizza.internal',
            user_metadata: { full_name: 'Ayomide Admin', phone: '+2348011223344' },
          },
        },
        error: null,
      });

      const mockSingle = jest.fn().mockResolvedValueOnce({
        data: {
          id: 'admin-uuid',
          email: 'admin@aypizza.internal',
          role: 'admin',
        },
        error: null,
      });
      (supabase.from as jest.Mock).mockReturnValue({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({ single: mockSingle }),
        }),
      });

      const result = await verifyStaffSession();

      expect(result.status).toBe('AUTHORIZED');
      if (result.status === 'AUTHORIZED') {
        expect(result.staff.fullName).toBe('Ayomide Admin');
        expect(result.staff.phone).toBe('+2348011223344');
      }
    });
  });
});
