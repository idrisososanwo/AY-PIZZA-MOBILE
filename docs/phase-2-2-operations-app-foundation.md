# AY Pizza — Phase 2.2: Separate Operations App Foundation Report

## 1. Executive Summary

Phase 2.2 establishes the multi-app architecture for AY Pizza, enabling independent installation and co-existence of two applications on user devices while sharing the unified Supabase backend, database, design tokens, and domain models:

1. **Customer App (`customer`)**:
   - Application Name: **AY Pizza**
   - Android Package: `ng.aypizza.app`
   - iOS Bundle Identifier: `ng.aypizza.app`
   - Auth Session Key: Default Supabase client key (`sb-${ref}-auth-token`) preserved 100% for existing customer logins.

2. **Operations App (`ops`)**:
   - Application Name: **AY Pizza Operations**
   - Android Package: `ng.aypizza.ops`
   - iOS Bundle Identifier: `ng.aypizza.ops`
   - Auth Session Key: Dedicated `sb-ay-pizza-ops-auth-token`, guaranteeing absolute session isolation from customer logins.

---

## 2. Configuration & Identity Architecture

### A. Dynamic Expo Configuration (`app.config.ts`)
The project now uses dynamic configuration layered over `app.json`:
- Evaluates `process.env.APP_VARIANT` or `process.env.EXPO_PUBLIC_APP_VARIANT`.
- When set to `'ops'`:
  - `name`: `'AY Pizza Operations'`
  - `slug`: `'ay-pizza-ops'`
  - `android.package`: `'ng.aypizza.ops'`
  - `ios.bundleIdentifier`: `'ng.aypizza.ops'`
  - `extra.appVariant`: `'ops'`
- When unset or set to `'customer'`:
  - `name`: `'AY Pizza'`
  - `slug`: `'ay-pizza'`
  - `android.package`: `'ng.aypizza.app'`
  - `ios.bundleIdentifier`: `'ng.aypizza.app'`
  - `extra.appVariant`: `'customer'`
- Preserves all shared infrastructure:
  - EAS Project ID: `a0aaa783-3f92-4b05-b32f-e44ccc7bfd38`
  - Version: `1.1.0`
  - Android `versionCode`: `2`
  - Runtime policy: `{ policy: "fingerprint" }`
  - Updates URL: `https://u.expo.dev/a0aaa783-3f92-4b05-b32f-e44ccc7bfd38`
  - Native plugins, permissions, splash icon, adaptive icon, and safe area configurations.

### B. EAS Build Profiles (`eas.json`)
Two internal staging APK profiles are configured:
- `preview`: Staging distribution for Customer app (`ng.aypizza.app`, `APP_VARIANT: "customer"`).
- `preview-ops`: Staging distribution for Operations app (`ng.aypizza.ops`, `APP_VARIANT: "ops"`).

---

## 3. Session Isolation Architecture

In `src/config/app-variant.ts` & `src/config/supabase.ts`:
- Customer app passes no `storageKey` override (`undefined`), ensuring `@supabase/supabase-js` uses its default derived key (`sb-${project_ref}-auth-token`). Existing customer logins in AsyncStorage are preserved without disruption.
- Operations app explicitly configures `storageKey: 'sb-ay-pizza-ops-auth-token'`, ensuring kitchen, rider, and manager sessions are stored under an isolated key.

---

## 4. Verification Results

- **Unit Tests**:
  - `src/__tests__/phase2-2-app-variants-and-session-isolation.test.ts`: **14 / 14 passed**.
  - Full suite run: **62 / 62 test suites passed (1,050 / 1,050 tests passing)**.
- **Type Checking**:
  - `npx tsc --noEmit`: **0 errors**.
- **Linting**:
  - `npx eslint src/config/app-variant.ts src/config/supabase.ts`: **0 errors, 0 warnings**.
  - `npx eslint src/__tests__/phase2-2-app-variants-and-session-isolation.test.ts`: **0 errors, 0 warnings**.
- **Dynamic Config Resolution**:
  - Verified `$env:APP_VARIANT="customer"; npx expo config --type public` -> `ng.aypizza.app` ('AY Pizza').
  - Verified `$env:APP_VARIANT="ops"; npx expo config --type public` -> `ng.aypizza.ops` ('AY Pizza Operations').
- **Boundaries Preserved**:
  - No Supabase migrations deployed.
  - No remote SQL executed.
  - No mobile builds run.
  - No OTA updates published.
  - No Git commits or pushes made.
  - `.vscode/` untouched.

