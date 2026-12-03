-- =============================================================================
-- AY PIZZA — PHASE 4.1.5: RESTAURANT STAFF PICKUP VERIFICATION RPC & GATE
-- =============================================================================
-- Migration: 20261203000002_phase4_1_5_pickup_verification_rpc.sql
--
-- Forward-only migration completing server-side enforcement for pickup handover:
-- 1. Adds nullable `verified_by_staff_id` attribution on `public.order_delivery_codes`
--    so counter/management pickup verification never collides with `verified_by_rider_id`.
-- 2. Implements `public.verify_pickup_code(p_order_id, p_code, p_expected_current_status)`:
--    - Requires authenticated caller (`auth.uid()`) with an authorized pickup-handover
--      role (`counter`, `staff`, `manager`, `admin`) — strictly denying `customer`,
--      `rider`, `kitchen`, and anonymous callers.
--    - Accepts strictly 4-digit numeric pickup codes (`^\d{4}$`), locks the order
--      and verification rows (`FOR UPDATE`), confirms `fulfillment_type = 'pickup'`,
--      paid settlement (`CONFIRMED`..`READY_FOR_PICKUP` + primary `payment_transactions`
--      matching `orders.payment_reference` with `status = 'success'`), and
--      `status = 'READY_FOR_PICKUP'`.
--    - Validates salted SHA-256 hash using `public.constant_time_hex_equal`.
--    - Enforces 24h expiry, 5-attempt / 15-minute lockout (`TOO_MANY_ATTEMPTS`), and
--      atomic one-time consumption (`ACTIVE -> VERIFIED`).
--    - Sets transaction-local GUC `aypizza.pickup_code_verified_order` and delegates
--      atomic status transition (`READY_FOR_PICKUP -> DELIVERED`) to `transition_order_status`.
--    - Never returns plaintext codes, salts, hashes, or master key material.
-- 3. Enforces `PICKUP_CODE_REQUIRED` inside `public.transition_order_status` for all
--    non-service-role pickup completion transitions while preserving existing delivery
--    verification (`DELIVERY_CODE_REQUIRED`, 4-digit + legacy 6-digit support) and all
--    legitimate kitchen/counter/management/rider workflows.
-- 4. Reinforces zero direct client `INSERT`/`UPDATE`/`DELETE` on `public.orders` and
--    `public.order_delivery_codes`.
-- =============================================================================

-- 1. STAFF VERIFICATION AUDIT COLUMN ON order_delivery_codes
ALTER TABLE public.order_delivery_codes
    ADD COLUMN IF NOT EXISTS verified_by_staff_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

-- 2. AUTHORITATIVE STAFF PICKUP CODE VALIDATION & COLLECTION RPC
CREATE OR REPLACE FUNCTION public.verify_pickup_code(
    p_order_id UUID,
    p_code TEXT,
    p_expected_current_status public.order_status DEFAULT 'READY_FOR_PICKUP'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
    v_caller_id UUID;
    v_caller_role public.user_role;
    v_now TIMESTAMPTZ := clock_timestamp();
    v_clean_code TEXT;
    v_order RECORD;
    v_dc RECORD;
    v_submitted_hash TEXT;
    v_effective_failed INT;
    v_new_failed INT;
    v_locked_until TIMESTAMPTZ := NULL;
    v_transition_res JSONB;
BEGIN
    v_caller_id := auth.uid();

    -- 1. Strict staff authentication & authorized counter/management role check
    IF v_caller_id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'UNAUTHENTICATED',
            'message', 'Authentication required to verify pickup collection.'
        );
    END IF;

    SELECT role INTO v_caller_role
    FROM public.profiles
    WHERE id = v_caller_id;

    -- Strictly allow counter, staff, manager, admin (matching COMPLETE_ORDER_HANDOVER).
    -- Explicitly excludes customer, rider, and kitchen roles.
    IF v_caller_role IS NULL OR v_caller_role NOT IN ('counter', 'staff', 'manager', 'admin') THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'FORBIDDEN',
            'message', 'Access denied. Only authorized counter or management staff can verify pickup codes.'
        );
    END IF;

    IF p_order_id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'INVALID_ORDER_ID',
            'message', 'Order ID is required.'
        );
    END IF;

    -- Pickup codes are strictly 4 numeric digits (preserving leading zeroes)
    v_clean_code := regexp_replace(COALESCE(p_code, ''), '\s+', '', 'g');
    IF v_clean_code !~ '^\d{4}$' THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'INVALID_CODE_FORMAT',
            'message', 'Please enter the customer''s 4-digit numeric pickup verification code.'
        );
    END IF;

    -- 2. Lock target order row exclusively
    SELECT * INTO v_order
    FROM public.orders
    WHERE id = p_order_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'ORDER_NOT_FOUND',
            'message', 'Pickup order not found.'
        );
    END IF;

    -- 3. Strict fulfillment, payment, and readiness checks
    IF v_order.fulfillment_type != 'pickup' THEN
        INSERT INTO public.audit_logs (
            action, performed_by, target_type, target_id, details
        ) VALUES (
            'PICKUP_CODE_INVALID_FULFILLMENT_ATTEMPT',
            v_caller_id::TEXT,
            'order',
            p_order_id::TEXT,
            jsonb_build_object(
                'order_number', v_order.order_number,
                'fulfillment_type', v_order.fulfillment_type,
                'caller_role', v_caller_role
            )
        );

        RETURN jsonb_build_object(
            'success', false,
            'code', 'INVALID_FULFILLMENT',
            'message', 'Pickup verification codes apply only to counter pickup orders.'
        );
    END IF;

    IF v_order.status = 'DELIVERED' THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'CODE_ALREADY_USED',
            'message', 'This pickup order has already been verified and collected.',
            'already_collected', true,
            'current_status', v_order.status
        );
    END IF;

    IF v_order.status IN ('CANCELLED', 'REFUNDED', 'DRAFT', 'PENDING_PAYMENT')
       OR COALESCE(v_order.refund_status, 'NOT_APPLICABLE') != 'NOT_APPLICABLE' THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'ORDER_NOT_ELIGIBLE',
            'message', 'This order is not eligible for pickup collection verification.',
            'current_status', v_order.status
        );
    END IF;

    -- Confirm authoritative paid settlement via the primary transaction matching orders.payment_reference
    -- (Legitimate double-charged orders retain their primary 'success' row alongside any duplicate refund row.)
    IF COALESCE(TRIM(v_order.payment_reference), '') = ''
       OR NOT EXISTS (
           SELECT 1
           FROM public.payment_transactions pt
           WHERE pt.order_id = p_order_id
             AND pt.reference = v_order.payment_reference
             AND pt.status = 'success'
       ) THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'UNPAID_ORDER',
            'message', 'Cannot verify collection for an unpaid order.',
            'current_status', v_order.status
        );
    END IF;

    IF p_expected_current_status IS NOT NULL AND v_order.status != p_expected_current_status THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'CONCURRENT_MODIFICATION',
            'message', 'Order status changed before verification. Please refresh your KDS queue.',
            'current_status', v_order.status,
            'version', v_order.version
        );
    END IF;

    IF v_order.status != 'READY_FOR_PICKUP' THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'INVALID_SOURCE_STATE',
            'message', 'Order must be READY FOR PICKUP before verifying customer collection.',
            'current_status', v_order.status
        );
    END IF;

    -- 4. Lock verification code row and enforce rate limiting / expiry / one-time use
    SELECT * INTO v_dc
    FROM public.order_delivery_codes
    WHERE order_id = p_order_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'CODE_NOT_ISSUED',
            'message', 'No pickup verification code was issued for this order. Contact store management.'
        );
    END IF;

    IF v_dc.status = 'VERIFIED' THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'CODE_ALREADY_USED',
            'message', 'This pickup verification code has already been used.',
            'already_collected', true
        );
    END IF;

    IF v_dc.status = 'REVOKED' THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'CODE_REVOKED',
            'message', 'This pickup verification code has been revoked.'
        );
    END IF;

    IF v_dc.status = 'EXPIRED' OR v_now > v_dc.expires_at THEN
        UPDATE public.order_delivery_codes
        SET status = 'EXPIRED',
            updated_at = v_now
        WHERE id = v_dc.id;

        RETURN jsonb_build_object(
            'success', false,
            'code', 'CODE_EXPIRED',
            'message', 'This pickup verification code has expired. Please contact store management.'
        );
    END IF;

    IF v_dc.locked_until IS NOT NULL AND v_now < v_dc.locked_until THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'TOO_MANY_ATTEMPTS',
            'message', 'Too many incorrect code attempts. Verification is temporarily locked. Contact store management.',
            'locked_until', v_dc.locked_until,
            'remaining_attempts', 0
        );
    END IF;

    IF v_dc.locked_until IS NOT NULL AND v_now >= v_dc.locked_until THEN
        v_effective_failed := 0;
    ELSE
        v_effective_failed := v_dc.failed_attempts;
    END IF;

    -- 5. Constant-time SHA-256 verification against stored salted hash
    v_submitted_hash := encode(digest(v_dc.code_salt || ':' || p_order_id::TEXT || ':' || v_clean_code, 'sha256'), 'hex');

    IF NOT public.constant_time_hex_equal(v_submitted_hash, v_dc.code_hash) THEN
        v_new_failed := v_effective_failed + 1;
        IF v_new_failed >= v_dc.max_attempts THEN
            v_locked_until := v_now + INTERVAL '15 minutes';
        END IF;

        UPDATE public.order_delivery_codes
        SET failed_attempts = v_new_failed,
            locked_until = v_locked_until,
            last_attempt_at = v_now,
            updated_at = v_now
        WHERE id = v_dc.id;

        -- Never record customer code or guessed digits in audit logs
        INSERT INTO public.audit_logs (
            action, performed_by, target_type, target_id, details
        ) VALUES (
            'PICKUP_CODE_VERIFICATION_FAILED',
            v_caller_id::TEXT,
            'order',
            p_order_id::TEXT,
            jsonb_build_object(
                'order_number', v_order.order_number,
                'staff_role', v_caller_role,
                'attempt_number', v_new_failed,
                'max_attempts', v_dc.max_attempts,
                'is_locked', (v_locked_until IS NOT NULL),
                'locked_until', v_locked_until
            )
        );

        IF v_locked_until IS NOT NULL THEN
            RETURN jsonb_build_object(
                'success', false,
                'code', 'TOO_MANY_ATTEMPTS',
                'message', 'Maximum verification attempts exceeded. Order verification locked for 15 minutes.',
                'locked_until', v_locked_until,
                'remaining_attempts', 0
            );
        END IF;

        RETURN jsonb_build_object(
            'success', false,
            'code', 'INVALID_CODE',
            'message', 'Incorrect pickup verification code. Please check with the customer and try again.',
            'remaining_attempts', GREATEST(0, v_dc.max_attempts - v_new_failed)
        );
    END IF;

    -- 6. Valid code: consume atomically once and transition order to DELIVERED
    UPDATE public.order_delivery_codes
    SET status = 'VERIFIED',
        verified_at = v_now,
        verified_by_staff_id = v_caller_id,
        last_attempt_at = v_now,
        locked_until = NULL,
        updated_at = v_now
    WHERE id = v_dc.id
      AND status = 'ACTIVE';

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'CODE_ALREADY_USED',
            'message', 'Pickup verification code was already consumed.'
        );
    END IF;

    PERFORM set_config('aypizza.pickup_code_verified_order', p_order_id::TEXT, true);

    v_transition_res := public.transition_order_status(
        p_order_id,
        'DELIVERED'::public.order_status,
        NULL,
        NULL,
        p_expected_current_status
    );

    IF COALESCE((v_transition_res->>'success')::BOOLEAN, FALSE) IS NOT TRUE THEN
        RAISE EXCEPTION 'Pickup collection transition failed after verification: %', COALESCE(v_transition_res->>'message', 'Unknown error');
    END IF;

    INSERT INTO public.audit_logs (
        action, performed_by, target_type, target_id, details
    ) VALUES (
        'PICKUP_CODE_VERIFIED',
        v_caller_id::TEXT,
        'order',
        p_order_id::TEXT,
        jsonb_build_object(
            'order_number', v_order.order_number,
            'staff_id', v_caller_id,
            'staff_role', v_caller_role,
            'verified_at', v_now,
            'version', v_transition_res->'version'
        )
    );

    RETURN jsonb_build_object(
        'success', true,
        'order_id', p_order_id,
        'order_number', v_order.order_number,
        'previous_status', v_transition_res->>'previous_status',
        'new_status', COALESCE(v_transition_res->>'new_status', 'DELIVERED'),
        'version', (v_transition_res->>'version')::INT,
        'verified_at', v_now
    );
END;
$$;

REVOKE ALL ON FUNCTION public.verify_pickup_code(UUID, TEXT, public.order_status) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.verify_pickup_code(UUID, TEXT, public.order_status) TO authenticated;


-- 3. ENFORCE PICKUP_CODE_REQUIRED & DELIVERY_CODE_REQUIRED IN transition_order_status
CREATE OR REPLACE FUNCTION public.transition_order_status(
    p_order_id UUID,
    p_target_status public.order_status,
    p_reason TEXT DEFAULT NULL,
    p_notes TEXT DEFAULT NULL,
    p_expected_current_status public.order_status DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_order RECORD;
    v_caller_id UUID;
    v_caller_role public.user_role;
    v_now TIMESTAMPTZ := clock_timestamp();
    v_is_service_role BOOLEAN;
    v_new_refund_status TEXT;
BEGIN
    v_caller_id := auth.uid();
    v_is_service_role := (current_setting('request.jwt.claim.role', true) = 'service_role');

    IF v_caller_id IS NULL AND NOT v_is_service_role THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'UNAUTHENTICATED',
            'message', 'Authentication required. Anonymous callers cannot access KDS operations.'
        );
    END IF;

    IF v_caller_id IS NOT NULL THEN
        SELECT role INTO v_caller_role
        FROM public.profiles
        WHERE id = v_caller_id;

        IF v_caller_role IS NULL OR v_caller_role NOT IN ('staff', 'admin', 'kitchen', 'counter', 'manager', 'rider') THEN
            RETURN jsonb_build_object(
                'success', false,
                'code', 'FORBIDDEN',
                'message', 'Caller lacks staff or rider permissions for operations.'
            );
        END IF;
    ELSE
        v_caller_role := 'admin';
    END IF;

    SELECT * INTO v_order
    FROM public.orders
    WHERE id = p_order_id
    FOR UPDATE;

    IF v_order.id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'ORDER_NOT_FOUND',
            'message', 'The requested order does not exist.'
        );
    END IF;

    IF p_expected_current_status IS NOT NULL AND v_order.status != p_expected_current_status THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'CONCURRENT_MODIFICATION',
            'message', 'Order status was already modified by another staff member.',
            'current_status', v_order.status,
            'version', v_order.version
        );
    END IF;

    IF v_order.status IN ('DRAFT', 'PENDING_PAYMENT') THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'UNPAID_ORDER',
            'message', 'Cannot accept or process an unconfirmed or unpaid order.',
            'current_status', v_order.status
        );
    END IF;

    IF v_order.status IN ('DELIVERED', 'REFUNDED') THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'TERMINAL_STATE',
            'message', 'Order has already reached a completed terminal state.',
            'current_status', v_order.status
        );
    END IF;

    IF v_order.status = 'CANCELLED' THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'ALREADY_CANCELLED',
            'message', 'Order is already cancelled.',
            'current_status', v_order.status
        );
    END IF;

    IF v_caller_role = 'rider' THEN
        IF v_order.fulfillment_type != 'delivery' THEN
            RETURN jsonb_build_object(
                'success', false,
                'code', 'ROLE_UNAUTHORIZED',
                'message', 'Riders cannot process counter pickup orders.'
            );
        END IF;

        IF v_order.assigned_rider_id IS NULL OR v_order.assigned_rider_id != v_caller_id THEN
            RETURN jsonb_build_object(
                'success', false,
                'code', 'RIDER_NOT_ASSIGNED',
                'message', 'Rider is not assigned to this delivery order.'
            );
        END IF;

        IF p_target_status NOT IN ('IN_TRANSIT', 'DELIVERED') THEN
            RETURN jsonb_build_object(
                'success', false,
                'code', 'ROLE_UNAUTHORIZED',
                'message', 'Riders can only update delivery status for assigned orders (IN_TRANSIT or DELIVERED).'
            );
        END IF;
    END IF;

    IF p_target_status = 'CANCELLED' AND v_caller_role = 'kitchen' THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'ROLE_UNAUTHORIZED',
            'message', 'Kitchen staff cannot cancel or reject orders. Counter or Manager authorization required.'
        );
    END IF;

    IF p_target_status = 'PREPARING' AND v_caller_role = 'counter' THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'ROLE_UNAUTHORIZED',
            'message', 'Counter staff cannot start kitchen preparation. Kitchen staff authorization required.'
        );
    END IF;

    IF p_target_status IN ('IN_TRANSIT', 'DELIVERED') AND v_caller_role = 'kitchen' THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'ROLE_UNAUTHORIZED',
            'message', 'Kitchen staff cannot perform dispatch or customer handover operations.'
        );
    END IF;

    -- Delivery completion requires assigned-rider verification via verify_delivery_code
    IF v_order.fulfillment_type = 'delivery' AND p_target_status = 'DELIVERED' AND NOT v_is_service_role THEN
        IF COALESCE(current_setting('aypizza.delivery_code_verified_order', true), '') != p_order_id::TEXT
           OR NOT EXISTS (
               SELECT 1
               FROM public.order_delivery_codes dc
               WHERE dc.order_id = p_order_id
                 AND dc.status = 'VERIFIED'
                 AND v_order.assigned_rider_id IS NOT NULL
                 AND dc.verified_by_rider_id = v_order.assigned_rider_id
           ) THEN
            RETURN jsonb_build_object(
                'success', false,
                'code', 'DELIVERY_CODE_REQUIRED',
                'message', 'Customer delivery verification code is required to complete this delivery.'
            );
        END IF;
    END IF;

    -- Pickup completion requires authorized staff verification via verify_pickup_code
    IF v_order.fulfillment_type = 'pickup' AND p_target_status = 'DELIVERED' AND NOT v_is_service_role THEN
        IF v_caller_role NOT IN ('staff', 'admin', 'counter', 'manager') THEN
            RETURN jsonb_build_object(
                'success', false,
                'code', 'ROLE_UNAUTHORIZED',
                'message', 'Only authorized counter or management staff can complete pickup collection.'
            );
        END IF;

        IF COALESCE(current_setting('aypizza.pickup_code_verified_order', true), '') != p_order_id::TEXT
           OR NOT EXISTS (
               SELECT 1
               FROM public.order_delivery_codes dc
               WHERE dc.order_id = p_order_id
                 AND dc.status = 'VERIFIED'
                 AND dc.verified_by_staff_id IS NOT NULL
           ) THEN
            RETURN jsonb_build_object(
                'success', false,
                'code', 'PICKUP_CODE_REQUIRED',
                'message', 'Customer pickup verification code is required before marking this order collected.'
            );
        END IF;
    END IF;

    CASE v_order.status
        WHEN 'CONFIRMED' THEN
            IF p_target_status NOT IN ('ACCEPTED', 'CANCELLED') THEN
                RETURN jsonb_build_object(
                    'success', false, 'code', 'INVALID_TRANSITION',
                    'message', 'Confirmed orders can only transition to ACCEPTED or CANCELLED.',
                    'current_status', v_order.status, 'target_status', p_target_status
                );
            END IF;

        WHEN 'ACCEPTED' THEN
            IF p_target_status NOT IN ('PREPARING', 'CANCELLED') THEN
                RETURN jsonb_build_object(
                    'success', false, 'code', 'INVALID_TRANSITION',
                    'message', 'Accepted orders can only transition to PREPARING or CANCELLED.',
                    'current_status', v_order.status, 'target_status', p_target_status
                );
            END IF;

        WHEN 'PREPARING' THEN
            IF p_target_status NOT IN ('READY_FOR_PICKUP', 'CANCELLED') THEN
                RETURN jsonb_build_object(
                    'success', false, 'code', 'INVALID_TRANSITION',
                    'message', 'Preparing orders must transition to READY_FOR_PICKUP once boxed, or CANCELLED.',
                    'current_status', v_order.status, 'target_status', p_target_status
                );
            END IF;

        WHEN 'READY_FOR_PICKUP' THEN
            IF v_order.fulfillment_type = 'pickup' THEN
                IF p_target_status NOT IN ('DELIVERED', 'CANCELLED') THEN
                    RETURN jsonb_build_object(
                        'success', false, 'code', 'INVALID_TRANSITION',
                        'message', 'Counter pickup orders can only transition to DELIVERED upon customer collection, or CANCELLED.',
                        'current_status', v_order.status, 'target_status', p_target_status
                    );
                END IF;
            ELSE
                IF p_target_status NOT IN ('IN_TRANSIT', 'CANCELLED') THEN
                    RETURN jsonb_build_object(
                        'success', false, 'code', 'INVALID_TRANSITION',
                        'message', 'Delivery orders must transition to IN_TRANSIT when handed to rider before reaching DELIVERED.',
                        'current_status', v_order.status, 'target_status', p_target_status
                    );
                END IF;
            END IF;

        WHEN 'IN_TRANSIT' THEN
            IF p_target_status NOT IN ('DELIVERED', 'CANCELLED') THEN
                RETURN jsonb_build_object(
                    'success', false, 'code', 'INVALID_TRANSITION',
                    'message', 'In-transit delivery orders can only transition to DELIVERED, or CANCELLED.',
                    'current_status', v_order.status, 'target_status', p_target_status
                );
            END IF;

        ELSE
            RETURN jsonb_build_object(
                'success', false, 'code', 'INVALID_SOURCE_STATE',
                'message', 'Current order state does not allow staff transition.',
                'current_status', v_order.status
            );
    END CASE;

    IF p_target_status = 'CANCELLED' AND (p_reason IS NULL OR trim(p_reason) = '') THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'REJECTION_REASON_REQUIRED',
            'message', 'A specific rejection or cancellation reason must be recorded.'
        );
    END IF;

    v_new_refund_status := v_order.refund_status;
    IF p_target_status = 'CANCELLED' AND v_order.status IN ('CONFIRMED', 'ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP', 'IN_TRANSIT') THEN
        v_new_refund_status := 'REFUND_REQUIRED';
    END IF;

    UPDATE public.orders
    SET status = p_target_status,
        version = v_order.version + 1,
        refund_status = v_new_refund_status,
        rejection_reason = CASE WHEN p_target_status = 'CANCELLED' THEN p_reason ELSE rejection_reason END,
        accepted_at = CASE WHEN p_target_status = 'ACCEPTED' AND accepted_at IS NULL THEN v_now ELSE accepted_at END,
        prepared_at = CASE WHEN p_target_status = 'PREPARING' AND prepared_at IS NULL THEN v_now ELSE prepared_at END,
        ready_at = CASE WHEN p_target_status = 'READY_FOR_PICKUP' AND ready_at IS NULL THEN v_now ELSE ready_at END,
        in_transit_at = CASE WHEN p_target_status = 'IN_TRANSIT' AND in_transit_at IS NULL THEN v_now ELSE in_transit_at END,
        completed_at = CASE WHEN p_target_status = 'DELIVERED' AND completed_at IS NULL THEN v_now ELSE completed_at END,
        staff_notes = COALESCE(p_notes, staff_notes),
        assigned_staff_id = CASE WHEN v_caller_role != 'rider' THEN COALESCE(v_caller_id, assigned_staff_id) ELSE assigned_staff_id END,
        updated_at = v_now
    WHERE id = p_order_id;

    -- Revoke any active verification code if order is cancelled or refunded
    IF p_target_status IN ('CANCELLED', 'REFUNDED') THEN
        UPDATE public.order_delivery_codes
        SET status = 'REVOKED',
            updated_at = v_now
        WHERE order_id = p_order_id
          AND status = 'ACTIVE';
    END IF;

    INSERT INTO public.audit_logs (
        action, performed_by, target_type, target_id, details
    ) VALUES (
        CASE
            WHEN p_target_status = 'CANCELLED' AND v_new_refund_status = 'REFUND_REQUIRED'
                THEN 'KDS_ORDER_CANCELLED_REFUND_REQUIRED'
            WHEN v_caller_role = 'rider'
                THEN 'RIDER_ORDER_STATUS_TRANSITION'
            ELSE 'KDS_ORDER_STATUS_TRANSITION'
        END,
        COALESCE(v_caller_id::text, 'system'),
        'orders',
        p_order_id::text,
        jsonb_build_object(
            'order_number', v_order.order_number,
            'previous_status', v_order.status,
            'new_status', p_target_status,
            'fulfillment_type', v_order.fulfillment_type,
            'reason', p_reason,
            'notes', p_notes,
            'caller_role', v_caller_role,
            'assigned_rider_id', v_order.assigned_rider_id,
            'refund_status', v_new_refund_status,
            'version', v_order.version + 1,
            'transition_time', v_now
        )
    );

    RETURN jsonb_build_object(
        'success', true,
        'order_id', p_order_id,
        'order_number', v_order.order_number,
        'previous_status', v_order.status,
        'new_status', p_target_status,
        'refund_status', v_new_refund_status,
        'version', v_order.version + 1,
        'updated_at', v_now
    );
END;
$$;

REVOKE ALL ON FUNCTION public.transition_order_status(UUID, public.order_status, TEXT, TEXT, public.order_status) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.transition_order_status(UUID, public.order_status, TEXT, TEXT, public.order_status) TO authenticated, service_role;


-- 4. REINFORCE ZERO DIRECT CLIENT WRITE ACCESS ON orders AND order_delivery_codes
DROP POLICY IF EXISTS "Staff update orders" ON public.orders;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.orders FROM PUBLIC, anon, authenticated;
GRANT UPDATE ON TABLE public.orders TO service_role;
REVOKE ALL ON TABLE public.order_delivery_codes FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.order_delivery_codes TO service_role;
