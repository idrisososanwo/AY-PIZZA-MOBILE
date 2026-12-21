-- =============================================================================
-- AY PIZZA — Safe Pending-Payment Customer Order Cancellation
-- Migration: 20261220000001_paystack_pending_payment_cancellation.sql
--
-- 1. Replaces the 3-arg cancel_order_by_customer(UUID, TEXT, TEXT) cleanly
--    with a single 4-arg function (p_expected_status DEFAULT NULL) so PostgREST
--    3-arg named RPC calls and 4-arg expected-status calls are unambiguous.
-- 2. Preserves canonical lock order: orders FOR UPDATE -> payment_transactions.
-- 3. Adds PENDING_PAYMENT cancellation branch with blocking checks for active,
--    ambiguous, or settled payment transactions, setting refund_status to
--    NOT_APPLICABLE and expiring only initialized attempts.
-- 4. Preserves existing CONFIRMED cancellation (REFUND_REQUIRED + code revoke).
-- =============================================================================

BEGIN;

DROP FUNCTION IF EXISTS public.cancel_order_by_customer(UUID, TEXT, TEXT);

CREATE OR REPLACE FUNCTION public.cancel_order_by_customer(
    p_order_id UUID,
    p_receipt_token TEXT DEFAULT NULL,
    p_reason TEXT DEFAULT NULL,
    p_expected_status public.order_status DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
    v_order RECORD;
    v_caller_id UUID;
    v_now TIMESTAMPTZ := clock_timestamp();
    v_token_hash TEXT;
    v_is_authorized BOOLEAN := FALSE;
    v_cancellation_reason TEXT;
    v_blocking_tx_status TEXT;
BEGIN
    v_caller_id := auth.uid();

    IF p_order_id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'INVALID_ORDER_ID',
            'message', 'Order ID is required.'
        );
    END IF;

    -- 1. Canonical lock order: acquire orders row lock BEFORE reading/updating payment_transactions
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

    -- 2. Verify Customer Ownership or Valid Cryptographic Receipt Token
    IF p_receipt_token IS NOT NULL AND TRIM(p_receipt_token) != '' THEN
        v_token_hash := encode(digest(TRIM(p_receipt_token), 'sha256'), 'hex');
        IF v_order.receipt_token_hash = v_token_hash THEN
            v_is_authorized := TRUE;
        END IF;
    END IF;

    IF NOT v_is_authorized AND v_caller_id IS NOT NULL THEN
        IF v_order.customer_id = v_caller_id THEN
            v_is_authorized := TRUE;
        END IF;
    END IF;

    IF NOT v_is_authorized THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'UNAUTHORIZED',
            'message', 'You do not have permission to cancel this order.'
        );
    END IF;

    -- 3. Idempotent already-cancelled check
    IF v_order.status = 'CANCELLED' THEN
        RETURN jsonb_build_object(
            'success', true,
            'code', 'ALREADY_CANCELLED',
            'message', 'Order is already cancelled.',
            'order_id', v_order.id,
            'order_number', v_order.order_number,
            'status', v_order.status,
            'refund_status', v_order.refund_status
        );
    END IF;

    -- 4. Expected-status guard (prevents stale unpaid-cancel from cancelling a newly CONFIRMED order)
    IF p_expected_status IS NOT NULL AND v_order.status != p_expected_status THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'ORDER_STATUS_CHANGED',
            'message', 'Your order status has changed. Please review the updated order.',
            'current_status', v_order.status
        );
    END IF;

    -- 5. Unpaid PENDING_PAYMENT cancellation branch
    IF v_order.status = 'PENDING_PAYMENT' THEN
        SELECT pt.status::TEXT INTO v_blocking_tx_status
        FROM public.payment_transactions pt
        WHERE pt.order_id = p_order_id
          AND pt.status IN (
              'initiating',
              'requires_reconciliation',
              'pending',
              'success',
              'duplicate_success_needs_refund',
              'paid_after_cancellation'
          )
        LIMIT 1;

        IF FOUND THEN
            RETURN jsonb_build_object(
                'success', false,
                'code', CASE
                    WHEN v_blocking_tx_status = 'initiating' THEN 'PAYMENT_IN_PROGRESS'
                    ELSE 'PAYMENT_VERIFICATION_REQUIRED'
                END,
                'message', 'A payment attempt is currently in progress or requires verification. Please tap Check Status before cancelling.',
                'current_status', v_order.status,
                'transaction_status', v_blocking_tx_status
            );
        END IF;

        v_cancellation_reason := COALESCE(NULLIF(TRIM(p_reason), ''), 'Cancelled by customer before payment');

        UPDATE public.orders
        SET status = 'CANCELLED',
            rejection_reason = v_cancellation_reason,
            refund_status = 'NOT_APPLICABLE',
            version = v_order.version + 1,
            updated_at = v_now
        WHERE id = p_order_id;

        -- Expire only initialized attempts; leave failed/expired/reversed intact
        UPDATE public.payment_transactions
        SET status = 'expired',
            updated_at = v_now
        WHERE order_id = p_order_id
          AND status = 'initialized';

        RETURN jsonb_build_object(
            'success', true,
            'code', 'CANCELLED_SUCCESSFULLY',
            'message', 'Your unpaid order has been cancelled.',
            'order_id', v_order.id,
            'order_number', v_order.order_number,
            'status', 'CANCELLED',
            'refund_status', 'NOT_APPLICABLE',
            'cancelled_at', v_now
        );
    END IF;

    -- 6. Paid pre-kitchen CONFIRMED cancellation branch (preserved verbatim)
    IF v_order.status != 'CONFIRMED' THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'ORDER_ALREADY_ACCEPTED',
            'message', 'This order has already been accepted by the kitchen and cannot be cancelled self-service. Please contact the store directly.',
            'current_status', v_order.status
        );
    END IF;

    v_cancellation_reason := COALESCE(NULLIF(TRIM(p_reason), ''), 'Cancelled by customer before kitchen acceptance');

    UPDATE public.orders
    SET status = 'CANCELLED',
        rejection_reason = v_cancellation_reason,
        refund_status = 'REFUND_REQUIRED',
        version = v_order.version + 1,
        updated_at = v_now
    WHERE id = p_order_id;

    UPDATE public.order_delivery_codes
    SET status = 'REVOKED',
        updated_at = v_now
    WHERE order_id = p_order_id
      AND status = 'ACTIVE';

    RETURN jsonb_build_object(
        'success', true,
        'code', 'CANCELLED_SUCCESSFULLY',
        'message', 'Your order has been cancelled successfully. A manager will review your refund.',
        'order_id', v_order.id,
        'order_number', v_order.order_number,
        'status', 'CANCELLED',
        'refund_status', 'REFUND_REQUIRED',
        'cancelled_at', v_now
    );
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_order_by_customer(UUID, TEXT, TEXT, public.order_status) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cancel_order_by_customer(UUID, TEXT, TEXT, public.order_status) TO authenticated, anon, service_role;

COMMENT ON FUNCTION public.cancel_order_by_customer(UUID, TEXT, TEXT, public.order_status) IS
  'Authoritative customer order cancellation. Gated by cryptographic receipt token or authenticated order ownership. Supports safe PENDING_PAYMENT cancellation (NOT_APPLICABLE) with transaction guards and CONFIRMED pre-kitchen cancellation (REFUND_REQUIRED).';

NOTIFY pgrst, 'reload schema';

COMMIT;
