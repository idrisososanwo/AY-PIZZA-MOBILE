-- =============================================================================
-- AY PIZZA POSTGRESQL SCHEMA MIGRATION
-- Migration: 20261218000001_sadr_01_saved_addresses_permissions.sql
-- Description: SADR-01 — Saved Addresses & Delivery Landmarks Least-Privilege Fix
--
-- Scope (narrowly restricted to Saved Addresses & Landmark Lookup tables):
--   1. public.delivery_zones:
--      - Revokes over-broad default privileges (TRUNCATE/REFERENCES/TRIGGER/MAINTAIN)
--        from PUBLIC, anon, and authenticated.
--      - Grants SELECT exclusively to anon and authenticated.
--      - Ensures active-zone read RLS policy permits anon and authenticated reads
--        (with staff/admin visibility for inactive zones via public.is_staff_or_admin()).
--   2. public.delivery_landmarks:
--      - Revokes over-broad default privileges from PUBLIC, anon, and authenticated.
--      - Grants SELECT to anon and SELECT, INSERT, UPDATE to authenticated (no
--        DELETE, TRUNCATE, REFERENCES, or TRIGGER privileges).
--      - Ensures active-landmark read RLS policy permits anon and authenticated reads,
--        while existing staff/admin INSERT/UPDATE RLS policies reject non-staff writes.
--   3. public.customer_addresses:
--      - Revokes all privileges from PUBLIC and anon (and resets authenticated defaults
--        so TRUNCATE, REFERENCES, TRIGGER, MAINTAIN are removed).
--      - Grants strictly SELECT, INSERT, UPDATE, DELETE to authenticated.
--      - Replaces legacy FOR ALL policy with explicit per-operation RLS policies
--        scoped TO authenticated with both USING and WITH CHECK ownership checks.
--   4. Does NOT alter schema-wide ALTER DEFAULT PRIVILEGES or unrelated tables.
-- =============================================================================

-- 1. ENSURE ROW-LEVEL SECURITY REMAINS ENABLED ON TARGET TABLES
ALTER TABLE public.delivery_zones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_landmarks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_addresses ENABLE ROW LEVEL SECURITY;

-- 2. LEAST-PRIVILEGE TABLE GRANTS
-- Delivery Zones: read-only for anon & authenticated
REVOKE ALL ON TABLE public.delivery_zones FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.delivery_zones TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.delivery_zones TO service_role;

-- Delivery Landmarks: read-only for anon; SELECT/INSERT/UPDATE for authenticated
-- (regular customers remain blocked from writes by Staff/Admin RLS policies; no DELETE/TRUNCATE/REFERENCES/TRIGGER)
REVOKE ALL ON TABLE public.delivery_landmarks FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.delivery_landmarks TO anon, authenticated;
GRANT INSERT, UPDATE ON TABLE public.delivery_landmarks TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.delivery_landmarks TO service_role;

-- Customer Addresses: self-service CRUD strictly for authenticated users (zero anon/PUBLIC access)
REVOKE ALL ON TABLE public.customer_addresses FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.customer_addresses TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.customer_addresses TO service_role;

-- 3. RLS POLICIES: DELIVERY ZONES & LANDMARKS (ACTIVE RECORDS FOR CUSTOMERS, FULL READ FOR STAFF/ADMIN)
DROP POLICY IF EXISTS "Public read active delivery zones" ON public.delivery_zones;
CREATE POLICY "Public read active delivery zones"
    ON public.delivery_zones
    FOR SELECT
    TO anon, authenticated
    USING (is_active = TRUE OR public.is_staff_or_admin());

DROP POLICY IF EXISTS "Public read active delivery landmarks" ON public.delivery_landmarks;
CREATE POLICY "Public read active delivery landmarks"
    ON public.delivery_landmarks
    FOR SELECT
    TO anon, authenticated
    USING (is_active = TRUE OR public.is_staff_or_admin());

-- Note: Existing staff/admin write RLS policies on public.delivery_landmarks
-- ("Staff or Admin insert delivery landmarks", "Staff or Admin update delivery landmarks")
-- are preserved intact.

-- 4. RLS POLICIES: CUSTOMER ADDRESSES (EXPLICIT PER-OPERATION OWNERSHIP ENFORCEMENT)
DROP POLICY IF EXISTS "Users manage own addresses" ON public.customer_addresses;
DROP POLICY IF EXISTS "Customers read own addresses" ON public.customer_addresses;
DROP POLICY IF EXISTS "Customers insert own addresses" ON public.customer_addresses;
DROP POLICY IF EXISTS "Customers update own addresses" ON public.customer_addresses;
DROP POLICY IF EXISTS "Customers delete own addresses" ON public.customer_addresses;

CREATE POLICY "Customers read own addresses"
    ON public.customer_addresses
    FOR SELECT
    TO authenticated
    USING (auth.uid() IS NOT NULL AND auth.uid() = customer_id);

CREATE POLICY "Customers insert own addresses"
    ON public.customer_addresses
    FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() IS NOT NULL AND auth.uid() = customer_id);

CREATE POLICY "Customers update own addresses"
    ON public.customer_addresses
    FOR UPDATE
    TO authenticated
    USING (auth.uid() IS NOT NULL AND auth.uid() = customer_id)
    WITH CHECK (auth.uid() IS NOT NULL AND auth.uid() = customer_id);

CREATE POLICY "Customers delete own addresses"
    ON public.customer_addresses
    FOR DELETE
    TO authenticated
    USING (auth.uid() IS NOT NULL AND auth.uid() = customer_id);
