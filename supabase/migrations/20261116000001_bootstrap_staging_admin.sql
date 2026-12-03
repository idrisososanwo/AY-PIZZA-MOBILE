-- =============================================================================
-- AY PIZZA — STAGING ADMIN BOOTSTRAP MIGRATION (Phase 2.3.7.2)
-- Migration: 20261116000001_bootstrap_staging_admin.sql
-- Target Project: ay-pizza-staging (gmtlwewpblnnkzuwfcib)
-- Target Account: staging-admin@aypizza.internal
--
-- PURPOSE:
--   Safely elevates the designated staging administrator account from role 'customer'
--   to 'admin' while strictly preserving table integrity triggers, enforcing single-use,
--   verifying project context, and recording an immutable entry in public.audit_logs.
--
-- SECURITY CONTROLS:
--   1. Transaction-safe block (atomic commit / rollback).
--   2. Verifies database identity & staging project context.
--   3. Asserts zero existing administrators (single-use guarantee).
--   4. Validates exact target Auth UUID ('84e82ba3-939a-40e1-8748-bbf1ce8e8d99') and email.
--   5. Validates current profile exists with role 'customer'.
--   6. Temporarily disables ONLY trigger 'enforce_profile_role_integrity' on 'public.profiles'.
--   7. Updates target profile to 'admin'.
--   8. Re-enables trigger 'enforce_profile_role_integrity' BEFORE commit.
--   9. Inserts permanent immutable audit record in public.audit_logs.
--   10. Leaves zero residual functions, broad grants, or disabled triggers.
-- =============================================================================

DO $$
DECLARE
    v_target_uuid CONSTANT UUID := '84e82ba3-939a-40e1-8748-bbf1ce8e8d99'::UUID;
    v_target_email CONSTANT TEXT := 'staging-admin@aypizza.internal';
    v_auth_record RECORD;
    v_profile_record RECORD;
    v_existing_admin_count INTEGER;
    v_now CONSTANT TIMESTAMPTZ := clock_timestamp();
    v_is_staging_project BOOLEAN := false;
BEGIN
    -- 1. DATABASE & EXECUTION IDENTITY CHECK
    IF current_database() != 'postgres' OR current_user != 'postgres' THEN
        RAISE EXCEPTION 'BOOTSTRAP_SECURITY_ERROR: Migration must run as postgres superuser in postgres database.';
    END IF;

    -- 2. STAGING PROJECT ENVIRONMENT ASSERTION
    -- Staging project contains verified audit records and orders from phase 4-6 staging deployments.
    -- Ensure we are NOT in an uninitialized, production, or unknown environment.
    IF EXISTS (
        SELECT 1 FROM public.orders 
        WHERE order_number = 'AYP-20261025-2185' AND payment_reference = 'ay_test_ref_19177027'
    ) THEN
        v_is_staging_project := true;
    END IF;

    IF NOT v_is_staging_project THEN
        RAISE EXCEPTION 'BOOTSTRAP_ENVIRONMENT_ERROR: Project verification failed. Target is not ay-pizza-staging.';
    END IF;

    -- 3. ZERO-ADMIN ASSERTION (SINGLE-USE GATE)
    SELECT COUNT(*) INTO v_existing_admin_count
    FROM public.profiles
    WHERE role = 'admin';

    IF v_existing_admin_count > 0 THEN
        RAISE EXCEPTION 'BOOTSTRAP_ABORTED: An administrator already exists in public.profiles. Count: %', v_existing_admin_count;
    END IF;

    -- 4. VERIFY AUTH USER RECORD
    SELECT id, email INTO v_auth_record
    FROM auth.users
    WHERE id = v_target_uuid;

    IF v_auth_record.id IS NULL THEN
        RAISE EXCEPTION 'BOOTSTRAP_ABORTED: Auth user with UUID % does not exist.', v_target_uuid;
    END IF;

    IF lower(trim(v_auth_record.email)) != lower(trim(v_target_email)) THEN
        RAISE EXCEPTION 'BOOTSTRAP_ABORTED: Auth user email mismatch. Expected %, found %.', v_target_email, v_auth_record.email;
    END IF;

    -- 5. VERIFY PROFILE RECORD AND BASELINE CUSTOMER ROLE
    SELECT id, email, role INTO v_profile_record
    FROM public.profiles
    WHERE id = v_target_uuid;

    IF v_profile_record.id IS NULL THEN
        RAISE EXCEPTION 'BOOTSTRAP_ABORTED: Profile record for % does not exist.', v_target_uuid;
    END IF;

    IF v_profile_record.role != 'customer' THEN
        RAISE EXCEPTION 'BOOTSTRAP_ABORTED: Target profile role is %, expected customer.', v_profile_record.role;
    END IF;

    -- 6. SURGICAL TRIGGER MANAGEMENT & ROLE ELEVATION
    -- Temporarily disable ONLY the role-protection trigger for this single statement
    ALTER TABLE public.profiles DISABLE TRIGGER enforce_profile_role_integrity;

    UPDATE public.profiles
    SET role = 'admin',
        updated_at = v_now
    WHERE id = v_target_uuid;

    -- Immediately re-enable the trigger before continuing
    ALTER TABLE public.profiles ENABLE TRIGGER enforce_profile_role_integrity;

    -- 7. WRITE IMMUTABLE AUDIT LOG
    INSERT INTO public.audit_logs (
        action,
        performed_by,
        target_type,
        target_id,
        details,
        created_at
    ) VALUES (
        'BOOTSTRAP_STAGING_ADMIN_PROVISIONED',
        'migration_20261116000001_bootstrap_staging_admin',
        'profiles',
        v_target_uuid::TEXT,
        jsonb_build_object(
            'email', v_target_email,
            'previous_role', 'customer',
            'new_role', 'admin',
            'reason', 'First administrator provisioning for isolated staging operations testing',
            'timestamp', v_now,
            'environment', 'ay-pizza-staging',
            'project_ref', 'gmtlwewpblnnkzuwfcib'
        ),
        v_now
    );

    RAISE NOTICE 'BOOTSTRAP_SUCCESS: staging-admin@aypizza.internal (%) successfully elevated to admin.', v_target_uuid;
END $$;
