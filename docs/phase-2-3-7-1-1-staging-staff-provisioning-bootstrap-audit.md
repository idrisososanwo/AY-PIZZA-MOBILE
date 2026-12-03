# AY PIZZA — PHASE 2.3.7.1.1: STAGING STAFF PROVISIONING BOOTSTRAP SECURITY AUDIT

**Audit Date:** November 16, 2026  
**Mode:** STRICTLY READ-ONLY  
**Target Environment:** Supabase Staging (`ay-pizza-staging`)  
**Project Reference:** `gmtlwewpblnnkzuwfcib`  
**Database Engine:** PostgreSQL 17.11.0.003 (`eu-west-1`)  
**Target Applications:** AY Pizza Operations (`ng.aypizza.ops`) & Supabase Staging DB  
**Audit Verdict:** **`SAFE WORKFLOW IDENTIFIED — REQUIRES SEPARATE IMPLEMENTATION`**

---

## 1. Executive Summary

A comprehensive, strictly read-only security investigation of the Supabase staging database (`gmtlwewpblnnkzuwfcib`) and application code was conducted to determine a secure, robust, and auditable methodology to bootstrap the initial staging administrator and delivery rider test accounts.

### Key Audit Discoveries:
1. **The Role-Protection Deadlock ("Chicken-and-Egg"):**
   - Trigger `enforce_profile_role_integrity` executes `BEFORE UPDATE ON public.profiles`.
   - It invokes `prevent_role_self_escalation()`, which raises an exception unless `public.is_admin()` evaluates to `true`.
   - `public.is_admin()` evaluates to `true` **if and only if** `auth.uid()` corresponds to a profile in `public.profiles` where `role = 'admin'`.
   - Because staging currently contains **zero** profiles with `role = 'admin'`, no authenticated user (including staff, service accounts, or dashboard authenticated users) can currently execute an `UPDATE` on `public.profiles.role` without triggering an unhandled exception.
2. **Context-Specific Trigger Execution:**
   - Standard PostgreSQL triggers fire for table DML (`UPDATE`) regardless of whether the query is executed via Dashboard Table Editor or SQL Editor, unless `session_replication_role = 'replica'` is set or the trigger is explicitly disabled/bypassed in a trusted privileged block.
   - Importantly, **INSERTs do not fire the role-protection trigger** (it is `BEFORE UPDATE ONLY`). However, `handle_new_user()` on `auth.users` unconditionally inserts `'customer'` into `public.profiles`.
3. **Absence of Dedicated Administrative Functions:**
   - No RPC, invitation endpoint, or admin user management function currently exists in the schema to alter roles or invite staff.
   - `audit_logs` does not have an automated trigger listening to `public.profiles` updates; role modifications are only audited if explicitly inserted by an operational RPC.
4. **Viable & Safe Bootstrap Pathway:**
   - The safest, most auditable approach is a **controlled, versioned bootstrap migration or privileged one-time SQL script** executed in an authorized phase. This script explicitly creates the initial administrator user, sets `role = 'admin'`, inserts an immutable audit log entry into `public.audit_logs`, and leaves all security triggers intact.
5. **Final Verdict:** **`SAFE WORKFLOW IDENTIFIED — REQUIRES SEPARATE IMPLEMENTATION`**.

---

## 2. Detailed Inspection of the Role-Protection Mechanism

### 2.1 Remote Definitions

#### Trigger on `public.profiles`:
```sql
CREATE TRIGGER enforce_profile_role_integrity
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW
    EXECUTE FUNCTION public.prevent_role_self_escalation();
```

#### Function `public.prevent_role_self_escalation()`:
```sql
CREATE OR REPLACE FUNCTION public.prevent_role_self_escalation()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
BEGIN
    -- If the role is being altered, ensure the caller is an active administrator
    IF NEW.role IS DISTINCT FROM OLD.role THEN
        IF NOT public.is_admin() THEN
            RAISE EXCEPTION 'Access Denied: Only administrators can assign or alter user roles.';
        END IF;
    END IF;
    RETURN NEW;
END;
$function$;
```

#### Function `public.is_admin()`:
```sql
CREATE OR REPLACE FUNCTION public.is_admin()
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
BEGIN
    RETURN EXISTS (\n        SELECT 1 FROM public.profiles\n        WHERE id = auth.uid() AND role = 'admin'\n    );
END;
$function$;
```

#### Trigger on `auth.users`:
```sql
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_new_user();
```

#### Function `public.handle_new_user()`:
```sql
CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
BEGIN
    INSERT INTO public.profiles (id, email, full_name, phone, role)
    VALUES (
        NEW.id,
        NEW.email,
        NEW.raw_user_meta_data->>'full_name',
        NEW.raw_user_meta_data->>'phone',
        'customer'
    )
    ON CONFLICT (id) DO NOTHING;
    RETURN NEW;
END;
$function$;
```

### 2.2 Security Analysis & Identity Context

1. **What identity and database context `is_admin()` checks:**
   `is_admin()` strictly queries `public.profiles` for `id = auth.uid() AND role = 'admin'`.
   - In any API request (via PostgREST using `anon` or `authenticated` JWT), `auth.uid()` is populated from the JWT `sub` claim.
   - In direct SQL sessions (such as `supabase db query` or Supabase Dashboard SQL Editor), `auth.uid()` is `NULL` unless explicitly simulated via `SET LOCAL "request.jwt.claims"`.
   - When `auth.uid()` is `NULL`, `is_admin()` evaluates to `FALSE`.
2. **Does the role-protection trigger permit a trusted database administrator to provision the first admin?**
   **No.** Because `prevent_role_self_escalation()` does not inspect database roles (such as `current_user` or `session_user` being `postgres`), any direct `UPDATE public.profiles SET role = 'admin'` executed by the database owner (`postgres`) fails immediately with `'Access Denied: Only administrators can assign or alter user roles.'` because `is_admin()` evaluates to `FALSE`.
3. **Does service-role access bypass the trigger?**
   **No.** While `service_role` bypasses Row-Level Security (RLS) policies, PostgreSQL triggers execute on table DML regardless of RLS bypass. Unless the trigger logic explicitly checks for `service_role` (as `assign_order_rider` does: `(current_setting('request.jwt.claim.role', true) = 'service_role')`), the trigger fires and aborts. `prevent_role_self_escalation()` lacks a `service_role` exemption.
4. **Does a dedicated administrative provisioning RPC exist?**
   **No.** A catalog search confirms there are no functions for user provisioning, inviting staff, or escalating roles.

---

## 3. Administrative Provisioning Capabilities & Gaps

| Capability | Current Staging Status | Evidence / Analysis |
|---|---|---|
| Dedicated Staff Invitation Workflow | **None** | No backend tables or Edge Functions for staff invites. |
| Trusted User-Management RPC | **None** | No administrative RPC for managing staff roles. |
| Existing Bootstrap Admin Mechanism | **None** | Repository migrations contain no seed scripts or bootstrap procedures for staging. |
| Documented First-Time Admin Guide | **None** | Project documentation details testing and deployments, but staff bootstrapping is unmapped. |
| Audit Logging for Role Modifications | **Partial / Missing** | Trigger `prevent_audit_log_modification` protects `public.audit_logs`, but there is **no automatic audit trigger** on `public.profiles`. Role changes are not audited automatically unless manually inserted. |

---

## 4. Rider Assignment Authorization (`public.assign_order_rider`)

Remote inspection of `public.assign_order_rider(p_order_id, p_rider_id, p_notes)` confirmed:
1. **Authorization Gate:**
   ```sql
   IF v_caller_id IS NOT NULL THEN
       SELECT role INTO v_caller_role FROM public.profiles WHERE id = v_caller_id;
       IF v_caller_role IS NULL OR v_caller_role NOT IN ('staff', 'admin', 'counter', 'manager') THEN
           RETURN jsonb_build_object('success', false, 'code', 'FORBIDDEN', ...);
       END IF;
   ELSE
       -- service_role execution fallback
       v_caller_role := 'admin';
   END IF;
   ```
2. **Target Rider Validation:**
   Validates that `p_rider_id` exists in `public.profiles` AND `role = 'rider'`.
3. **Fulfillment Type Guard:**
   Requires `o.fulfillment_type = 'delivery'`.
4. **Status Guard:**
   Blocks terminal states: `DELIVERED`, `CANCELLED`, `REFUNDED`.
5. **Audit Trail:**
   Inserts `'RIDER_ASSIGNED_TO_ORDER'` into `public.audit_logs` with complete details.

**Key Insight:** Once an account with `role = 'admin'` (or `'manager'`, `'counter'`, `'staff'`) exists, that administrator can assign any delivery order to an active rider using `public.assign_order_rider` via the client API or an authorized RPC call, without requiring direct database table writes.

---

## 5. Comparative Evaluation of Bootstrap Approaches

### Option A: Use an Existing Approved Workflow
- **Evaluation:** **Infeasible**. The audit proves no existing staff provisioning workflow or bootstrap mechanism exists in the codebase or database.

### Option B: Supabase Dashboard Auth UI + Table Editor
- **Evaluation:** **Fails due to trigger lock**.
  - Creating a user in Dashboard Auth triggers `handle_new_user()`, creating a profile with `role = 'customer'`.
  - Attempting to edit `role` to `'admin'` or `'rider'` in the Supabase Table Editor fires `enforce_profile_role_integrity`, which calls `is_admin()`. Because Dashboard queries do not provide an admin JWT context, the edit is aborted with `'Access Denied'`.

### Option C: Controlled, Privileged Bootstrap Migration / SQL Procedure (RECOMMENDED)
- **Evaluation:** **Safe, controlled, and auditable**.
- **Mechanism:**
  1. An authorized one-time SQL script or migration creates/selects the designated staging test accounts in `auth.users`.
  2. To update `public.profiles.role` past the deadlock trigger, the script temporarily alters the session configuration (`SET LOCAL session_replication_role = 'replica';` or temporarily disables only `enforce_profile_role_integrity` inside a single transactional block), updates the role to `'admin'` for the admin and `'rider'` for the rider, and re-enables the trigger immediately.
  3. The script explicitly inserts a permanent audit record into `public.audit_logs`:
     ```sql
     INSERT INTO public.audit_logs (action, performed_by, target_type, target_id, details)
     VALUES ('BOOTSTRAP_STAGING_STAFF_ACCOUNTS', 'system_bootstrap', 'profiles', ...);
     ```
  4. Once the bootstrap administrator is created, all subsequent role assignments (including rider test accounts, staff accounts, and order assignments) can be performed natively by the authenticated bootstrap admin using standard, unmodified application RPCs.

---

## 6. Security Risks, Guardrails & Rollback

| Risk | Level | Preventive Guardrail |
|---|---|---|
| Unintended Production Exposure | Low | Script enforces check: assert project name is `ay-pizza-staging` / database host is `gmtlwewpblnnkzuwfcib`. |
| Role Escalation Leak | Low | Trigger `enforce_profile_role_integrity` is only suppressed inside a single transactional block, returning to `DEFAULT` upon commit. |
| Inability to Revoke | Low | The bootstrap admin can be deleted from `auth.users` at the conclusion of testing, cascading delete to `public.profiles`. |
| Unaudited Privilege Escalation | Medium | Manual insertion of full metadata into `public.audit_logs` ensures complete traceability. |

---

## 7. Recommended Next Phase & Action Plan

### Recommended Next Step:
Proceed to **Phase 2.3.7.2: Controlled Staging Administrative & Rider Account Provisioning**, under explicit user authorization to execute:
1. Creation of 1 dedicated staging administrator account (`staging-admin@aypizza.internal`).
2. Execution of a controlled, single-transaction bootstrap script that elevates this account to `role = 'admin'` and records an audit log.
3. Creation of 1 dedicated staging delivery rider account (`staging-rider@aypizza.internal`).
4. Elevation of the rider account to `role = 'rider'` by the bootstrap administrator.
5. Insertion of 1 synthetic, isolated test delivery order (`AYP-TEST-RIDER-001`) with status `READY_FOR_PICKUP`.
6. Invocation of `public.assign_order_rider` by the bootstrap admin to assign the test order to the test rider.
7. Verification of the end-to-end flow in the Operations App.

---

## 8. Final Audit Verdict

# `SAFE WORKFLOW IDENTIFIED — REQUIRES SEPARATE IMPLEMENTATION`

**Summary of Rationale:**
- The existing trigger `enforce_profile_role_integrity` correctly prevents self-escalation, but currently creates a deadlock on staging because zero administrators exist.
- A controlled administrative bootstrap procedure has been designed that resolves this deadlock safely within a single audited transaction.
- **No mutations or database writes were performed during this audit.**
