# AY PIZZA — PHASE 2.4.2: DEDICATED STAGING KITCHEN ACCOUNT PRE-PROVISIONING AUDIT

**Audit Date:** 2026-11-16  
**Mode:** STRICTLY READ-ONLY  
**Target Environment:** Supabase Staging (`ay-pizza-staging`)  
**Supabase Project Reference:** `gmtlwewpblnnkzuwfcib` (PostgreSQL 17.11.0.003, `eu-west-1`)  
**Proposed Account:** `staging-kitchen@aypizza.internal`  
**Required Authoritative Profile Role:** `kitchen`  
**Final Verdict:** **`SAFE TO PROVISION — EXECUTION AUTHORIZATION REQUIRED`**

---

## 1. Executive Summary

A comprehensive, strictly read-only security and implementation audit was conducted to determine the safest, most robust procedure for provisioning one dedicated kitchen staff test account (`staging-kitchen@aypizza.internal`) in the AY Pizza Supabase staging environment.

The audit verified that the staging environment possesses all necessary security prerequisites:
1. The PostgreSQL `user_role` enum includes `'kitchen'`.
2. The trigger `on_auth_user_created` automatically creates a corresponding profile row with initial `role = 'customer'`.
3. An active administrator account (`staging-admin@aypizza.internal`, UUID `84e82ba3-939a-40e1-8748-bbf1ce8e8d99`) is verified on staging.
4. The RLS UPDATE policy on `public.profiles` (`((auth.uid() = id) OR is_admin())`) and the role-integrity trigger (`enforce_profile_role_integrity`) permit an authenticated administrator to alter roles.
5. Column-level grants (`SELECT (id, email, role)` and `UPDATE (role)`) granted to `authenticated` in Phase 2.3.7.3.3 remain active.
6. Operations app routing (`OperationsApp.tsx`) is already fully wired to route `role === 'kitchen'` directly to `KitchenDisplaySystem.tsx` (Phase 2.4.1).

Zero database mutations, account creations, or role changes were performed during this audit.

---

## 2. Files and Database Objects Inspected

### A. Repository Files
- [`scripts/temp-assign-rider-role.js`](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/scripts/temp-assign-rider-role.js): Tested and hardened Node.js TTY raw-mode interactive promotion script.
- [`src/components/ops/OperationsApp.tsx`](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/components/ops/OperationsApp.tsx): State machine and workspace routing for `ng.aypizza.ops`.
- [`src/domains/auth/ops-auth-service.ts`](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/domains/auth/ops-auth-service.ts): Authoritative role verification (`verifyStaffSession`), `PERMITTED_STAFF_ROLES`.
- [`src/components/KitchenDisplaySystem.tsx`](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/components/KitchenDisplaySystem.tsx): KDS screen component and Realtime teardown lifecycle.
- [`src/domains/kds/kds-service.ts`](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/domains/kds/kds-service.ts): Client data service, RPC contract, and `disconnect()`.
- [`supabase/migrations/20261021000001_initial_schema.sql`](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA MOBILE/supabase/migrations/20261021000001_initial_schema.sql): `handle_new_user()` trigger and initial RLS policies.
- [`supabase/migrations/20261021000003_security_and_integrity_fixes.sql`](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/supabase/migrations/20261021000003_security_and_integrity_fixes.sql): `prevent_role_self_escalation()` and `enforce_profile_role_integrity` trigger.
- [`supabase/migrations/20261116000001_bootstrap_staging_admin.sql`](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/supabase/migrations/20261116000001_bootstrap_staging_admin.sql): Phase 2.3.7 admin bootstrap migration.

### B. Live Database Objects (Project `gmtlwewpblnnkzuwfcib`)
- `pg_type` / `pg_enum`: `user_role` enum labels (`customer`, `staff`, `admin`, `rider`, `kitchen`, `counter`, `manager`).
- `information_schema.column_privileges`: Confirmed `SELECT (id, email, role)` and `UPDATE (role)` on `public.profiles` for `authenticated`.
- `pg_policies`: Confirmed `Users can update own profile` with `USING (((auth.uid() = id) OR is_admin()))`.
- `pg_trigger`: Confirmed `enforce_profile_role_integrity` BEFORE UPDATE on `public.profiles`.
- `pg_proc`: Confirmed `public.is_admin()`, `public.prevent_role_self_escalation()`, and `public.handle_new_user()`.
- `public.profiles`: Confirmed 6 profiles (1 `admin`, 1 `rider`, 4 `customer`, 0 `kitchen`).

---

## 3. Existing Provisioning Architecture & Evolution

### A. The Admin Bootstrap Phase (Phase 2.3.7)
In Phase 2.3.7.1, an audit revealed a self-escalation deadlock on staging: because 0 administrators existed, `public.is_admin()` always returned `false`. Consequently, trigger `enforce_profile_role_integrity` rejected any direct profile update attempting to set `role = 'admin'`.
To resolve this safely without weakening production security, atomic migration `20261116000001_bootstrap_staging_admin.sql` was executed on staging. It:
1. Confirmed exactly 0 admins existed.
2. Verified target UUID `84e82ba3-939a-40e1-8748-bbf1ce8e8d99` and email `staging-admin@aypizza.internal`.
3. Temporarily disabled trigger `enforce_profile_role_integrity` within a single transaction.
4. Elevated the role to `admin`.
5. Re-enabled the trigger before transaction commit.
6. Verified exactly 1 admin existed.

### B. The Rider Role Assignment Phase (Phase 2.3.7.3)
With an active administrator now present on staging:
1. The user manually created Auth user `staging-rider@aypizza.internal` in the Supabase Dashboard, generating UUID `d0c90030-278f-4873-9cef-d015754d1626`.
2. Trigger `on_auth_user_created` created the corresponding profile with `role = 'customer'`.
3. In Phase 2.3.7.3.3, authorized column grants (`SELECT (id, email, role)` and `UPDATE (role)`) were granted to `authenticated`.
4. In Phase 2.3.7.3.4, the user ran `scripts/temp-assign-rider-role.js` locally in Windows PowerShell. The script:
   - Prompted for the administrator password with TTY raw-mode non-echo.
   - Signed in as `staging-admin@aypizza.internal` via the public staging Supabase client.
   - Asserted authenticated UUID matched `84e82ba3-939a-40e1-8748-bbf1ce8e8d99`.
   - Executed conditional update:
     ```javascript
     .from('profiles')
     .update({ role: 'rider' })
     .eq('id', TARGET_RIDER_UUID)
     .eq('email', TARGET_RIDER_EMAIL)
     .eq('role', 'customer')
     .select('id, email, role');
     ```
   - Asserted exactly 1 row updated.
   - Signed out immediately. Zero credentials left on disk or in shell history.

---

## 4. Evaluation of Available Provisioning Methods

| Evaluation Criterion | Option A: Dashboard Auth + Interactive Local Admin Script | Option B: Direct SQL Migration / CLI Query (`db query --linked`) | Option C: Supabase Service Role Key Script | Option D: Auth User Metadata / Trigger Bypass |
|:---|:---|:---|:---|
| **Auth User Creation** | User creates user in Supabase Dashboard (user chooses secure password). | User creates user in Dashboard or via SQL insert into `auth.users`. | Service role API creates user via `auth.admin.createUser`. | Raw metadata injection. |
| **Profile Creation** | Automatic via database trigger `on_auth_user_created` (`role = 'customer'`). | Automatic or manual SQL insert. | Automatic via trigger. | Untrusted client metadata. |
| **Role Assignment** | Authenticated administrator executes conditional update via Supabase client. | Database owner (`postgres`) runs raw SQL UPDATE. | Service role key updates `public.profiles`. | Client writes directly to profile. |
| **RBAC Layer Testing** | **FULL**: Exercises application's real RBAC, RLS policies, and trigger integrity. | **BYPASSED**: Superuser connection bypasses RLS and permissions. | **BYPASSED**: Service role bypasses RLS policies. | **REJECTED**: Fails role integrity trigger. |
| **Credential Safety** | **EXCELLENT**: Uses public anon key + local interactive password prompt. Zero secrets stored. | Requires database connection string or CLI linked token. | Requires exposing high-risk `service_role` secret. | Violates zero-trust boundaries. |
| **Auditability** | Clean, targeted, conditional update with exact identity matching. | CLI command history. | API audit logs. | Uncontrolled. |
| **Side-Effect Risk** | Zero impact on existing admin, rider, customer accounts or orders. | Low if WHERE clause is strict; high if query has syntax errors. | High (service role has unrestricted access). | Critical. |

---

## 5. Recommended Provisioning Procedure

**Recommended Approach:** **Option A (Supabase Dashboard Auth Creation + Interactive Local Administrator Script)**

### Why Option A is Superior:
1. **Zero Privileged Secrets Exposed:** Does not require disclosing the administrator password to AI assistants or writing secrets into `.env`, scripts, or command-line parameters.
2. **Exercises Real Application RBAC:** Proves that an authenticated administrator account (`staging-admin@aypizza.internal`) can manage staff operational roles through standard Supabase client APIs, obeying RLS and triggers.
3. **Established & Proven:** Reuses the exact architecture that succeeded flawlessly in Phase 2.3.7.3.4 for rider provisioning.
4. **Surgical Precision:** Mutates exactly one profile row under strict conditional constraints (`id = TARGET_UUID AND email = 'staging-kitchen@aypizza.internal' AND role = 'customer'`).
5. **Zero Schema or Policy Drift:** Requires 0 new SQL grants, 0 trigger alterations, and 0 migration deployments.

---

## 6. Security and Permission Analysis

| Security Layer | Current Configuration on Staging | Audit Assessment |
|:---|:---|:---|
| **Data Type Support** | `public.user_role` contains `'kitchen'`. | ✅ **Supported**: No type mismatch or enum alteration needed. |
| **Automatic Profile Creation** | `AFTER INSERT ON auth.users` trigger `on_auth_user_created` inserts row into `public.profiles` with `role = 'customer'`. | ✅ **Active**: As soon as the user is created in Dashboard, a profile row is guaranteed to exist. |
| **Role Integrity Trigger** | `BEFORE UPDATE ON public.profiles` trigger `enforce_profile_role_integrity` checks `public.is_admin()`. | ✅ **Permissive for Admin**: Caller is authenticated as `staging-admin@aypizza.internal`, so `is_admin()` returns `true`. Legitimate staff promotion is permitted. |
| **RLS Policies on `profiles`** | `Users can update own profile` policy uses `USING (((auth.uid() = id) OR is_admin())) WITH CHECK (((auth.uid() = id) OR is_admin()))`. | ✅ **Permissive for Admin**: The staging administrator can update any profile row. |
| **Column-Level DML Grants** | `authenticated` role possesses `SELECT (id, email, role)` and `UPDATE (role)` on `public.profiles` (granted Phase 2.3.7.3.3). | ✅ **Sufficient**: The administrator can read `id, email, role` and update `role` without permission errors. |
| **Rider & Customer Safety** | The update is explicitly scoped to `id = TARGET_KITCHEN_UUID AND email = 'staging-kitchen@aypizza.internal' AND role = 'customer'`. | ✅ **Guaranteed**: Existing admin (`84e8...`), rider (`d0c9...`), and 4 customers are untouched. |
| **Order Safety** | Zero order tables or RPCs are touched during role assignment. | ✅ **Guaranteed**: The 6 existing `CONFIRMED` orders and 27 other orders are unaffected. |

---

## 7. Blockers and Unresolved Assumptions

### Blockers:
- **Zero Blockers:** There are no technical, architectural, or permission blockers on staging or in the codebase.
- **Prerequisite for Execution:** Execution requires user authorization and the user creating the Auth user in the Supabase Dashboard to obtain the newly generated Kitchen UUID.

### Verified Facts vs. Assumptions:
- **VERIFIED FACT:** Supabase staging project ref is `gmtlwewpblnnkzuwfcib` (PostgreSQL 17.11).
- **VERIFIED FACT:** Staging currently has 1 admin, 1 rider, 4 customers, and 0 kitchen accounts.
- **VERIFIED FACT:** Column grants `SELECT (id, email, role)` and `UPDATE (role)` are active for `authenticated`.
- **VERIFIED FACT:** `is_admin()` returns `true` for `staging-admin@aypizza.internal`.
- **VERIFIED FACT:** `OperationsApp.tsx` routes `role === 'kitchen'` to `KitchenDisplaySystem.tsx`.
- **ASSUMPTION (To be provided by user during execution):** The user will choose a secure password and provide the exact UUID generated by Supabase Dashboard upon creating `staging-kitchen@aypizza.internal`.

---

## 8. Step-by-Step Future Execution Plan (Phase 2.4.3)

When explicitly authorized by the user in Phase 2.4.3:

### Step 1: User Creates Auth User in Supabase Dashboard
1. Log in to Supabase Dashboard (`gmtlwewpblnnkzuwfcib`).
2. Navigate to **Authentication → Users → Add user → Create user**.
3. Enter:
   - **Email:** `staging-kitchen@aypizza.internal`
   - **Password:** `<secure-user-chosen-password>`
   - **Auto Confirm User:** Checked (Yes).
4. Copy the generated `User UID` (UUID).

### Step 2: Prepare Temporary Promotion Script
Create `scripts/temp-assign-kitchen-role.js`:
- Target UUID: `<user-provided-kitchen-uuid>`.
- Target Email: `staging-kitchen@aypizza.internal`.
- Target Role: `kitchen`.
- Admin Email: `staging-admin@aypizza.internal`.
- Expected Admin UUID: `84e82ba3-939a-40e1-8748-bbf1ce8e8d99`.
- Password Input: Interactive Node.js TTY raw mode (non-echo).
- Mutation: Conditional `.update({ role: 'kitchen' }).eq('id', TARGET_KITCHEN_UUID).eq('email', 'staging-kitchen@aypizza.internal').eq('role', 'customer')`.
- Assert exactly 1 row returned.
- Sign out admin session immediately.

### Step 3: User Executes Script Locally
```powershell
node scripts/temp-assign-kitchen-role.js
```
The user enters the staging administrator password locally in their terminal.

### Step 4: Delete Temporary Script
Remove `scripts/temp-assign-kitchen-role.js` once execution succeeds.

---

## 9. Post-Provisioning Verification Checklist

In the post-provisioning verification phase, the following 12 criteria must be independently checked:

- [ ] **1. Kitchen Auth User Exists:** `auth.users` contains `staging-kitchen@aypizza.internal`.
- [ ] **2. Identity Integrity:** Kitchen Auth user UUID matches the user-provided UUID.
- [ ] **3. Profile Row Exists:** Exactly one row exists in `public.profiles` for the kitchen UUID.
- [ ] **4. Authoritative Role Verified:** `public.profiles.role` for the kitchen account is strictly `'kitchen'`.
- [ ] **5. Admin Role Preserved:** Admin `84e82ba3-939a-40e1-8748-bbf1ce8e8d99` remains `role = 'admin'`.
- [ ] **6. Rider Role Preserved:** Rider `d0c90030-278f-4873-9cef-d015754d1626` remains `role = 'rider'`.
- [ ] **7. Customer Roles Preserved:** The 4 existing customer accounts remain `role = 'customer'`.
- [ ] **8. Customer App Access Shielded:** Customer accounts attempting to sign into `ng.aypizza.ops` remain strictly rejected (`CUSTOMER_REJECTED`).
- [ ] **9. Kitchen Routing Verified:** Signing into `ng.aypizza.ops` as `staging-kitchen@aypizza.internal` routes directly into `KitchenDisplaySystem.tsx`.
- [ ] **10. KDS Order Ingestion Verified:** KDS successfully queries and displays incoming active orders via `get_kds_orders`.
- [ ] **11. Customer Orders Untouched:** The 6 existing `CONFIRMED` customer orders remain in status `CONFIRMED` with 0 lifecycle changes.
- [ ] **12. Financial & PII Isolation:** Zero payment tokens, amounts, card hashes, or customer phone numbers are leaked or altered.

---

## 10. Explicit Side-Effect Attestation

During Phase 2.4.2:
- **0** database records were created, updated, or deleted.
- **0** Auth users were created.
- **0** account roles were altered (staging remains: 1 admin, 1 rider, 4 customers).
- **0** SQL migrations or queries modifying data were executed.
- **0** triggers, functions, RPCs, RLS policies, or grants were modified.
- **0** application source files or environment variables were changed.
- **0** orders were created, modified, or transitioned.
- **0** delivery couriers were assigned.
- **0** EAS builds or OTA updates were initiated.
- **0** Git commits or pushes were performed.
- `scripts/temp-assign-rider-role.js` remains completely untouched.

---

## 11. Final Verdict

# **`SAFE TO PROVISION — EXECUTION AUTHORIZATION REQUIRED`**

*(All database objects, enum values, triggers, column grants, RLS policies, and application routes are fully in place and verified. Provisioning the dedicated kitchen account requires zero schema changes and zero security modifications. Execution is safely deferred pending explicit user authorization).*
