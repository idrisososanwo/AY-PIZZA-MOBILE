-- =============================================================================
-- AY PIZZA POSTGRESQL SCHEMA MIGRATION
-- Migration: 20261210000001_cust_rls_01_account_deletion_rpc.sql
-- Description: CUST-RLS-01 — Secure Account Deletion Request RPC & Queue Table
--   1. Adds public.account_deletion_requests with strict RLS and active-request deduplication.
--   2. Adds SECURITY DEFINER RPC public.request_customer_account_deletion(TEXT) so
--      authenticated customers can queue their own deletion request and emit an
--      immutable CUSTOMER_ACCOUNT_DELETION_REQUESTED audit entry without granting
--      direct INSERT/UPDATE/DELETE privileges on public.audit_logs or queue rows.
--   3. Preserves public.audit_logs RLS ("Secure insert audit logs") untouched.
--   4. Strictly sets search_path = '' and restricts EXECUTE exclusively to authenticated.
-- =============================================================================

-- 1. DEDICATED CUSTOMER ACCOUNT DELETION REQUEST QUEUE
CREATE TABLE IF NOT EXISTS public.account_deletion_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    reason TEXT NOT NULL DEFAULT 'Customer requested account deletion from mobile settings.',
    status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PROCESSING', 'COMPLETED', 'REJECTED', 'FAILED')),
    requested_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    completed_at TIMESTAMPTZ
);

-- Enforce idempotency / duplicate protection: at most one active request per user
CREATE UNIQUE INDEX IF NOT EXISTS uq_account_deletion_requests_active_user
    ON public.account_deletion_requests (user_id)
    WHERE status IN ('PENDING', 'PROCESSING');

-- Maintain updated_at consistency on future backend status updates
DROP TRIGGER IF EXISTS set_account_deletion_requests_updated_at ON public.account_deletion_requests;
CREATE TRIGGER set_account_deletion_requests_updated_at
    BEFORE UPDATE ON public.account_deletion_requests
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_updated_at();

-- Strict Row-Level Security: customers can view only their own request status;
-- no direct INSERT/UPDATE/DELETE is granted to anon or authenticated roles.
ALTER TABLE public.account_deletion_requests ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.account_deletion_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.account_deletion_requests TO authenticated;

DROP POLICY IF EXISTS "Users view own deletion requests" ON public.account_deletion_requests;
CREATE POLICY "Users view own deletion requests" ON public.account_deletion_requests
    FOR SELECT
    USING (auth.uid() = user_id OR public.is_staff_or_admin());

-- 2. AUTHORITATIVE SECURITY DEFINER RPC FOR CUSTOMER DELETION REQUESTS
CREATE OR REPLACE FUNCTION public.request_customer_account_deletion(
    p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_caller_id UUID;
    v_caller_role public.user_role;
    v_now TIMESTAMPTZ := pg_catalog.clock_timestamp();
    v_clean_reason TEXT;
    v_existing_request RECORD;
    v_new_request_id UUID;
BEGIN
    v_caller_id := auth.uid();

    -- Derive caller identity exclusively from verified JWT claims
    IF v_caller_id IS NULL THEN
        RETURN pg_catalog.jsonb_build_object(
            'success', false,
            'code', 'UNAUTHENTICATED',
            'message', 'Authentication is required to submit an account deletion request.'
        );
    END IF;

    -- Lock caller profile row to serialize concurrent submissions & verify permission
    SELECT role INTO v_caller_role
    FROM public.profiles
    WHERE id = v_caller_id
    FOR UPDATE;

    IF NOT FOUND OR v_caller_role IS NULL THEN
        RETURN pg_catalog.jsonb_build_object(
            'success', false,
            'code', 'PROFILE_NOT_FOUND',
            'message', 'Customer profile not found for the authenticated user.'
        );
    END IF;

    -- Restrict self-service deletion submission to customer accounts only
    IF v_caller_role != 'customer'::public.user_role THEN
        RETURN pg_catalog.jsonb_build_object(
            'success', false,
            'code', 'FORBIDDEN',
            'message', 'Customer account deletion is restricted to customer accounts.'
        );
    END IF;

    -- Sanitize reason string cleanly
    v_clean_reason := COALESCE(
        NULLIF(pg_catalog.left(pg_catalog.btrim(p_reason), 500), ''),
        'Customer requested account deletion from mobile settings.'
    );

    -- Idempotency / duplicate protection: return existing active request without creating duplicates
    SELECT id, status, requested_at
    INTO v_existing_request
    FROM public.account_deletion_requests
    WHERE user_id = v_caller_id
      AND status IN ('PENDING', 'PROCESSING')
    ORDER BY requested_at DESC
    LIMIT 1
    FOR UPDATE;

    IF FOUND THEN
        RETURN pg_catalog.jsonb_build_object(
            'success', true,
            'already_requested', true,
            'code', 'ALREADY_REQUESTED',
            'message', 'Your account deletion request has already been queued for server processing.',
            'request_id', v_existing_request.id,
            'status', v_existing_request.status,
            'requested_at', v_existing_request.requested_at
        );
    END IF;

    -- Persist queued deletion request
    INSERT INTO public.account_deletion_requests (
        user_id,
        reason,
        status,
        requested_at,
        updated_at
    ) VALUES (
        v_caller_id,
        v_clean_reason,
        'PENDING',
        v_now,
        v_now
    )
    RETURNING id INTO v_new_request_id;

    -- Emit authoritative immutable compliance entry in public.audit_logs
    INSERT INTO public.audit_logs (
        action,
        performed_by,
        target_type,
        target_id,
        details,
        created_at
    ) VALUES (
        'CUSTOMER_ACCOUNT_DELETION_REQUESTED',
        v_caller_id::TEXT,
        'CUSTOMER_PROFILE',
        v_caller_id::TEXT,
        pg_catalog.jsonb_build_object(
            'reason', v_clean_reason,
            'requestedAt', v_now,
            'requestId', v_new_request_id,
            'source', 'request_customer_account_deletion'
        ),
        v_now
    );

    RETURN pg_catalog.jsonb_build_object(
        'success', true,
        'already_requested', false,
        'code', 'DELETION_REQUEST_QUEUED',
        'message', 'Account deletion request queued for server processing.',
        'request_id', v_new_request_id,
        'status', 'PENDING',
        'requested_at', v_now
    );
END;
$$;

-- 3. LEAST-PRIVILEGE EXECUTION GRANTS
REVOKE ALL ON FUNCTION public.request_customer_account_deletion(TEXT) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.request_customer_account_deletion(TEXT) TO authenticated;

COMMENT ON FUNCTION public.request_customer_account_deletion(TEXT) IS
'CUST-RLS-01: Allows an authenticated customer (derived strictly from auth.uid()) to queue an idempotent account deletion request and log CUSTOMER_ACCOUNT_DELETION_REQUESTED into audit_logs without exposing direct audit_logs write access.';
