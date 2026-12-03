-- =============================================================================
-- AY PIZZA PRODUCTION POSTGRESQL SCHEMA MIGRATION
-- Migration: 20261112000001_phase2_1_secure_rider_deliveries.sql
-- Description: Phase 2.1 / 2.1.1 — Secure Rider Delivery Retrieval & Scoped Access.
--   1. Creates server-side get_rider_deliveries() RPC with strict ownership isolation.
--   2. Enforces mandatory non-null auth.uid() and caller database role = 'rider'.
--   3. Strictly validates p_statuses against a server-side allowlist.
--   4. Restricts data access strictly to delivery orders where assigned_rider_id = auth.uid().
--   5. Excludes pickup orders, unassigned orders, and orders assigned to other couriers.
--   6. Omits financial totals (subtotal, delivery fee, total, unit prices) and internal staff notes.
--   7. Returns essential delivery details (customer contact, landmark, address, items, instructions).
--   8. Restricted execution: revoked from PUBLIC, anon, and service_role; granted ONLY to authenticated.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.get_rider_deliveries(
    p_statuses public.order_status[] DEFAULT ARRAY['READY_FOR_PICKUP', 'IN_TRANSIT', 'DELIVERED']::public.order_status[]
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_caller_id UUID;
    v_caller_role public.user_role;
    v_target_statuses public.order_status[];
    v_status_item public.order_status;
    v_result JSONB;
BEGIN
    v_caller_id := auth.uid();

    -- 1. STRICT AUTHENTICATION: Require non-null auth.uid() on every invocation
    IF v_caller_id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'UNAUTHENTICATED',
            'message', 'Authentication required for rider delivery access.'
        );
    END IF;

    -- 2. ROLE VERIFICATION: Caller MUST possess the 'rider' role
    SELECT role INTO v_caller_role
    FROM public.profiles
    WHERE id = v_caller_id;

    IF v_caller_role IS NULL OR v_caller_role != 'rider' THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'FORBIDDEN',
            'message', 'Access denied. Caller is not registered as a delivery rider.'
        );
    END IF;

    -- 3. STATUS VALIDATION: Validate against permitted rider status allowlist
    -- Permitted: READY_FOR_PICKUP, IN_TRANSIT, DELIVERED
    IF p_statuses IS NULL OR array_length(p_statuses, 1) IS NULL THEN
        v_target_statuses := ARRAY['READY_FOR_PICKUP', 'IN_TRANSIT', 'DELIVERED']::public.order_status[];
    ELSE
        FOREACH v_status_item IN ARRAY p_statuses LOOP
            IF v_status_item IS NULL OR v_status_item NOT IN ('READY_FOR_PICKUP', 'IN_TRANSIT', 'DELIVERED') THEN
                RETURN jsonb_build_object(
                    'success', false,
                    'code', 'INVALID_STATUS',
                    'message', 'Requested statuses contain values not permitted for delivery riders. Permitted: READY_FOR_PICKUP, IN_TRANSIT, DELIVERED.'
                );
            END IF;
        END LOOP;
        v_target_statuses := p_statuses;
    END IF;

    -- 4. QUERY ASSIGNED DELIVERIES EXCLUSIVELY FOR CALLER
    -- Constraints enforced:
    -- - fulfillment_type = 'delivery' (pickup orders never routed to riders)
    -- - assigned_rider_id = v_caller_id (strict ownership: cannot supply or see other rider's ID)
    -- - status = ANY(v_target_statuses)
    -- Privacy / Scoping enforced:
    -- - Financial totals (subtotal, delivery_fee, total) and internal staff_notes are OMITTED.
    -- - Item unit prices and customization prices are OMITTED.
    -- Order prioritized:
    -- 1. Active deliveries first: IN_TRANSIT (1), READY_FOR_PICKUP (2), others (3)
    -- 2. Newest operational timestamp descending
    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'id', o.id,
                'orderNumber', o.order_number,
                'status', o.status,
                'fulfillmentType', o.fulfillment_type,
                'landmarkName', o.landmark_name,
                'deliveryAddress', o.delivery_address,
                'deliveryNotes', o.delivery_notes,
                'guestName', o.guest_name,
                'guestPhone', o.guest_phone,
                'assignedRiderId', o.assigned_rider_id,
                'createdAt', o.created_at,
                'acceptedAt', o.accepted_at,
                'preparedAt', o.prepared_at,
                'readyAt', o.ready_at,
                'inTransitAt', o.in_transit_at,
                'completedAt', o.completed_at,
                'items', (
                    SELECT COALESCE(
                        jsonb_agg(
                            jsonb_build_object(
                                'id', oi.id,
                                'productName', oi.product_name,
                                'sizeName', oi.size_name,
                                'quantity', oi.quantity,
                                'halfSecondaryFlavor', oi.half_secondary_flavor,
                                'flavors', oi.flavors,
                                'specialInstructions', oi.special_instructions,
                                'customizations', (
                                    SELECT COALESCE(
                                        jsonb_agg(
                                            jsonb_build_object(
                                                'id', oic.id,
                                                'optionName', oic.option_name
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
                    FROM public.order_items oi
                    WHERE oi.order_id = o.id
                )
            )
            ORDER BY 
                CASE o.status 
                    WHEN 'IN_TRANSIT' THEN 1 
                    WHEN 'READY_FOR_PICKUP' THEN 2 
                    ELSE 3 
                END ASC,
                COALESCE(o.in_transit_at, o.ready_at, o.created_at) DESC
        ),
        '[]'::jsonb
    ) INTO v_result
    FROM public.orders o
    WHERE o.fulfillment_type = 'delivery'
      AND o.assigned_rider_id = v_caller_id
      AND o.status = ANY(v_target_statuses);

    RETURN jsonb_build_object(
        'success', true,
        'riderId', v_caller_id,
        'count', jsonb_array_length(v_result),
        'deliveries', v_result
    );
END;
$$;

-- 5. PERMISSION RESTRICTION: Revoke from public, anon, and service_role; grant ONLY to authenticated
REVOKE ALL ON FUNCTION public.get_rider_deliveries(public.order_status[]) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.get_rider_deliveries(public.order_status[]) TO authenticated;
