# AY PIZZA — PHASE 2.3.7.1: READ-ONLY STAGING RIDER TEST-ACCOUNT & DELIVERY ASSIGNMENT AUDIT

**Audit Date:** November 16, 2026  
**Mode:** STRICTLY READ-ONLY  
**Target Environment:** Supabase Staging (`ay-pizza-staging`)  
**Project Reference:** `gmtlwewpblnnkzuwfcib`  
**Database Engine:** PostgreSQL 17.11.0.003 (`eu-west-1`)  
**Target Application:** AY Pizza Operations (`ng.aypizza.ops`)  
**Audit Verdict:** **`READY WITH CONDITIONS`**

---

## 1. Executive Summary

A comprehensive, strictly read-only inspection of the Supabase staging database (`gmtlwewpblnnkzuwfcib`) and the AY Pizza Operations client application codebase was performed to evaluate the feasibility, security, and prerequisites for conducting a live end-to-end rider delivery test.

### Key Audit Findings:
1. **Environment State:** Staging is confirmed linked and healthy. Migration `20261112000001_phase2_1_secure_rider_deliveries.sql` is recorded as applied, and `public.get_rider_deliveries` exists with strict `SECURITY DEFINER` and empty `search_path`.
2. **Staff Account Provisioning Mechanism:** Supabase Auth triggers (`handle_new_user`) unconditionally assign `role = 'customer'` to new users upon creation. Role alteration is guarded by trigger `prevent_role_self_escalation()` requiring `is_admin()`. Currently, **no dedicated staff invitation UI exists**, and **no administrative user exists in staging** (all 4 existing profiles have `role = 'customer'`).
3. **Rider Assignment Mechanism:** `public.assign_order_rider` is implemented, `SECURITY DEFINER`, and restricted to callers with roles `('staff', 'admin', 'counter', 'manager')` or `service_role`. It enforces that target orders are `fulfillment_type = 'delivery'`, verifies target riders possess `role = 'rider'`, rejects terminal states, and records an immutable entry in `public.audit_logs`.
4. **Staging Test Data Availability:** **Zero test rider accounts** and **zero designated test delivery orders** exist on staging. The single existing `CONFIRMED` delivery order (`AYP-20261025-2185`) is linked to a customer record and must not be commandeered for testing.
5. **Client/RPC Contract Alignment:** `get_rider_deliveries` on staging perfectly matches `RiderDelivery` types, `RiderDeliveryCard`, `RiderHomeScreen`, and `rider-service.ts`.
6. **Verdict:** **`READY WITH CONDITIONS`**. The backend architecture and client workspace foundation are completely ready. The only blocker is the absence of provisioned test entities. A dedicated test rider account and an isolated test delivery order must be explicitly provisioned in a subsequent authorized phase.

---

## 2. Environment Verification

Direct queries against the Supabase management API and PostgreSQL catalogs verified:
- **Project Ref:** `gmtlwewpblnnkzuwfcib` (`ay-pizza-staging`, `eu-west-1`, PostgreSQL 17.11.0.003).
- **Linked Project:** Verified `linked: true` via `npx supabase projects list`.
- **Migration Status:** `supabase_migrations.schema_migrations` contains `20261112000001` (`phase2_1_secure_rider_deliveries`).
- **Routine Existence:** `public.get_rider_deliveries(public.order_status[])` exists remotely, with `SECURITY DEFINER = true`, `search_path = '""'`, and grants restricted exclusively to `authenticated` and `postgres`.

---

## 3. Audit of Staff Account Provisioning

### 3.1 Auth Trigger & Auto-Provisioning
Inspection of table triggers on `auth.users` identified trigger `on_auth_user_created` firing `public.handle_new_user()`:
```sql
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $$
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
$$;
```
- **Finding:** Every user created through Supabase Auth (whether sign-up or admin creation) automatically receives a record in `public.profiles` with `role = 'customer'`.

### 3.2 Role Escalation Protection & Administrative Alteration
Role modifications on `public.profiles` are guarded by trigger `prevent_role_self_escalation()`:
```sql
CREATE OR REPLACE FUNCTION public.prevent_role_self_escalation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
    IF NEW.role IS DISTINCT FROM OLD.role THEN
        IF NOT public.is_admin() THEN
            RAISE EXCEPTION 'Access Denied: Only administrators can assign or alter user roles.';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;
```
Where `is_admin()` checks:
```sql
RETURN EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'admin'
);
```
- **Finding:** Role changes cannot be executed by client users unless authenticated as a profile with `role = 'admin'`. Service-role or direct SQL execution is required if no admin account is active in staging.
- **Current Staging Role Distribution:**
  - `customer`: 4 accounts
  - `admin`, `staff`, `rider`, `kitchen`, `counter`, `manager`: 0 accounts

### 3.3 Operations App Login Recognition
Source inspection of `src/domains/auth/ops-auth-service.ts` and `src/components/ops/OperationsApp.tsx`:
- `signInStaff(email, password)` authenticates against Supabase Auth, then executes `verifyStaffSession()`.
- `verifyStaffSession()` queries `public.profiles` for `id, email, full_name, phone, role`.
- If `role === 'customer'`, access is rejected with `CUSTOMER_REJECTED` and the active session is immediately signed out (`supabase.auth.signOut()`).
- If `role === 'rider'`, `verifyStaffSession()` returns `{ status: 'AUTHORIZED', staff: { role: 'rider', ... } }`.
- In `OperationsApp.tsx`:
  ```tsx
  {activeStaff ? (
    activeStaff.role === 'rider' ? (
      <RiderHomeScreen staff={activeStaff} onSignOut={() => setActiveStaff(null)} />
    ) : (
      <StaffLandingScreen staff={activeStaff} onSignOut={() => setActiveStaff(null)} />
    )
  ) : (
    <StaffLoginScreen onLoginSuccess={(staff) => setActiveStaff(staff)} />
  )}
  ```
- **Finding:** The Operations app will seamlessly recognize an authenticated user with `role = 'rider'` and immediately mount the `RiderHomeScreen` workspace.

### 3.4 Revocation & De-provisioning Safety
A test rider account can be safely disabled or de-provisioned at any time by:
1. Setting `public.profiles.role = 'customer'` (which immediately blocks Ops login and revokes rider RPC access).
2. Deleting or banning the user record in `auth.users` via Supabase Admin API / SQL.

---

## 4. Audit of Rider Assignment (`public.assign_order_rider`)

### 4.1 Function Specification & Security Properties
Remote definition of `public.assign_order_rider`:
- **Signature:** `(p_order_id uuid, p_rider_id uuid, p_notes text DEFAULT NULL)`
- **Return Type:** `jsonb`
- **Security Definer:** `true`
- **Search Path:** `'public', 'pg_temp'`
- **Grants:** `authenticated`, `service_role`, `postgres`. (`anon` and `PUBLIC` execute are revoked).

### 4.2 Guard Rails & Validations Enforced:
1. **Caller Role Check:**
   Requires non-null `auth.uid()` possessing role in `('staff', 'admin', 'counter', 'manager')`, or `service_role`. Regular customers or riders themselves cannot execute rider assignment.
2. **Target Rider Verification:**
   Queries `public.profiles` for `p_rider_id`. Returns `RIDER_NOT_FOUND` if profile is missing, and `INVALID_RIDER_ROLE` if `v_rider.role != 'rider'`.
3. **Concurrency Locking:**
   Selects order with `FOR UPDATE` to serialize concurrent assignments and prevent race conditions.
4. **Fulfillment Type Guard:**
   Rejects non-delivery orders (`v_order.fulfillment_type != 'delivery'`) with `INVALID_FULFILLMENT`.
5. **Terminal State Guard:**
   Rejects orders in terminal states `('DELIVERED', 'CANCELLED', 'REFUNDED')` with `TERMINAL_STATE`.
6. **Audit Trail:**
   Inserts an immutable record into `public.audit_logs` with action `'RIDER_ASSIGNED_TO_ORDER'`, capturing order number, rider ID, rider name, rider phone, assigner ID, role, and timestamp.
7. **Reassignment:**
   Permitted on active delivery orders before completion; previous rider ID is overwritten and captured in the audit log.

### 4.3 Assignment Interface in Operations App
- Currently, `assign_order_rider` is wired in `src/domains/kds/kds-service.ts` (`assignOrderRider`).
- The front counter and dispatch UI modules are scheduled for Phase 2.3.5.
- **Finding:** For staging testing, assignment of a dedicated test order can be executed either programmatically via `assign_order_rider` RPC (using service-role or a staff session) or via an authorized testing script.

---

## 5. Staging Test Data Availability

A read-only inventory of `public.orders`, `public.profiles`, and `auth.users` revealed:

| Entity | Staging Total | Explicit Test Designation | Usable for Phase 2.3.7? |
|---|---|---|---|
| User Profiles | 4 profiles | All 4 are customer accounts | **No** (Must not mutate real user accounts) |
| Active Delivery Orders (`CONFIRMED`) | 1 order | `AYP-20261025-2185` (Real customer payment) | **No** (Customer-linked order; must not be touched) |
| In-Transit / Ready Delivery Orders | 0 orders | None | N/A |
| Test Rider Accounts | 0 accounts | None | **Must be provisioned** |
| Dedicated Test Delivery Orders | 0 orders | None | **Must be provisioned** |

**Conclusion:** To maintain absolute staging database integrity and protect existing customer records, **no existing staging records should be used**. A dedicated test rider account and a dedicated test delivery order must be provisioned under controlled authorization.

---

## 6. Rider RPC Contract & Client Compatibility

Comparison between remote `get_rider_deliveries` and client components:

| RPC Output Property | Client Interface (`RiderDelivery`) | UI Consumer (`RiderDeliveryCard` / `RiderHomeScreen`) | Compatibility |
|---|---|---|---|
| `id` | `id: string` | Card key, action target | **MATCH** |
| `orderNumber` | `orderNumber: string` | Header title | **MATCH** |
| `status` | `status: RiderDeliveryStatus` | Filter tab, badge, button actions | **MATCH** |
| `fulfillmentType` | `fulfillmentType: 'delivery'` | Subtitle | **MATCH** |
| `landmarkName` | `landmarkName: string \| null` | Delivery destination block | **MATCH** |
| `deliveryAddress` | `deliveryAddress: string \| null` | Delivery destination block | **MATCH** |
| `deliveryNotes` | `deliveryNotes: string \| null` | Special notes alert card | **MATCH** |
| `guestName` | `guestName: string \| null` | Recipient contact card | **MATCH** |
| `guestPhone` | `guestPhone: string \| null` | Call customer dialer button | **MATCH** |
| `assignedRiderId` | `assignedRiderId: string` | Ownership verification | **MATCH** |
| `items[]` | `items: RiderDeliveryItem[]` | Order manifest item listing | **MATCH** |
| (Excluded: totals, notes) | Omitted from types | N/A (Guaranteed privacy) | **MATCH** |

### Status Transitions Contract:
- Ready for Pickup -> In Transit:
  - Invokes `transition_order_status(p_order_id, 'IN_TRANSIT', ..., p_expected_current_status = 'READY_FOR_PICKUP')`.
  - Backend verifies caller is assigned rider and fulfillment type is delivery.
- In Transit -> Delivered:
  - Invokes `transition_order_status(p_order_id, 'DELIVERED', ..., p_expected_current_status = 'IN_TRANSIT')`.
  - Backend updates `completed_at` and records audit entry.
- Response handling: Client correctly parses `previous_status` (corrected in Phase 2.3.4.2) and returns optimistic updates.

---

## 7. Safe Test Plan (Recommended Execution Sequence)

For the future authorized test phase (Phase 2.3.7.2):

```mermaid
flowchart TD
    A["Step 1: Provision Isolated Test Rider Account<br/>(e.g., test-rider-01@aypizza.ng)"] --> B["Step 2: Assign Profile Role = 'rider'"]
    B --> C["Step 3: Provision Isolated Test Delivery Order<br/>(AYP-TEST-RIDER-001, status = READY_FOR_PICKUP)"]
    C --> D["Step 4: Execute assign_order_rider()<br/>(Assign test order to test rider)"]
    D --> E["Step 5: Sign in on Operations App<br/>(Verify RiderHomeScreen mounts automatically)"]
    E --> F["Step 6: Verify Delivery Card Display<br/>(Address, items, customer phone, status badge)"]
    F --> G["Step 7: Execute 'Start Delivery' Action<br/>(Transition READY_FOR_PICKUP -> IN_TRANSIT)"]
    G --> H["Step 8: Execute 'Mark Delivered' Action<br/>(Transition IN_TRANSIT -> DELIVERED)"]
    H --> I["Step 9: Verify Cross-Rider Isolation<br/>(A non-assigned caller receives empty deliveries)"]
    I --> J["Step 10: Authorized Teardown<br/>(Clean up dedicated test records without affecting real data)"]
```

### Capability Breakdown:
- **Existing Functionality Ready to Use:**
  - `public.get_rider_deliveries` RPC.
  - `public.transition_order_status` RPC.
  - `public.assign_order_rider` RPC.
  - Operations app auth service & login screen (`signInStaff`, `verifyStaffSession`).
  - Rider workspace UI (`RiderHomeScreen`, `RiderDeliveryCard`).
- **Required New Execution (Subject to explicit user authorization):**
  - Controlled creation of one staging test rider user in `auth.users`.
  - Controlled update of that user's profile to `role = 'rider'`.
  - Insertion of one synthetic test order marked specifically for rider verification.
  - Controlled post-test cleanup script.

---

## 8. Security and Operational Risk Assessment

1. **Risk of Customer Account Mutation:**
   - *Mitigation:* Existing customer accounts (`audit_customer_...`, etc.) are left untouched. Test accounts will use an unambiguous synthetic namespace (e.g. `staging-rider-test@aypizza.internal`).
2. **Risk of Live Financial or Inventory Distortion:**
   - *Mitigation:* The synthetic test order will bypass external payment gateways (marked paid/settled internally for test) and will not affect inventory replenishment feeds.
3. **Risk of Role Escalation Leaks:**
   - *Mitigation:* Trigger `prevent_role_self_escalation()` remains active. Only the dedicated test account will receive the `rider` role.
4. **Data Privacy Protection:**
   - *Mitigation:* No customer contact info is exposed. The test order will feature dummy test recipient data (`08000000000`, `Test Guest`).

---

## 9. Recommended Next Phase & Authorizations Required

### Recommended Next Step:
Proceed to **Phase 2.3.7.2: Controlled Staging Rider Test Provisioning & Verification**, under explicit user authorization to:
1. Provision 1 dedicated staging test rider account (`auth.users` + `public.profiles` role `rider`).
2. Provision 1 dedicated staging test delivery order (`fulfillment_type = 'delivery'`, `status = 'READY_FOR_PICKUP'`).
3. Link the order via `public.assign_order_rider`.
4. Perform the live retrieval and status transition verification.
5. Execute clean teardown.

---

## 10. Final Audit Verdict

# `READY WITH CONDITIONS`

**Conditions:**
1. Do not use or modify any existing staging customer accounts or existing staging orders.
2. Provision dedicated test entities (test rider + test delivery order) only under explicit user authorization.
3. Keep all customer data and live financial settings isolated.

