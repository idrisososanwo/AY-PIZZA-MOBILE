-- =============================================================================
-- AY PIZZA — PHASE 4.1.4: UNIFIED 4-DIGIT VERIFICATION CODES (DELIVERY + PICKUP)
-- =============================================================================
-- Migration: 20261203000001_phase4_1_4_unified_verification_codes.sql
--
-- Forward-only migration extending Phase 4.1.3 verification code support safely:
-- 1. Updates `generate_numeric_delivery_code()` to issue cryptographically random,
--    uniform 4-digit numeric codes (preserving leading zeroes, rejecting 4
--    repeated digits such as '0000' or '1111').
-- 2. Extends `issue_order_delivery_code`, `get_order_by_receipt`, and
--    `get_delivery_verification_code` to support BOTH 'delivery' and 'pickup'
--    orders after verified payment settlement while preserving idempotency and
--    all existing active delivery codes untouched.
-- 3. Preserves transition compatibility in `verify_delivery_code` for both
--    newly issued 4-digit codes and legacy active 6-digit codes stored in
--    `public.order_delivery_codes`, without altering constant-time SHA-256
--    validation, rider ownership, lockout, expiry, or one-time consumption.
-- 4. Backfills eligible paid, uncollected 'pickup' orders (validated against both
--    order lifecycle state and successful `payment_transactions` records) without
--    touching unpaid, cancelled, completed, refunded, or existing delivery codes.
-- 5. Tightens the legacy `"Staff update orders"` direct-UPDATE RLS policy on
--    `public.orders` (all legitimate staff & customer workflows operate via
--    SECURITY DEFINER RPCs) and closes any non-rider delivery-completion bypass
--    inside `transition_order_status`.
--    Note: Direct pickup handover inside `transition_order_status` for
--    authorized counter/manager/admin staff remains enabled until the Phase 4.1.4
--    staff pickup-verification UI workflow is separately authorized.
-- =============================================================================

-- 1. CSPRNG 4-DIGIT NUMERIC CODE GENERATOR (UNBIASED REJECTION SAMPLING)
CREATE OR REPLACE FUNCTION public.generate_numeric_delivery_code()
RETURNS TEXT
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
    v_bytes BYTEA;
    v_rand_uint BIGINT;
    v_candidate TEXT;
BEGIN
    LOOP
        v_bytes := gen_random_bytes(4);
        v_rand_uint := (get_byte(v_bytes, 0)::BIGINT << 24)
                    |  (get_byte(v_bytes, 1)::BIGINT << 16)
                    |  (get_byte(v_bytes, 2)::BIGINT << 8)
                    |   get_byte(v_bytes, 3)::BIGINT;

        -- Rejection sampling below 4,294,960,000 (largest multiple of 10^4 <= 2^32)
        -- eliminates modulo bias across all 10,000 4-digit outcomes (0000..9999)
        IF v_rand_uint < 4294960000 THEN
            v_candidate := LPAD((v_rand_uint % 10000)::TEXT, 4, '0');
            -- Exclude trivial all-identical 4-digit codes such as '0000' or '1111'
            IF v_candidate !~ '^(\d)\1{3}$' THEN
                RETURN v_candidate;
            END IF;
        END IF;
    END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.generate_numeric_delivery_code() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.generate_numeric_delivery_code() TO service_role;


-- 2. ISSUE VERIFICATION CODE FOR BOTH SETTLED DELIVERY & PICKUP ORDERS (IDEMPOTENT)
CREATE OR REPLACE FUNCTION public.issue_order_delivery_code(
    p_order_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
    v_order RECORD;
    v_existing RECORD;
    v_master_key TEXT;
    v_master_key_bytes BYTEA;
    v_code_salt TEXT;
    v_plain_code TEXT;
    v_code_hash TEXT;
    v_derived_key TEXT;
    v_encrypted_code BYTEA;
    v_now TIMESTAMPTZ := clock_timestamp();
BEGIN
    IF p_order_id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'Order ID is required.');
    END IF;

    SELECT id, order_number, fulfillment_type, status, refund_status
    INTO v_order
    FROM public.orders
    WHERE id = p_order_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'Order not found.');
    END IF;

    IF v_order.fulfillment_type NOT IN ('delivery', 'pickup') THEN
        RETURN jsonb_build_object(
            'success', true,
            'skipped', true,
            'reason', 'UNSUPPORTED_FULFILLMENT_TYPE'
        );
    END IF;

    -- Strictly forbid issuing codes for unpaid, cancelled, completed, or refunded orders
    IF v_order.fulfillment_type = 'pickup' THEN
        IF v_order.status NOT IN ('CONFIRMED', 'PAID', 'ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP') THEN
            RETURN jsonb_build_object(
                'success', false,
                'skipped', true,
                'reason', 'ORDER_NOT_ELIGIBLE',
                'status', v_order.status
            );
        END IF;
    ELSE
        IF v_order.status NOT IN ('CONFIRMED', 'PAID', 'ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP', 'IN_TRANSIT') THEN
            RETURN jsonb_build_object(
                'success', false,
                'skipped', true,
                'reason', 'ORDER_NOT_ELIGIBLE',
                'status', v_order.status
            );
        END IF;
    END IF;

    -- Idempotency: preserve existing code (including active legacy 6-digit codes)
    SELECT id, status INTO v_existing
    FROM public.order_delivery_codes
    WHERE order_id = p_order_id;

    IF FOUND THEN
        RETURN jsonb_build_object(
            'success', true,
            'already_issued', true,
            'code_status', v_existing.status
        );
    END IF;

    -- Retrieve (or defensively seed) server AES master secret
    SELECT key_material INTO v_master_key
    FROM public.server_crypto_secrets
    WHERE key_name = 'delivery_code_aes_v1';

    IF v_master_key IS NULL THEN
        INSERT INTO public.server_crypto_secrets (key_name, key_material)
        VALUES ('delivery_code_aes_v1', encode(gen_random_bytes(32), 'hex'))
        ON CONFLICT (key_name) DO NOTHING;

        SELECT key_material INTO v_master_key
        FROM public.server_crypto_secrets
        WHERE key_name = 'delivery_code_aes_v1';
    END IF;

    -- Explicitly validate 32-byte (64-hex-character) master key; never silently replace a malformed key
    IF v_master_key IS NULL OR v_master_key !~ '^[0-9a-fA-F]{64}$' THEN
        RAISE EXCEPTION 'Delivery code master key is unavailable or invalid.';
    END IF;

    v_master_key_bytes := decode(v_master_key, 'hex');
    IF v_master_key_bytes IS NULL OR octet_length(v_master_key_bytes) != 32 THEN
        RAISE EXCEPTION 'Delivery code master key is unavailable or invalid.';
    END IF;

    v_code_salt := encode(gen_random_bytes(16), 'hex');
    v_plain_code := public.generate_numeric_delivery_code();
    v_code_hash := encode(digest(v_code_salt || ':' || p_order_id::TEXT || ':' || v_plain_code, 'sha256'), 'hex');
    v_derived_key := encode(hmac(v_code_salt || ':' || p_order_id::TEXT, v_master_key, 'sha256'), 'hex');
    v_encrypted_code := pgp_sym_encrypt(v_plain_code, v_derived_key, 'cipher-algo=aes256');

    INSERT INTO public.order_delivery_codes (
        order_id,
        code_salt,
        code_hash,
        encrypted_code,
        status,
        expires_at,
        created_at,
        updated_at
    ) VALUES (
        p_order_id,
        v_code_salt,
        v_code_hash,
        v_encrypted_code,
        'ACTIVE',
        v_now + INTERVAL '24 hours',
        v_now,
        v_now
    )
    ON CONFLICT (order_id) DO NOTHING;

    INSERT INTO public.audit_logs (
        action,
        performed_by,
        target_type,
        target_id,
        details
    ) VALUES (
        'DELIVERY_VERIFICATION_CODE_ISSUED',
        'system:delivery_verification',
        'order',
        p_order_id::TEXT,
        jsonb_build_object(
            'order_number', v_order.order_number,
            'fulfillment_type', v_order.fulfillment_type,
            'code_status', 'ACTIVE',
            'expires_at', v_now + INTERVAL '24 hours'
        )
    );

    RETURN jsonb_build_object(
        'success', true,
        'issued', true,
        'code_status', 'ACTIVE'
    );
END;
$$;

REVOKE ALL ON FUNCTION public.issue_order_delivery_code(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.issue_order_delivery_code(UUID) TO service_role;


-- 3. CUSTOMER RECEIPT RETRIEVAL FOR BOTH DELIVERY & PICKUP VERIFICATION CODES
CREATE OR REPLACE FUNCTION public.get_order_by_receipt(
    p_order_id UUID,
    p_receipt_token TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
    v_order RECORD;
    v_items JSONB;
    v_events JSONB;
    v_token_hash TEXT;
    v_is_customer_authorized BOOLEAN := FALSE;
    v_dc RECORD;
    v_master_key TEXT;
    v_derived_key TEXT;
    v_delivery_code TEXT := NULL;
    v_delivery_code_status TEXT := NULL;
    v_delivery_code_expires_at TIMESTAMPTZ := NULL;
    v_delivery_verified_at TIMESTAMPTZ := NULL;
BEGIN
    IF p_order_id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'Order ID is required.');
    END IF;

    IF p_receipt_token IS NOT NULL AND TRIM(p_receipt_token) != '' THEN
        v_token_hash := encode(digest(TRIM(p_receipt_token), 'sha256'), 'hex');
    ELSE
        v_token_hash := NULL;
    END IF;

    SELECT o.*,
           CASE WHEN (v_token_hash IS NOT NULL AND o.receipt_token_hash = v_token_hash)
                  OR (auth.uid() IS NOT NULL AND o.customer_id = auth.uid()) THEN TRUE
                ELSE FALSE
           END AS is_customer_owner,
           CASE WHEN (v_token_hash IS NOT NULL AND o.receipt_token_hash = v_token_hash)
                  OR (auth.uid() IS NOT NULL AND o.customer_id = auth.uid())
                  OR public.is_staff_or_admin() THEN TRUE
                ELSE FALSE
           END AS is_authorized
    INTO v_order
    FROM public.orders o
    WHERE o.id = p_order_id;

    IF NOT FOUND OR NOT v_order.is_authorized THEN
        RETURN jsonb_build_object('success', false, 'error', 'Order not found or unauthorized access.');
    END IF;

    v_is_customer_authorized := COALESCE(v_order.is_customer_owner, FALSE);

    -- Decrypt active verification code STRICTLY for the authorized customer or receipt-token holder
    -- when the order is a paid/active delivery or pickup order. Never expose to staff or unpaid/cancelled orders.
    IF v_is_customer_authorized
       AND v_order.fulfillment_type IN ('delivery', 'pickup')
       AND v_order.status IN ('CONFIRMED', 'PAID', 'ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP', 'IN_TRANSIT', 'DELIVERED') THEN
        SELECT id, code_salt, encrypted_code, status, expires_at, verified_at
        INTO v_dc
        FROM public.order_delivery_codes
        WHERE order_id = p_order_id;

        IF FOUND THEN
            v_delivery_code_status := v_dc.status;
            v_delivery_code_expires_at := v_dc.expires_at;
            v_delivery_verified_at := v_dc.verified_at;

            IF v_dc.status = 'ACTIVE'
               AND v_dc.expires_at > clock_timestamp()
               AND v_order.status != 'DELIVERED' THEN
                SELECT key_material INTO v_master_key
                FROM public.server_crypto_secrets
                WHERE key_name = 'delivery_code_aes_v1';

                IF v_master_key IS NOT NULL THEN
                    v_derived_key := encode(hmac(v_dc.code_salt || ':' || p_order_id::TEXT, v_master_key, 'sha256'), 'hex');
                    v_delivery_code := pgp_sym_decrypt(v_dc.encrypted_code, v_derived_key);
                END IF;
            END IF;
        END IF;
    END IF;

    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'id', oi.id,
                'product_id', oi.product_id,
                'product_name', oi.product_name,
                'size_name', oi.size_name,
                'size_price', oi.size_price,
                'quantity', oi.quantity,
                'unit_base_price', oi.unit_base_price,
                'customizations_total', oi.customizations_total,
                'item_total', oi.item_total,
                'half_secondary_flavor', oi.half_secondary_flavor,
                'special_instructions', oi.special_instructions,
                'customizations', (
                    SELECT COALESCE(
                        jsonb_agg(
                            jsonb_build_object(
                                'option_id', oic.option_id,
                                'option_name', oic.option_name,
                                'price', oic.price
                            )
                        ),
                        '[]'::jsonb
                    )
                    FROM public.order_item_customizations oic
                    WHERE oic.order_item_id = oi.id
                )
            )
        ),
        '[]'::jsonb
    )
    INTO v_items
    FROM public.order_items oi
    WHERE oi.order_id = p_order_id;

    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'id', e.id,
                'previous_status', e.previous_status,
                'new_status', e.new_status,
                'version', e.version,
                'title', e.title,
                'description', e.description,
                'created_at', e.created_at
            )
            ORDER BY e.created_at ASC
        ),
        '[]'::jsonb
    )
    INTO v_events
    FROM public.order_status_events e
    WHERE e.order_id = p_order_id;

    RETURN jsonb_build_object(
        'success', true,
        'order', jsonb_build_object(
            'id', v_order.id,
            'order_number', v_order.order_number,
            'customer_id', v_order.customer_id,
            'guest_name', v_order.guest_name,
            'guest_phone', v_order.guest_phone,
            'guest_email', v_order.guest_email,
            'fulfillment_type', v_order.fulfillment_type,
            'landmark_name', v_order.landmark_name,
            'delivery_address', v_order.delivery_address,
            'delivery_notes', v_order.delivery_notes,
            'subtotal', v_order.subtotal,
            'delivery_fee', v_order.delivery_fee,
            'discount_amount', v_order.discount_amount,
            'total', v_order.total,
            'status', v_order.status,
            'version', v_order.version,
            'refund_status', v_order.refund_status,
            'rejection_reason', v_order.rejection_reason,
            'accepted_at', v_order.accepted_at,
            'prepared_at', v_order.prepared_at,
            'ready_at', v_order.ready_at,
            'in_transit_at', v_order.in_transit_at,
            'completed_at', v_order.completed_at,
            'payment_reference', v_order.payment_reference,
            'delivery_verification_code', v_delivery_code,
            'delivery_code_status', v_delivery_code_status,
            'delivery_code_expires_at', v_delivery_code_expires_at,
            'delivery_verified_at', v_delivery_verified_at,
            'created_at', v_order.created_at,
            'updated_at', v_order.updated_at,
            'items', v_items,
            'events', v_events
        )
    );
END;
$$;

REVOKE ALL ON FUNCTION public.get_order_by_receipt(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_order_by_receipt(UUID, TEXT) TO authenticated, anon, service_role;


-- 4. DEDICATED CUSTOMER CODE RETRIEVAL RPC (DELIVERY + PICKUP, STRICT OWNERSHIP)
CREATE OR REPLACE FUNCTION public.get_delivery_verification_code(
    p_order_id UUID,
    p_receipt_token TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
    v_order RECORD;
    v_dc RECORD;
    v_token_hash TEXT;
    v_is_authorized BOOLEAN := FALSE;
    v_master_key TEXT;
    v_derived_key TEXT;
    v_plain_code TEXT := NULL;
BEGIN
    IF p_order_id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'code', 'INVALID_ORDER_ID', 'message', 'Order ID is required.');
    END IF;

    IF p_receipt_token IS NOT NULL AND TRIM(p_receipt_token) != '' THEN
        v_token_hash := encode(digest(TRIM(p_receipt_token), 'sha256'), 'hex');
    ELSE
        v_token_hash := NULL;
    END IF;

    SELECT id, order_number, customer_id, receipt_token_hash, fulfillment_type, status
    INTO v_order
    FROM public.orders
    WHERE id = p_order_id;

    IF FOUND THEN
        IF v_token_hash IS NOT NULL AND v_order.receipt_token_hash IS NOT NULL
           AND public.constant_time_hex_equal(v_token_hash, v_order.receipt_token_hash) THEN
            v_is_authorized := TRUE;
        ELSIF auth.uid() IS NOT NULL AND v_order.customer_id = auth.uid() THEN
            v_is_authorized := TRUE;
        END IF;
    END IF;

    IF NOT FOUND OR NOT v_is_authorized THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'UNAUTHORIZED',
            'message', 'Order not found or unauthorized access.'
        );
    END IF;

    IF v_order.fulfillment_type NOT IN ('delivery', 'pickup') THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'INVALID_FULFILLMENT',
            'message', 'Verification codes apply only to delivery and pickup orders.'
        );
    END IF;

    IF v_order.status IN ('DRAFT', 'PENDING_PAYMENT', 'CANCELLED', 'REFUNDED') THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'ORDER_NOT_ELIGIBLE',
            'message', 'No active verification code exists for unpaid or cancelled orders.',
            'order_status', v_order.status
        );
    END IF;

    SELECT id, code_salt, encrypted_code, status, expires_at, verified_at
    INTO v_dc
    FROM public.order_delivery_codes
    WHERE order_id = p_order_id;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'CODE_NOT_FOUND',
            'message', 'Verification code is not yet available.'
        );
    END IF;

    IF v_dc.status = 'ACTIVE' AND v_dc.expires_at > clock_timestamp() AND v_order.status != 'DELIVERED' THEN
        SELECT key_material INTO v_master_key
        FROM public.server_crypto_secrets
        WHERE key_name = 'delivery_code_aes_v1';

        IF v_master_key IS NOT NULL THEN
            v_derived_key := encode(hmac(v_dc.code_salt || ':' || p_order_id::TEXT, v_master_key, 'sha256'), 'hex');
            v_plain_code := pgp_sym_decrypt(v_dc.encrypted_code, v_derived_key);
        END IF;
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'order_id', v_order.id,
        'order_number', v_order.order_number,
        'fulfillment_type', v_order.fulfillment_type,
        'code_status', v_dc.status,
        'verification_code', v_plain_code,
        'expires_at', v_dc.expires_at,
        'verified_at', v_dc.verified_at
    );
END;
$$;

REVOKE ALL ON FUNCTION public.get_delivery_verification_code(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_delivery_verification_code(UUID, TEXT) TO authenticated, anon, service_role;


-- 5. TRANSITIONAL 4-DIGIT & LEGACY 6-DIGIT RIDER VERIFICATION RPC (DELIVERY ONLY)
CREATE OR REPLACE FUNCTION public.verify_delivery_code(
    p_order_id UUID,
    p_code TEXT,
    p_expected_current_status public.order_status DEFAULT 'IN_TRANSIT'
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

    -- 1. Strict rider authentication & role verification
    IF v_caller_id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'UNAUTHENTICATED',
            'message', 'Authentication required to verify delivery.'
        );
    END IF;

    SELECT role INTO v_caller_role
    FROM public.profiles
    WHERE id = v_caller_id;

    IF v_caller_role IS NULL OR v_caller_role != 'rider' THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'FORBIDDEN',
            'message', 'Access denied. Only registered delivery riders can validate delivery codes.'
        );
    END IF;

    IF p_order_id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'INVALID_ORDER_ID',
            'message', 'Order ID is required.'
        );
    END IF;

    -- Accept newly issued 4-digit codes and preserved legacy 6-digit active delivery codes
    v_clean_code := regexp_replace(COALESCE(p_code, ''), '\s+', '', 'g');
    IF v_clean_code !~ '^(\d{4}|\d{6})$' THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'INVALID_CODE_FORMAT',
            'message', 'Please enter the customer''s 4-digit delivery verification code (or 6-digit legacy code).'
        );
    END IF;

    -- 2. Lock order row exclusively
    SELECT * INTO v_order
    FROM public.orders
    WHERE id = p_order_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'ORDER_NOT_FOUND',
            'message', 'Delivery order not found.'
        );
    END IF;

    -- 3. Strict fulfillment & rider assignment ownership checks
    IF v_order.fulfillment_type != 'delivery' THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'INVALID_FULFILLMENT',
            'message', 'Delivery verification codes apply only to delivery orders.'
        );
    END IF;

    IF v_order.assigned_rider_id IS NULL OR v_order.assigned_rider_id != v_caller_id THEN
        INSERT INTO public.audit_logs (
            action, performed_by, target_type, target_id, details
        ) VALUES (
            'DELIVERY_CODE_UNAUTHORIZED_RIDER_ATTEMPT',
            v_caller_id::TEXT,
            'order',
            p_order_id::TEXT,
            jsonb_build_object(
                'order_number', v_order.order_number,
                'assigned_rider_id', v_order.assigned_rider_id,
                'caller_id', v_caller_id
            )
        );

        RETURN jsonb_build_object(
            'success', false,
            'code', 'RIDER_NOT_ASSIGNED',
            'message', 'You are not assigned to this delivery order.'
        );
    END IF;

    IF v_order.status = 'DELIVERED' THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'CODE_ALREADY_USED',
            'message', 'This delivery has already been verified and completed.',
            'already_delivered', true,
            'current_status', v_order.status
        );
    END IF;

    IF v_order.status IN ('CANCELLED', 'REFUNDED', 'DRAFT', 'PENDING_PAYMENT') THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'ORDER_NOT_ELIGIBLE',
            'message', 'This order is not eligible for delivery verification.',
            'current_status', v_order.status
        );
    END IF;

    IF p_expected_current_status IS NOT NULL AND v_order.status != p_expected_current_status THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'CONCURRENT_MODIFICATION',
            'message', 'Order status changed before verification. Please refresh your queue.',
            'current_status', v_order.status,
            'version', v_order.version
        );
    END IF;

    IF v_order.status != 'IN_TRANSIT' THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'INVALID_SOURCE_STATE',
            'message', 'Order must be IN TRANSIT before verifying delivery handover.',
            'current_status', v_order.status
        );
    END IF;

    -- 4. Lock verification code row and enforce rate limiting / expiry / consumption
    SELECT * INTO v_dc
    FROM public.order_delivery_codes
    WHERE order_id = p_order_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'CODE_NOT_ISSUED',
            'message', 'No delivery verification code was issued for this order. Contact store dispatch.'
        );
    END IF;

    IF v_dc.status = 'VERIFIED' THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'CODE_ALREADY_USED',
            'message', 'This delivery verification code has already been used.',
            'already_delivered', true
        );
    END IF;

    IF v_dc.status = 'REVOKED' THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'CODE_REVOKED',
            'message', 'This delivery verification code has been revoked.'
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
            'message', 'This delivery verification code has expired. Please contact store dispatch.'
        );
    END IF;

    IF v_dc.locked_until IS NOT NULL AND v_now < v_dc.locked_until THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'TOO_MANY_ATTEMPTS',
            'message', 'Too many incorrect code attempts. Verification is temporarily locked. Contact store dispatch.',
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

        INSERT INTO public.audit_logs (
            action, performed_by, target_type, target_id, details
        ) VALUES (
            'DELIVERY_CODE_VERIFICATION_FAILED',
            v_caller_id::TEXT,
            'order',
            p_order_id::TEXT,
            jsonb_build_object(
                'order_number', v_order.order_number,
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
            'message', 'Incorrect delivery verification code. Please check with the customer and try again.',
            'remaining_attempts', GREATEST(0, v_dc.max_attempts - v_new_failed)
        );
    END IF;

    -- 6. Valid code: consume atomically and delegate state transition to transition_order_status
    UPDATE public.order_delivery_codes
    SET status = 'VERIFIED',
        verified_at = v_now,
        verified_by_rider_id = v_caller_id,
        last_attempt_at = v_now,
        locked_until = NULL,
        updated_at = v_now
    WHERE id = v_dc.id
      AND status = 'ACTIVE';

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'CODE_ALREADY_USED',
            'message', 'Delivery verification code was already consumed.'
        );
    END IF;

    PERFORM set_config('aypizza.delivery_code_verified_order', p_order_id::TEXT, true);

    v_transition_res := public.transition_order_status(
        p_order_id,
        'DELIVERED'::public.order_status,
        NULL,
        NULL,
        p_expected_current_status
    );

    IF COALESCE((v_transition_res->>'success')::BOOLEAN, FALSE) IS NOT TRUE THEN
        RAISE EXCEPTION 'Delivery transition failed after verification: %', COALESCE(v_transition_res->>'message', 'Unknown error');
    END IF;

    INSERT INTO public.audit_logs (
        action, performed_by, target_type, target_id, details
    ) VALUES (
        'DELIVERY_CODE_VERIFIED',
        v_caller_id::TEXT,
        'order',
        p_order_id::TEXT,
        jsonb_build_object(
            'order_number', v_order.order_number,
            'rider_id', v_caller_id,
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

REVOKE ALL ON FUNCTION public.verify_delivery_code(UUID, TEXT, public.order_status) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.verify_delivery_code(UUID, TEXT, public.order_status) TO authenticated;


-- 6. HARDEN transition_order_status TO PREVENT NON-RIDER STAFF BYPASS ON DELIVERY COMPLETION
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

    -- Delivery completion ALWAYS requires prior assigned-rider code verification via verify_delivery_code
    -- (closes bypass for both riders and KDS/counter/manager/admin staff roles)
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


-- 7. CLOSE LEGACY DIRECT-UPDATE RLS BYPASS ON public.orders
-- Zero legitimate client or staff workflows call `.from('orders').update(...)`;
-- all state, rider-assignment, cancellation, and refund updates execute via
-- audited SECURITY DEFINER RPCs.
DROP POLICY IF EXISTS "Staff update orders" ON public.orders;
REVOKE UPDATE ON TABLE public.orders FROM PUBLIC, anon, authenticated;
GRANT UPDATE ON TABLE public.orders TO service_role;


-- 8. SAFE IDEMPOTENT BACKFILL FOR ELIGIBLE EXISTING PAID IN-FLIGHT PICKUP ORDERS
-- Preserves all existing active delivery codes untouched and strictly requires
-- both an eligible active pickup status AND a verified successful payment record.
DO $$
DECLARE
    v_ord RECORD;
    v_issue_res JSONB;
BEGIN
    FOR v_ord IN
        SELECT o.id
        FROM public.orders o
        WHERE o.fulfillment_type = 'pickup'
          AND o.status IN ('CONFIRMED', 'PAID', 'ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP')
          AND COALESCE(o.refund_status, 'NOT_APPLICABLE') = 'NOT_APPLICABLE'
          AND COALESCE(TRIM(o.payment_reference), '') != ''
          AND EXISTS (
              SELECT 1
              FROM public.payment_transactions pt
              WHERE pt.order_id = o.id
                AND pt.status = 'success'
          )
          AND NOT EXISTS (
              SELECT 1
              FROM public.order_delivery_codes dc
              WHERE dc.order_id = o.id
          )
    LOOP
        v_issue_res := public.issue_order_delivery_code(v_ord.id);
        IF COALESCE((v_issue_res->>'success')::BOOLEAN, FALSE) IS NOT TRUE THEN
            RAISE EXCEPTION 'Pickup verification code backfill failed for order %: %',
                v_ord.id,
                COALESCE(v_issue_res->>'error', v_issue_res->>'reason', 'Unknown error.');
        END IF;
    END LOOP;
END;
$$;
