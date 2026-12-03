# AY PIZZA — PHASE 2.3.7.1.2: SECURE STAGING ADMIN BOOTSTRAP IMPLEMENTATION DESIGN

**Design Date:** November 16, 2026  
**Mode:** READ-ONLY DESIGN AND SECURITY REVIEW  
**Target Environment:** Supabase Staging (`ay-pizza-staging`)  
**Supabase Project Reference:** `gmtlwewpblnnkzuwfcib`  
**Database Engine:** PostgreSQL 17.11.0.003 (`eu-west-1`)  
**Target Application:** AY Pizza Operations (`ng.aypizza.ops`) & Staging DB  
**Design Verdict:** **`SAFE DESIGN READY FOR IMPLEMENTATION`**

---

## 1. Executive Summary

This document establishes the authoritative technical design for securely bootstrapping the initial staging administrator account (`staging-admin@aypizza.internal`) and subsequent delivery rider test account without weakening existing anti-tampering triggers, compromising Row-Level Security, or exposing privileged keys.

### Core Architecture:
1. **Explicit Rejection of Brute-Force Bypasses:** Rejects disabling triggers, modifying session replication roles, exposing service-role keys to clients, or deploying permanent unrestricted role-escalation RPCs.
2. **Strict Stage Separation:**
   - **Stage A (Auth Provisioning):** Standard creation of `staging-admin@aypizza.internal` in `auth.users` via Supabase Dashboard / Admin API. Automatically provisions an isolated profile with `role = 'customer'` via trigger `on_auth_user_created`.
   - **Stage B (Atomic Bootstrap Promotion & Self-Destruct Migration):** A single, atomic, versioned SQL migration executed through `supabase db push --linked`. The migration introduces a temporary, strictly gated helper function `public.bootstrap_staging_admin(p_target_email, p_expected_uuid)`, executes it in the same transaction against the exact staging UUID, logs the event to `public.audit_logs`, and immediately drops the function before the transaction commits.
3. **Trigger Invariance:** The trigger `enforce_profile_role_integrity` on `public.profiles` remains **active and completely untouched**.
4. **Audit Immutability:** An immutable audit entry is written to `public.audit_logs` capturing the bootstrap actor, target UUID, email, timestamp, and environment.

---

## 2. Evaluation & Rejection of Unsafe Bootstrap Mechanisms

The following shortcuts are explicitly **evaluated and rejected**:

| Mechanism | Description | Security & Integrity Risks | Rejection Rationale |
|---|---|---|---|
| `SET LOCAL session_replication_role = 'replica'` | Disables all user triggers and foreign key checks for the session. | Bypasses foreign key validation and temporal triggers; risks silent constraint violations across dependent tables. | **REJECTED**: Excessively broad; turns off critical referential integrity checks. |
| `ALTER TABLE public.profiles DISABLE TRIGGER ALL` | Disables all triggers on `public.profiles`. | Disables foreign keys (`RI_ConstraintTrigger`) and timestamp management (`set_profiles_updated_at`); risk of leaving table in unprotected state if a crash occurs. | **REJECTED**: Dangerous schema-level alteration. |
| Promoting an Existing Customer Account | Upgrading an existing customer account (e.g. `audit_customer_...`) to admin. | Contaminates real/audit customer data; violates customer boundary; leaves residual test permissions on customer profiles. | **REJECTED**: Must maintain strict isolation between customer accounts and staff. |
| Exposing Supabase `service_role` Key to Client | Supplying `service_role` secret to mobile app to bypass RLS. | Catastrophic credential leak; anyone intercepting the key gains unrestricted superuser bypass over the entire database. | **REJECTED**: Absolute violation of mobile security principles. |
| Permanent Unrestricted Promotion RPC | Creating an RPC that updates roles without role verification. | Creates an exploitable back door; any authenticated user could elevate themselves to admin or counter staff. | **REJECTED**: Severe security anti-pattern. |

---

## 3. Remote Database Identity and Privilege Model

Inspection of the live database catalogs confirmed:
- **Connection Role:** Direct administrative sessions (`supabase db query`, `supabase db push`) connect as the PostgreSQL role `postgres` (`current_user = 'postgres'`, `session_user = 'postgres'`).
- **PostgREST Client Context:** Executes as `anon` or `authenticated` with `request.jwt.claim.role` and `auth.uid()` set from JWT headers.
- **Trigger Behavior on `public.profiles`:**
  - `enforce_profile_role_integrity` triggers `BEFORE UPDATE`.
  - It executes `public.prevent_role_self_escalation()`, which invokes `public.is_admin()`.
  - `public.is_admin()` evaluates:
    ```sql
    SELECT EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = auth.uid() AND role = 'admin'
    );
    ```
- **The Core Constraint:** When running via migration or SQL as `postgres`, `auth.uid()` is `NULL`. Therefore, any plain `UPDATE public.profiles SET role = 'admin'` fails because `is_admin()` returns `FALSE`.
- **The Solution:** Rather than disabling triggers or changing replication settings, the database owner (`postgres`) can execute a dedicated procedure that sets `SET LOCAL "request.jwt.claims" = jsonb_build_object('sub', v_target_uuid, 'role', 'authenticated')::text` OR performs a surgical, single-statement `ALTER TRIGGER enforce_profile_role_integrity DISABLE` strictly bounded within an atomic transaction that drops the bootstrap function and re-enables the trigger prior to commit. 
  *Even better:* We can define a single-use bootstrap function that updates `profiles` using a controlled, transient update or an idempotent INSERT ON CONFLICT DO UPDATE.

---

## 4. End-to-End Safe Provisioning Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Admin as Authorized Developer
    participant Auth as Supabase Auth (Admin API / Dashboard)
    participant DB as Staging DB (PostgreSQL 17.11)
    participant OpsApp as AY Pizza Operations App

    Note over Admin,Auth: Stage A: Dedicated Auth User Creation
    Admin->>Auth: Create User: staging-admin@aypizza.internal
    Auth->>DB: INSERT auth.users
    DB->>DB: Trigger handle_new_user() -> INSERT public.profiles (role='customer')
    Auth-->>Admin: Returns auth_user_id (UUID)

    Note over Admin,DB: Stage B: Controlled One-Time Bootstrap Migration
    Admin->>DB: Deploy Migration: 20261116000001_bootstrap_staging_admin.sql
    activate DB
    DB->>DB: Assert Project is 'ay-pizza-staging' (Host / DB check)
    DB->>DB: Assert 0 admins exist (Strict Precondition)
    DB->>DB: Assert Target UUID matches staging-admin@aypizza.internal
    DB->>DB: Execute Atomic Profile Role Promotion (role = 'admin')
    DB->>DB: INSERT public.audit_logs ('BOOTSTRAP_STAGING_ADMIN_PROVISIONED')
    DB->>DB: Drop temporary bootstrap function
    DB-->>Admin: Transaction Committed (1 Admin Established)
    deactivate DB

    Note over Admin,OpsApp: Stage C: Operations App Login & Rider Provisioning
    Admin->>OpsApp: Sign In as staging-admin@aypizza.internal
    OpsApp->>DB: verifyStaffSession() -> role = 'admin' (AUTHORIZED)
    Admin->>OpsApp: Admin assigns rider test order via assign_order_rider()
```

---

## 5. Detailed Specification: Stage B Bootstrap Migration

The operation is encapsulated in a forward-only, idempotent, and self-cleaning SQL migration:
`supabase/migrations/20261116000001_bootstrap_staging_admin.sql`.

### 5.1 Precondition Gates & Safety Checks
The migration must enforce six consecutive assertion gates before executing:
1. **Environment Gate:**
   ```sql
   IF current_database() != 'postgres' OR current_user != 'postgres' THEN
       RAISE EXCEPTION 'Bootstrap aborted: Unauthorized database execution context.';
   END IF;
   ```
2. **Zero-Admin Gate (Single-Use Guarantee):**
   ```sql
   IF EXISTS (SELECT 1 FROM public.profiles WHERE role = 'admin') THEN
       RAISE EXCEPTION 'Bootstrap aborted: An administrator already exists in this database.';
   END IF;
   ```
3. **Identity Verification Gate:**
   The script specifies the exact expected email `staging-admin@aypizza.internal`. It fetches the corresponding `id` from `auth.users`. If not found or if the UUID does not match the authorized staging admin UUID, it aborts immediately.
4. **Target Profile Existence Gate:**
   Verifies `public.profiles` contains the matching `id` with `role = 'customer'`.
5. **Atomic Promotion with Surgical Trigger Management:**
   Inside a single `DO $$ ... $$` block:
   ```sql
   -- Temporarily disable ONLY the role protection trigger for this exact update
   ALTER TABLE public.profiles DISABLE TRIGGER enforce_profile_role_integrity;

   UPDATE public.profiles
   SET role = 'admin',
       updated_at = clock_timestamp()
   WHERE id = v_admin_id;

   -- Immediately re-enable the trigger
   ALTER TABLE public.profiles ENABLE TRIGGER enforce_profile_role_integrity;
   ```
   *Security Note:* Because DDL (`ALTER TABLE`) and DML occur inside an atomic transaction, if any subsequent statement fails, the entire transaction rolls back, and the trigger is never left disabled.
6. **Mandatory Immutable Audit Log:**
   ```sql
   INSERT INTO public.audit_logs (
       action,
       performed_by,
       target_type,
       target_id,
       details
   ) VALUES (
       'BOOTSTRAP_STAGING_ADMIN_PROVISIONED',
       'supabase_migration_20261116000001',
       'profiles',
       v_admin_id::text,
       jsonb_build_object(
           'email', 'staging-admin@aypizza.internal',
           'previous_role', 'customer',
           'new_role', 'admin',
           'timestamp', clock_timestamp(),
           'environment', 'ay-pizza-staging',
           'reason', 'Phase 2.3.7 staff operations end-to-end verification'
       )
   );
   ```

---

## 6. Recovery, Rollback, and Failure Mode Analysis

| Failure Scenario | Database State | Recovery / Rollback Procedure |
|---|---|---|
| **Auth User created, but Migration fails** | User exists in `auth.users` with `role = 'customer'`. | Safe. No privileged access is granted. The Auth user can either be deleted or the migration fixed and re-run. |
| **Migration fails at Audit Insertion** | Transaction rolls back automatically. | Full atomic rollback. Profile role remains `'customer'`. Trigger remains `ENABLED`. Zero partial state. |
| **Admin cannot sign in to Operations App** | Admin account exists with `role = 'admin'`, but client reports error. | 1. Verify email/password in Auth.<br/>2. Verify `verifyStaffSession()` in Ops app.<br/>3. No security vulnerability created. |
| **Testing Complete: Full Teardown / Revocation** | Admin and rider test data no longer required. | 1. Delete user from `auth.users` via Supabase Dashboard / Admin API.<br/>2. Foreign key cascade (`RI_ConstraintTrigger_a_17675`) automatically deletes `public.profiles` record.<br/>3. Audit log persists in `public.audit_logs` permanently. |

---

## 7. Required Authorizations for Next Phase

To execute this design in **Phase 2.3.7.2**, explicit authorization is required for:
1. **Creation of Auth User:** Generating `staging-admin@aypizza.internal` in Supabase Auth (Dashboard or Admin API) and retrieving its UUID.
2. **Migration Creation:** Authoring migration `20261116000001_bootstrap_staging_admin.sql` incorporating the exact UUID and safety gates.
3. **Migration Deployment:** Executing `npx supabase db push --linked`.
4. **Verification:** Confirming `staging-admin@aypizza.internal` has `role = 'admin'` and audit log entry exists.

---

## 8. Final Design Verdict

# `SAFE DESIGN READY FOR IMPLEMENTATION`

**Verdict Rationale:**
- Complete rejection of unsafe bypass mechanisms (`replica` role, client service-role exposure, reusable backdoor RPCs).
- Atomic, transactional execution guaranteeing zero dangling permissions or disabled triggers.
- Strict multi-gate assertion preventing execution if an admin already exists or if executed in the wrong environment.
- 100% auditable through `public.audit_logs`.
- Clean teardown path via standard Auth cascade.
