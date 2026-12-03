/**
 * AY Pizza Operations Application — Staff Authentication & Authorization Service
 *
 * Provides dedicated authentication and role verification for staff members:
 * - Rider
 * - Kitchen
 * - Counter
 * - Manager
 * - Admin
 *
 * Enforces strict backend authorization:
 * - Customer accounts are rejected with clear guidance.
 * - Missing or corrupted profile records are denied access.
 * - Unverified or unknown roles are rejected.
 * - Failed or unauthorized authentications immediately revoke the active session.
 */

import { supabase } from '../../config/supabase';

export type StaffRole = 'rider' | 'kitchen' | 'counter' | 'manager' | 'admin';

export const PERMITTED_STAFF_ROLES: readonly StaffRole[] = [
  'rider',
  'kitchen',
  'counter',
  'manager',
  'admin',
] as const;

export function isPermittedStaffRole(role: string | null | undefined): role is StaffRole {
  return typeof role === 'string' && (PERMITTED_STAFF_ROLES as readonly string[]).includes(role);
}

export interface StaffProfile {
  id: string;
  email: string | null;
  fullName: string | null;
  phone: string | null;
  role: StaffRole;
}

export type StaffAuthVerificationResult =
  | { status: 'AUTHORIZED'; staff: StaffProfile }
  | { status: 'CUSTOMER_REJECTED'; email?: string; message: string }
  | { status: 'UNPROVISIONED'; email?: string; message: string }
  | { status: 'UNAUTHENTICATED' }
  | { status: 'ERROR'; message: string };

/**
 * Authoritatively verifies the current authenticated user's role against public.profiles.
 * Strictly rejects customers, missing profiles, and lookup errors without falling back.
 */
export async function verifyStaffSession(): Promise<StaffAuthVerificationResult> {
  try {
    let authUser: any = null;
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (!authError && authData?.user) {
      authUser = authData.user;
    } else {
      const { data: sessData } = await supabase.auth.getSession();
      if (sessData?.session?.user) {
        authUser = sessData.session.user;
      }
    }

    if (!authUser) {
      return { status: 'UNAUTHENTICATED' };
    }

    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('id, email, role')
      .eq('id', authUser.id)
      .single();

    if (profileError || !profile) {
      return {
        status: 'UNPROVISIONED',
        email: authUser.email || undefined,
        message: 'No staff operational profile found for this account. Please contact an administrator.',
      };
    }

    const role = (profile as any).role;

    if (role === 'customer') {
      return {
        status: 'CUSTOMER_REJECTED',
        email: authUser.email || undefined,
        message: 'Customer accounts cannot access the Operations portal. Please use the AY Pizza Customer app.',
      };
    }

    if (!isPermittedStaffRole(role)) {
      return {
        status: 'UNPROVISIONED',
        email: authUser.email || undefined,
        message: `Unrecognized operational role (${role}). Access denied.`,
      };
    }

    return {
      status: 'AUTHORIZED',
      staff: {
        id: (profile as any).id,
        email: (profile as any).email || authUser.email || null,
        fullName: (profile as any)?.full_name || authUser.user_metadata?.full_name || null,
        phone: (profile as any)?.phone || authUser.user_metadata?.phone || null,
        role,
      },
    };
  } catch (err: any) {
    return {
      status: 'ERROR',
      message: err?.message || 'Failed to verify staff session.',
    };
  }
}

/**
 * Authenticates a staff member and validates their operational role.
 * If authentication succeeds but the role is unauthorized or unprovisioned,
 * automatically revokes the session so no unauthorized token lingers in the Ops storage.
 */
export async function signInStaff(
  email: string,
  password: string
): Promise<{
  success: boolean;
  verification: StaffAuthVerificationResult;
  error?: string;
}> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    return {
      success: false,
      verification: { status: 'ERROR', message: 'A valid email address is required.' },
      error: 'A valid email address is required.',
    };
  }
  if (!password) {
    return {
      success: false,
      verification: { status: 'ERROR', message: 'Password is required.' },
      error: 'Password is required.',
    };
  }

  const { error: signInError } = await supabase.auth.signInWithPassword({
    email: cleanEmail,
    password,
  });

  if (signInError) {
    return {
      success: false,
      verification: { status: 'ERROR', message: signInError.message },
      error: signInError.message,
    };
  }

  const verification = await verifyStaffSession();

  if (verification.status !== 'AUTHORIZED') {
    // Immediately sign out to prevent unauthorized/customer session in Ops storage
    try {
      await supabase.auth.signOut();
    } catch {
      // Ignore signout error on cleanup
    }
    const errMsg =
      verification.status === 'CUSTOMER_REJECTED' || verification.status === 'UNPROVISIONED' || verification.status === 'ERROR'
        ? verification.message
        : 'Access denied.';
    return {
      success: false,
      verification,
      error: errMsg,
    };
  }

  return {
    success: true,
    verification,
  };
}

/**
 * Signs out the current staff user.
 */
export async function signOutStaff(): Promise<void> {
  try {
    await supabase.auth.signOut();
  } catch (err) {
    console.warn('Error during staff signOut:', err);
  }
}

