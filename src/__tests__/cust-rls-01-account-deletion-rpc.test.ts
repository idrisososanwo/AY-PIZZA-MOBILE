/**
 * CUST-RLS-01 — Customer Account Deletion RPC & Security Remediation Tests
 *
 * Verifies:
 * 1. SQL migration security contract: SECURITY DEFINER, SET search_path = '',
 *    auth.uid() authority (no client user ID argument), role check ('customer'),
 *    least-privilege EXECUTE grants, audit_logs RLS preservation, and idempotent queue.
 * 2. CustomerService & local-data-cleanup runtime contract: calls
 *    request_customer_account_deletion RPC without direct audit_logs writes,
 *    preserves duplicate protection, surfaces failures cleanly without wiping data.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { customerService } from '../domains/customer/customer-service';
import {
  ACCOUNT_DELETION_PROGRESS_KEY,
  requestAccountDeletionWithCleanup,
} from '../domains/auth/local-data-cleanup';
import { GuestReceiptStore } from '../domains/order/guest-receipt-store';
import { supabase } from '../config/supabase';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path');
declare const __dirname: string;

jest.mock('../config/supabase', () => ({
  supabase: {
    auth: {
      getUser: jest.fn(),
      getSession: jest.fn(),
      signOut: jest.fn().mockResolvedValue({ error: null }),
    },
    from: jest.fn(),
    rpc: jest.fn(),
  },
}));

const migrationPath = path.resolve(
  __dirname,
  '../../supabase/migrations/20261210000001_cust_rls_01_account_deletion_rpc.sql'
);

const initialSecurityMigrationPath = path.resolve(
  __dirname,
  '../../supabase/migrations/20261021000003_security_and_integrity_fixes.sql'
);

describe('CUST-RLS-01: Customer Account Deletion Security & RPC Remediation', () => {
  const migrationSql = fs.readFileSync(migrationPath, 'utf8');
  const initialSecuritySql = fs.readFileSync(initialSecurityMigrationPath, 'utf8');

  beforeEach(async () => {
    jest.clearAllMocks();
    await AsyncStorage.clear();
    (SecureStore as unknown as { __resetMock?: () => void }).__resetMock?.();
  });

  describe('1. Migration & RPC Security Contract', () => {
    it('defines public.request_customer_account_deletion with SECURITY DEFINER and locked empty search_path', () => {
      expect(migrationSql).toContain(
        'CREATE OR REPLACE FUNCTION public.request_customer_account_deletion('
      );
      expect(migrationSql).toContain('SECURITY DEFINER');
      expect(migrationSql).toContain("SET search_path = ''");
    });

    it('never accepts a client user ID parameter and derives identity strictly from auth.uid()', () => {
      const signatureMatch = migrationSql.match(
        /CREATE OR REPLACE FUNCTION public\.request_customer_account_deletion\(([\s\S]*?)\)\s*RETURNS JSONB/
      );
      expect(signatureMatch).not.toBeNull();
      const params = signatureMatch![1];
      expect(params).toContain('p_reason TEXT DEFAULT NULL');
      expect(params).not.toMatch(/user_id|customer_id|target_id/i);

      expect(migrationSql).toContain('v_caller_id := auth.uid();');
      expect(migrationSql).toContain('IF v_caller_id IS NULL THEN');
      expect(migrationSql).toContain("'UNAUTHENTICATED'");
    });

    it('verifies customer profile existence and restricts self-service deletion to customer role', () => {
      expect(migrationSql).toContain('FROM public.profiles');
      expect(migrationSql).toContain('WHERE id = v_caller_id');
      expect(migrationSql).toContain("'PROFILE_NOT_FOUND'");
      expect(migrationSql).toContain("IF v_caller_role != 'customer'::public.user_role THEN");
      expect(migrationSql).toContain("'FORBIDDEN'");
    });

    it('restricts function execution privileges exclusively to authenticated role', () => {
      expect(migrationSql).toContain(
        'REVOKE ALL ON FUNCTION public.request_customer_account_deletion(TEXT) FROM PUBLIC, anon, service_role;'
      );
      expect(migrationSql).toContain(
        'GRANT EXECUTE ON FUNCTION public.request_customer_account_deletion(TEXT) TO authenticated;'
      );
    });

    it('locks down public.account_deletion_requests with RLS and deduplicates active requests', () => {
      expect(migrationSql).toContain('CREATE TABLE IF NOT EXISTS public.account_deletion_requests');
      expect(migrationSql).toContain(
        "CREATE UNIQUE INDEX IF NOT EXISTS uq_account_deletion_requests_active_user"
      );
      expect(migrationSql).toContain("WHERE status IN ('PENDING', 'PROCESSING')");
      expect(migrationSql).toContain(
        'ALTER TABLE public.account_deletion_requests ENABLE ROW LEVEL SECURITY;'
      );
      expect(migrationSql).toContain(
        'REVOKE ALL ON TABLE public.account_deletion_requests FROM PUBLIC, anon, authenticated;'
      );
      expect(migrationSql).toContain(
        'GRANT SELECT ON TABLE public.account_deletion_requests TO authenticated;'
      );
      expect(migrationSql).not.toMatch(
        /CREATE POLICY[^;]*?FOR\s+(INSERT|UPDATE|DELETE|ALL)\b/i
      );
    });

    it('preserves public.audit_logs RLS and hardcoded server-controlled audit fields', () => {
      expect(initialSecuritySql).toContain('CREATE POLICY "Secure insert audit logs" ON public.audit_logs');
      expect(migrationSql).not.toMatch(/DROP POLICY.*audit_logs/i);
      expect(migrationSql).not.toMatch(/CREATE POLICY.*audit_logs/i);
      expect(migrationSql).not.toMatch(/ALTER TABLE public\.audit_logs DISABLE/i);

      expect(migrationSql).toContain("'CUSTOMER_ACCOUNT_DELETION_REQUESTED'");
      expect(migrationSql).toContain('v_caller_id::TEXT');
      expect(migrationSql).toContain("'CUSTOMER_PROFILE'");
      expect(migrationSql).toContain("pg_catalog.left(pg_catalog.btrim(p_reason), 500)");
    });
  });

  describe('2. CustomerService & Local Cleanup Integration', () => {
    it('rejects empty or whitespace userId before hitting Supabase RPC', async () => {
      const emptyRes = await customerService.requestAccountDeletion('   ', 'Leaving');
      expect(emptyRes.success).toBe(false);
      expect(emptyRes.error).toContain('User ID is required');
      expect(supabase.rpc).not.toHaveBeenCalled();
      expect(supabase.from).not.toHaveBeenCalled();
    });

    it('invokes request_customer_account_deletion with sanitized p_reason only (no userId authority)', async () => {
      (supabase.rpc as jest.Mock).mockResolvedValueOnce({
        data: {
          success: true,
          already_requested: false,
          code: 'DELETION_REQUEST_QUEUED',
          request_id: 'req-uuid-1',
        },
        error: null,
      });

      const res = await customerService.requestAccountDeletion('usr-cust-1', '  Graduated  ');
      expect(res).toEqual({
        success: true,
        code: 'DELETION_REQUEST_QUEUED',
        alreadyRequested: false,
        requestId: 'req-uuid-1',
      });
      expect(supabase.from).not.toHaveBeenCalledWith('audit_logs');
      expect(supabase.rpc).toHaveBeenCalledWith('request_customer_account_deletion', {
        p_reason: 'Graduated',
      });

      const rpcPayload = (supabase.rpc as jest.Mock).mock.calls[0][1];
      expect(Object.keys(rpcPayload)).toEqual(['p_reason']);
    });

    it('sends p_reason: null when reason is omitted or blank and propagates duplicate alreadyRequested flag', async () => {
      (supabase.rpc as jest.Mock).mockResolvedValueOnce({
        data: {
          success: true,
          already_requested: true,
          code: 'ALREADY_REQUESTED',
          request_id: 'req-uuid-existing',
        },
        error: null,
      });

      const res = await customerService.requestAccountDeletion('usr-cust-2', '   ');
      expect(res).toEqual({
        success: true,
        code: 'ALREADY_REQUESTED',
        alreadyRequested: true,
        requestId: 'req-uuid-existing',
      });
      expect(supabase.rpc).toHaveBeenCalledWith('request_customer_account_deletion', {
        p_reason: null,
      });
    });

    it('surfaces server authorization/role errors (UNAUTHENTICATED / FORBIDDEN) without clearing device data', async () => {
      await GuestReceiptStore.saveReceipt('ord-keep-1', 'AYP-9001', 'tok-keep-1');
      (supabase.rpc as jest.Mock).mockResolvedValueOnce({
        data: {
          success: false,
          code: 'FORBIDDEN',
          message: 'Customer account deletion is restricted to customer accounts.',
        },
        error: null,
      });

      const res = await requestAccountDeletionWithCleanup('usr-staff-1', 'Testing', {
        confirmDestructiveCleanup: true,
      });

      expect(res.success).toBe(false);
      expect(res.deletionSubmitted).toBe(false);
      expect(res.cleanupCompleted).toBe(false);
      expect(res.error).toContain('restricted to customer accounts');
      expect(supabase.auth.signOut).not.toHaveBeenCalled();
      expect(await GuestReceiptStore.getAllReceipts()).toHaveLength(1);
      expect(await AsyncStorage.getItem(ACCOUNT_DELETION_PROGRESS_KEY)).toBeNull();
    });

    it('maps PGRST202 missing remote RPC cleanly to MIGRATION_PENDING without throwing', async () => {
      (supabase.rpc as jest.Mock).mockResolvedValueOnce({
        data: null,
        error: {
          code: 'PGRST202',
          message: 'Could not find the function public.request_customer_account_deletion(p_reason) in the schema cache',
        },
      });

      const res = await customerService.requestAccountDeletion('usr-cust-3', 'Closing account');
      expect(res.success).toBe(false);
      expect(res.code).toBe('MIGRATION_PENDING');
      expect(res.error).toContain('awaiting backend database update');
    });

    it('completes full requestAccountDeletionWithCleanup cleanly once RPC succeeds', async () => {
      await GuestReceiptStore.saveReceipt('ord-wipe-1', 'AYP-9002', 'tok-wipe-1', {
        ownershipScope: 'authenticated',
        ownerCustomerId: 'usr-cust-4',
      });
      (supabase.rpc as jest.Mock)
        .mockResolvedValueOnce({
          data: {
            success: true,
            already_requested: false,
            code: 'DELETION_REQUEST_QUEUED',
            request_id: 'req-uuid-2',
          },
          error: null,
        })
        .mockResolvedValue({ data: { success: true }, error: null });

      const res = await requestAccountDeletionWithCleanup('usr-cust-4', 'No longer at UNILAG', {
        confirmDestructiveCleanup: true,
      });

      expect(res.success).toBe(true);
      expect(res.deletionSubmitted).toBe(true);
      expect(res.cleanupCompleted).toBe(true);
      expect(supabase.rpc).toHaveBeenCalledWith('request_customer_account_deletion', {
        p_reason: 'No longer at UNILAG',
      });
      expect(supabase.from).not.toHaveBeenCalledWith('audit_logs');
      expect(await GuestReceiptStore.getAllReceipts()).toEqual([]);
      expect(supabase.auth.signOut).toHaveBeenCalledTimes(1);
    });
  });
});
