# AY PIZZA — CUSTOMER APP CONSOLIDATED RELEASE READINESS AUDIT

**Audit Type:** Strictly Read-Only, Independent Consolidated Release-Readiness Audit  
**Scope:** AY Pizza Customer Mobile Application (`ng.aypizza.app`) *(Operations App `ng.aypizza.ops` remains on hold and outside release scope)*  
**Audit Date:** 2026-12-07  
**Repository Baseline:** `checkpoint/phase-4-2-3-1` @ `69aa77ef54ab29d1087381cf8ee00e2ac29080c6`  
**Expo Runtime Fingerprint:** `bebe18e4127faf07b65e3531eabf64e33fd93348`

---

## 1. Executive Summary

The AY Pizza Customer Mobile Application (`ng.aypizza.app`, Expo SDK 58 `~58.0.21` / React Native `0.88.1` / `app.json` `version: "1.1.0"`, Android `versionCode: 2`) has completed **Phases 1–5 of the Stitch visual redesign plus all authorized code remediations** (`Phase 1 M1`, `Phase 2 P2-M1/P2-M2`, `Phase 4 P4-Pre-1/P4-Pre-2` and `P4-L1/P4-L2`, and `Phase 5 P5-M1/P5-L1/P5-L2`). Independently re-executed automated validation confirms **`110/110` Jest suites (`1,704/1,704` tests, `0` skipped)**, **`0` TypeScript errors**, **`0` ESLint errors**, and an unchanged native fingerprint (**`bebe18e4127faf07b65e3531eabf64e33fd93348`**).

- **Physical-Device Acceptance:** **`UNVERIFIED`** — Zero hardware QA has been executed on the current `1.1.0` Stitch-redesigned codebase (previous Nov 2026 Xiaomi Redmi 13C checks predate `1.1.0` and Phases 1–5 Stitch UI; zero physical iPhone/TestFlight QA has ever been performed).
- **Overall Staging Release Readiness:** **`READY WITH CONDITIONS`** — **Android staging (`preview` APK on `customer-staging`)** has valid EAS credentials/keystore and is ready to build once authorized, preceded by safe staging database preparation (applying **`20261203000001`** only while holding **`20261203000002`** to avoid breaking pickup handovers while Ops KDS is paused, plus verifying Auth redirect allowlists and Paystack staging keys/webhook). **iOS staging (TestFlight)** is currently **`NOT READY`** due to unlinked Apple Developer team/signing credentials and missing iOS store build config.
- **Overall Production Release Readiness:** **`NOT READY`** — Production is blocked on physical Android + iOS QA sign-off, Apple Developer account linking and iOS signing/TestFlight validation, isolated production Supabase project & live Paystack (`pk_live_*`/`sk_live_*`) provisioning, push notification credentials (FCM V1 + APNs `.p8`), Play/App Store submission configuration, store-compliance account deletion handling, and owner operational approvals.

### Consolidated Readiness Summary Table

| Area | Verdict | Outstanding Blockers | Next Action |
|---|---|---|---|
| **Code acceptance** | **`READY`** *(All Phases 1–5 + remediations independently `ACCEPTED`)* | None in code (`0` Critical/High/Medium code findings); hardware rendering unverified (`P4-M1`) | Optionally create a scoped Git checkpoint commit on `checkpoint/phase-4-2-3-1` (excluding `.vscode/` & temp scripts) with owner approval before builds |
| **Physical-device QA** | **`UNVERIFIED`** | No fresh Android `1.1.0` APK or iPhone TestFlight build built/tested against Phases 1–5 UI, payment callbacks, reset links, or 4-digit PINs | Build `preview` APK for Redmi 13C (`360dp`) first; provision Apple/TestFlight for iPhone 12 Pro Max checklist |
| **Payment/backend** | **`READY WITH CONDITIONS`** *(Staging)* / **`NOT READY`** *(Prod)* | Staging: `20261203000001` pending (4-digit pickup codes), `20261203000002` blocks un-upgraded KDS pickup handover, Auth allowlist & Paystack test secret/webhook unverified today; Prod: isolated project & `pk_live_`/`sk_live_` unprovisioned | With auth: apply `20261203000001` to staging (hold `20261203000002`), verify `aypizza://reset-password` allowlist + Paystack test webhook/keys; keep prod isolated until launch cutover |
| **Android staging** | **`READY WITH CONDITIONS`** | Fresh `1.1.0` `preview` APK not yet built (`5951ba37` from Nov 7 expired Nov 21 on old `staging` channel; `customer-staging` channel not initialized yet) | With auth: clear any shell `APP_VARIANT`, run `eas build --platform android --profile preview --non-interactive` |
| **iOS staging** | **`NOT READY`** | `appleTeams: []`, `0` certs/profiles/APNs `.p8`, `0` iOS builds, missing `ios.buildNumber` & `ITSAppUsesNonExemptEncryption`, no `"distribution": "store"` staging profile in `eas.json` | Owner enrolls/confirms Apple Developer account + invites `shinobi04`; with auth update `app.json` + `eas.json`, link Team & run `eas credentials -p ios` |
| **Overall staging** | **`READY WITH CONDITIONS`** | Ready for Android Customer staging cycle after pre-staging DB/dashboard actions + build auth; iOS TestFlight blocked pending Apple Developer setup | Execute Section 13 Stage 1 (pre-staging prep) -> Stage 2 Android APK build & Redmi 13C QA; run Apple setup in parallel |
| **Production** | **`NOT READY`** | Physical QA (Redmi 13C + iPhone), iOS TestFlight/signing, Prod Supabase + migrations + Edge Functions + Paystack `pk_live_`/`sk_live_` + KYC, FCM/APNs push keys, `FA-07` deletion SLA/automation, store assets/metadata | Complete all Staging QA gates first, then execute dedicated Production Provisioning & Store Submission runbook |

---

## 2. Repository Baseline and Integrity

Verified read-only on `2026-12-07`:

- **Working Directory:** `C:\Users\Ososanwo Idris\Documents\AY PIZZA MOBILE`
- **Git Branch (`git rev-parse --abbrev-ref HEAD`):** `checkpoint/phase-4-2-3-1` *(matches expected)*
- **Git HEAD (`git rev-parse HEAD`):** `69aa77ef54ab29d1087381cf8ee00e2ac29080c6` *(matches expected; `0` commits created during audit)*
- **Expo Runtime Fingerprint (`npx --yes @expo/fingerprint fingerprint:generate`):** `bebe18e4127faf07b65e3531eabf64e33fd93348` *(matches expected)*
- **Working-Tree Inventory (`git ls-files` = `435` tracked; `git status --short` = `68` entries):**
  - Uncommitted tracked modifications + untracked files represent cumulative Phases 1–5 customer redesigns, remediations, fonts/assets, Stitch HTML references (`design_references/`), audit/implementation reports, plus pre-existing workspace files (`.vscode/settings.json`, `scripts/temp-assign-kitchen-role.js`, `scripts/temp-assign-rider-role.js`).
  - Zero Git history or working-tree mutations were executed during this audit.
- **Root Environment Inventory (`.env` Key Names Only — Values Omitted):**
  - `EXPO_PUBLIC_SUPABASE_URL`
  - `EXPO_PUBLIC_SUPABASE_ANON_KEY`
  - `EXPO_PUBLIC_PAYSTACK_PUBLIC_KEY`
  - `EXPO_PUBLIC_APP_ENV`
  *(Client `src/config/env.ts` references only `EXPO_PUBLIC_*` variables; zero `service_role`, Paystack secret, or DB passwords exist in client configuration or source.)*

### Discovered Project Report Inventory

- **Repository Root (10 reports + `AGENTS.md`):**
  - `AY-PIZZA-PHASE-4-PRE-IMPLEMENTATION-AUDIT.md`, `AY-PIZZA-PHASE-4-IMPLEMENTATION-REPORT.md`, `AY-PIZZA-PHASE-4-INDEPENDENT-ACCEPTANCE-REPORT.md`, `AY-PIZZA-PHASE-4-REMEDIATION-REPORT.md`, `AY-PIZZA-PHASE-4-REMEDIATION-INDEPENDENT-ACCEPTANCE-REPORT.md`
  - `AY-PIZZA-PHASE-5-PRE-IMPLEMENTATION-AUDIT.md`, `AY-PIZZA-PHASE-5-IMPLEMENTATION-REPORT.md`, `AY-PIZZA-PHASE-5-INDEPENDENT-ACCEPTANCE-REPORT.md`, `AY-PIZZA-PHASE-5-REMEDIATION-REPORT.md`, `AY-PIZZA-PHASE-5-REMEDIATION-INDEPENDENT-ACCEPTANCE-REPORT.md`
- **`docs/` (92 Markdown files):** Operational architecture, pre-Stitch phases `phase-1-*` to `phase-6-0-6-8-staging-deployment-report.md`, `phase-4-4-production-readiness.md`, `phase-4-5-1-android-device-build-report.md`, `phase-4-2-7-payment-integration-verification.md`, `phase-6-0-5-4-staging-ota-publication-report.md`, `production-deployment-runbook.md`, `production-environment-variables.md`.
- **Artifact Directory (`C:\Users\Ososanwo Idris\.gemini\antigravity\brain\...\*.md`):** Phase 1–3 Stitch implementation/acceptance/remediation reports (`AY-PIZZA-PHASE-1-*`, `AY-PIZZA-PHASE-2-*`, `AY-PIZZA-PHASE-3-*`), `AY-PIZZA-MASTER-STITCH-IMPLEMENTATION-BLUEPRINT.md`, `AY-PIZZA-ANDROID-STAGING-PREPARATION-AUDIT.md`, `AY-PIZZA-CUSTOMER-APP-FINAL-RELEASE-READINESS-PLAN.md`, `AY-PIZZA-MIGRATION-02-KDS-COMPATIBILITY-REPORT.md`, `phase-4-1-5-android-signing-credentials-audit.md`, `phase-6-1-staging-deployment-report.md`, and `customer-app-final-release-readiness-audit.md`.

---

## 3. Previous Phase Acceptance History

Every Stitch redesign phase has both an implementation report and an independent read-only acceptance report, with all Medium/targeted remediation items subsequently audited and independently accepted:

| Phase | 1. Implementation Reported Complete | 2. Independent Acceptance Verdict | 3. Initial Outstanding Conditions | 4. Subsequent Remediation | 5. Independent Acceptance of Remediation | 6. Open Conditions Today |
|---|---|---|---|---|---|---|
| **Pre-Stitch Baseline (`v1.0.0` / Phases 4.1–6.1)** | Completed Nov–Dec 2026 (`docs/phase-4-5-1`, `phase-5-6-1`, `phase-6-0-*`, `AY-PIZZA-ANDROID-STAGING-PREPARATION-AUDIT.md`) | Code & staging backend verified (`Nov–Dec 2026`); Nov 7 APK `5951ba37` expired `2026-11-21` | Migrations `20261203000001`/`02` pending; Apple Dev missing (`FA-02`), `FA-03`, `FA-06`, `FA-07`, push credentials missing | Verified `AY-PIZZA-MIGRATION-02-KDS-COMPATIBILITY-REPORT.md` (`2026-12-04`): hold `02`, apply `01` first | N/A *(read-only readiness findings)* | **Pending staging DB cutover, fresh `1.1.0` build, Redmi/iPhone QA, Apple Dev/iOS, Production infra** |
| **Phase 1: Hybrid Design Foundation & Half/Half Hardening** | `AY-PIZZA-PHASE-1-IMPLEMENTATION-REPORT.md` | `ACCEPTED WITH CONDITIONS` (`AY-PIZZA-PHASE-1-INDEPENDENT-ACCEPTANCE-REPORT.md`) | **`M1`** (offline `loadFromStorage` Half&Half deduplication), **`M2`** (Redmi 13C/iOS hardware QA), `L1–L4` | **`M1`** fixed in `cart-store.ts` (`AY-PIZZA-PHASE-1-M1-REMEDIATION-REPORT.md`) | Verified & preserved cleanly (`7` M1 tests in `cart-store.test.ts`; Phase 2 acceptance confirmed `M1` intact) | **`M2` carried into unified Physical QA**; `L1`, `L2`, `L4` deferred/non-blocking |
| **Phase 2: Menu, Search & Category Redesign** | `AY-PIZZA-PHASE-2-IMPLEMENTATION-REPORT.md` | `ACCEPTED WITH CONDITIONS` (`AY-PIZZA-PHASE-2-INDEPENDENT-ACCEPTANCE-REPORT.md`) | **`P2-M1`** (`ProductCard` footer wrapping at font scale), **`P2-M2`** (`floatingCartBarContainer` static `bottom: 68`), **`P2-M3`** (hardware QA + carried `M2`), `P2-L1–L4` | **`P2-M1`** & **`P2-M2`** fixed in `ProductCard.tsx` & `App.tsx` (`AY-PIZZA-PHASE-2-REMEDIATION-REPORT.md`) | **`ACCEPTED WITH CONDITIONS`** (`AY-PIZZA-PHASE-2-REMEDIATION-INDEPENDENT-ACCEPTANCE-REPORT.md`: `105/105` suites, `0` errors) | **`P2-M3` carried into unified Physical QA**; `P2-L1`, `P2-L2`, `P2R-L1`, `P2R-L2` deferred/non-blocking |
| **Phase 3: Product Details & Customisation Redesign** | `AY-PIZZA-PHASE-3-IMPLEMENTATION-REPORT.md` | `ACCEPTED WITH CONDITIONS` (`AY-PIZZA-PHASE-3-INDEPENDENT-ACCEPTANCE-REPORT.md`) | **`P3-M1`** (Redmi 13C / iOS customizer QA + carried `M2`/`P2-M3`), Low `P3-L1–L4` | No remediation required before progression (`0` Crit/High/Med code defects) | Accepted at Phase 3 gate | **`P3-M1` carried into unified Physical QA**; `P3-L1–L4` deferred/non-blocking |
| **Phase 4: Cart & Checkout Redesign** | `AY-PIZZA-PHASE-4-IMPLEMENTATION-REPORT.md` *(resolved `P4-Pre-1`, `P4-Pre-2`)* | `ACCEPTED WITH CONDITIONS` (`AY-PIZZA-PHASE-4-INDEPENDENT-ACCEPTANCE-REPORT.md`) | **`P4-M1`** (Redmi 13C / iOS checkout & Paystack QA), **`P4-L1`** (`deliveryNotes` open sync), **`P4-L2`** (3 targets `< 44dp`), `P4-L3` (deferred to Phase 5) | **`P4-L1`** & **`P4-L2`** fixed (`AY-PIZZA-PHASE-4-REMEDIATION-REPORT.md`) | **`ACCEPTED`** (`AY-PIZZA-PHASE-4-REMEDIATION-INDEPENDENT-ACCEPTANCE-REPORT.md`: `110/110` suites, `0` errors) | **`P4-M1` carried into unified Physical QA**; pre-existing `Obs-1` non-blocking |
| **Phase 5: Post-Purchase Redesign** | `AY-PIZZA-PHASE-5-IMPLEMENTATION-REPORT.md` | `ACCEPTED WITH CONDITIONS` (`AY-PIZZA-PHASE-5-INDEPENDENT-ACCEPTANCE-REPORT.md`) | **`P5-M1`** (`OrderTrackingModal` payment badges/totals), **`P5-L1`** (`OrderReceiptModal` wrapping & wording), **`P5-L2`** (`VERIFIED` PIN exclusion + cancel conflict), `P5-L3` (deferred thumbnails) + Physical QA | **`P5-M1`**, **`P5-L1`**, **`P5-L2`** fixed (`AY-PIZZA-PHASE-5-REMEDIATION-REPORT.md`) | **`ACCEPTED`** (`AY-PIZZA-PHASE-5-REMEDIATION-INDEPENDENT-ACCEPTANCE-REPORT.md`: `109/109` suites, `0` errors) | **Phase 5 physical QA items carried into unified Physical QA**; `P5-L3`, `P5-R-L1–L3` deferred/non-blocking |

---

## 4. Consolidated Findings Register

### A. Physical-Device QA Findings & Conditions

| ID | Original Phase | Description | Original Severity | Remediated? | Remediation Accepted? | Current Status | Release Impact | Evidence / Reference | Next Action |
|---|---|---|---|---|---|---|---|---|---|
| **`FA-02` / `M2` / `P2-M3` / `P3-M1` / `P4-M1` / `P5-QA`** | Pre-Stitch / Phases 1–5 | Simulated Jest DOM tests cannot validate real Android/iOS fonts (`PlayfairDisplay-SemiBold.ttf`, `₦` alignment), `4:3` image crops, `360dp` responsiveness & `1.3x` font scaling, touch hits, keyboard avoidance, WebView 3DS/Paystack browser recovery, deep links (`aypizza://payment-callback`, `aypizza://reset-password`), Keystore/Keychain persistence, PDF share sheets, or Realtime tracking on physical hardware. | **Medium** *(Blocker in `FINAL-RELEASE-READINESS-PLAN`)* | No *(requires physical device execution)* | N/A | **`OPEN`** | **BLOCKING** *(for Staging QA Sign-off & Production)* | `AY-PIZZA-PHASE-1..5` Acceptance Reports, `AY-PIZZA-CUSTOMER-APP-FINAL-RELEASE-READINESS-PLAN.md` | Build fresh Android `preview` APK (`1.1.0`) and execute Section 5 Redmi 13C checklist; prepare iOS TestFlight for iPhone 12 Pro Max checklist. |

### B. Payment & Backend Readiness Findings & Conditions

| ID | Original Phase | Description | Original Severity | Remediated? | Remediation Accepted? | Current Status | Release Impact | Evidence / Reference | Next Action |
|---|---|---|---|---|---|---|---|---|---|
| **`MIG-01`** | Pre-Staging (`2026-12-03`) | Migration `20261203000001_phase4_1_4_unified_verification_codes.sql` is pending (`remote: ""`) on staging `gmtlwewpblnnkzuwfcib`; needed for server generation/backfill of 4-digit pickup codes matching Phase 4/5 UI. | **Medium** *(Test #12 Blocker)* | No *(SQL not pushed)* | N/A | **`OPEN`** | **BLOCKING** *(Staging Test #12 & Production)* | `npx supabase migration list` (`2026-12-07`), `AY-PIZZA-ANDROID-STAGING-PREPARATION-AUDIT.md` | With owner authorization, apply **`20261203000001` only** to staging (`supabase db push` or targeted migration) and confirm `schema_migrations`. |
| **`MIG-02`** | Pre-Staging (`2026-12-04`) | Migration `20261203000002_phase4_1_5_pickup_verification_rpc.sql` is pending (`remote: ""`) on staging; enforces `PICKUP_CODE_REQUIRED` inside `transition_order_status`, which **breaks counter pickup completion** for any pre-`5d5f0e6` or external KDS/admin client while Operations app (`ng.aypizza.ops`) is on hold. | **High** *(Compat Blocker)* | Investigated (`AY-PIZZA-MIGRATION-02-KDS-COMPATIBILITY-REPORT.md`) | Verified | **`OPEN`** | **BLOCKING** *(Do NOT apply on staging until Ops KDS upgraded or flag added)* | `AY-PIZZA-MIGRATION-02-KDS-COMPATIBILITY-REPORT.md`, `20261203000002:542-565` | **Hold `20261203000002`** during customer-only staging while Ops is on hold; before production or enabling strict pickup RPC enforcement, upgrade all active KDS/counter clients or add a feature-flag migration. |
| **`STG-AUTH-PAY`** | Pre-Staging (`2026-12-03`) | Remote Supabase Auth Redirect URL allowlist (`aypizza://reset-password`) and current active status of staging `PAYSTACK_SECRET_KEY` (`sk_test_*`) / Paystack Test Webhook (`gmtlwewpblnnkzuwfcib`) have not been verified in today's read-only audit. | **Medium** | No | N/A | **`OPEN`** | **BLOCKING** *(For Staging Payments/Reset QA)* | `AY-PIZZA-ANDROID-STAGING-PREPARATION-AUDIT.md:100-102, 158-159` | Confirm `aypizza://reset-password` in Supabase Auth Redirect URLs and verify active `sk_test_*` / Test Webhook before running Redmi 13C Tests #6–#10, #14, #16. |
| **`PROD-INFRA`** | Phase 4.4 / Pre-Launch | Dedicated Production Supabase project (`ay-pizza-prod`), isolated schema migrations, production Edge Functions (`paystack-init`, `paystack-verify`, `paystack-webhook`, `push-processor` — omitting `paystack-simulate`), live Paystack KYC & `pk_live_*`/`sk_live_*` keys + live webhook remain unprovisioned. | **Critical** *(Production Only)* | N/A *(Staging-first roadmap)* | N/A | **`OPEN`** | **BLOCKING** *(Production Only; `NOT APPLICABLE` to Staging)* | `docs/phase-4-4-production-readiness.md`, `docs/production-environment-variables.md`, `.env` (staging) | Execute production provisioning runbook only after staging QA passes cleanly and owner approves go-live. |
| **`ENV-GUARD-01`** | Current Audit (`2026-12-07`) | `docs/production-environment-variables.md:54` states `env.ts` & `PaystackProvider` reject `pk_test_` keys in production, but actual code (`src/config/env.ts:37-52`, `src/domains/payment/paystack-provider.ts:36-43`) only checks `.includes('placeholder')`. | **Low** | No | N/A | **`OPEN`** | **NON-BLOCKING** *(Harden prior to prod)* | [env.ts](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/config/env.ts#L37-L52), [paystack-provider.ts](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/domains/payment/paystack-provider.ts#L36-L43) | Verify EAS `production` profile strictly injects `pk_live_`, and optionally add a `pk_test_` guard before production cutover. |
| **`FA-07`** | Pre-Stitch / Store Compliance | Account deletion wipes local device storage cleanly (`AccountDeletionModal.tsx`), while server side logs `CUSTOMER_ACCOUNT_DELETION_REQUESTED` in `audit_logs` (`customer-service.ts:389-398`) without automated `auth.users` deletion. | **Medium** *(Store Compliance)* | No | N/A | **`OPEN`** | **BLOCKING** *(Production / App Store Review)* / **NON-BLOCKING** *(Staging)* | `AY-PIZZA-CUSTOMER-APP-FINAL-RELEASE-READINESS-PLAN.md` (`Part 2 #11`, `Part 6 FA-07`) | Establish owner SLA to process deletion requests OR deploy an automated server deletion Edge Function before Apple App Store / Play Store submission. |

### C. Build & Distribution Readiness Findings & Conditions

| ID | Original Phase | Description | Original Severity | Remediated? | Remediation Accepted? | Current Status | Release Impact | Evidence / Reference | Next Action |
|---|---|---|---|---|---|---|---|---|---|
| **`BLD-AND-STG`** | Current Audit (`2026-12-07`) | Latest EAS Android APK (`5951ba37`, built `2026-11-07`, `1.0.0`, `versionCode 1`, channel `staging`) **expired `2026-11-21`** and predates `1.1.0` + Phases 1–5; remote EAS channel `customer-staging` does not exist yet. Remote keystore for `ng.aypizza.app` IS provisioned and ready. | **Medium** *(Staging Execution)* | No *(build not run)* | N/A | **`OPEN`** | **BLOCKING** *(For Android Device QA & Staging Release)* | `eas build:list`, `eas channel:list`, `phase-4-1-5-android-signing-credentials-audit.md` | With owner authorization, clear shell `APP_VARIANT` and run `eas build --platform android --profile preview --non-interactive`. |
| **`BLD-IOS-01`** | Pre-Stitch -> Current (`2026-12-07`) | Apple Developer account & EAS iOS signing completely absent (`appleTeams: []`, `iosAppCredentials: []`, `eas build:list --platform ios` = `[]`); `app.json` omits `ios.buildNumber` and `ios.infoPlist.ITSAppUsesNonExemptEncryption`; `eas.json` lacks a `"distribution": "store"` TestFlight staging profile and `submit.production` IDs. | **High** *(iOS Blocker)* | No | N/A | **`OPEN`** | **BLOCKING** *(iOS Staging / TestFlight & Production)* / **NON-BLOCKING** *(Android Staging)* | `eas build:list --platform ios`, `app.json`, `eas.json`, `AY-PIZZA-CUSTOMER-APP-FINAL-RELEASE-READINESS-PLAN.md` (`Part 4`) | Owner enrolls/confirms Apple Developer Program, invites `shinobi04` (App Manager + Certs/IDs/Profiles), confirms export encryption, then authorize `app.json`/`eas.json` TestFlight config & `eas credentials -p ios`. |
| **`PUSH-CREDS`** | Pre-Stitch -> Current | `push-processor` (`v5`) is deployed on staging, but EAS Android `googleServiceAccountKeyForFcmV1` is `null` and Apple APNs `.p8` key is absent. Client gracefully catches errors and does not crash, but remote push notifications cannot deliver on Android/iOS devices. | **Medium** | No | N/A | **`OPEN`** | **NON-BLOCKING** *(Android Core APK Build)* / **BLOCKING** *(Push Sign-off & Production Launch if push active)* | `phase-4-1-5-android-signing-credentials-audit.md:38`, `AY-PIZZA-CUSTOMER-APP-FINAL-RELEASE-READINESS-PLAN.md` (`Part 6`) | Provision Firebase FCM V1 service account JSON and Apple APNs `.p8` key in EAS before push notification QA and production release. |
| **`PKG-VER-SYNC`** | Pre-Stitch -> Current | `package.json` `"version"` is `"1.0.0"` while `app.json` `"version"` is `"1.1.0"`. | **Low** | No | N/A | **`OPEN`** | **INFORMATIONAL** | [package.json:3](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/package.json#L3), [app.json:5](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/app.json#L5) | Optional cosmetic sync to `"1.1.0"` before release commit. |

### D. Code Quality & Regression Findings (Consolidated Across Phases 1–5 + Remediations)

| ID | Original Phase | Description | Original Severity | Remediated? | Remediation Accepted? | Current Status | Release Impact | Evidence / Reference | Next Action |
|---|---|---|---|---|---|---|---|---|---|
| **`M1` (Ph1)** | Phase 1 | Offline `loadFromStorage()` did not sanitize legacy Half & Half cart items. | **Medium** | **Yes** | **Yes** (`Ph 1 M1 Report`) | **`RESOLVED`** | None | `cart-store.ts`, `cart-store.test.ts` (`7` tests) | Completed. |
| **`P2-M1`, `P2-M2`** | Phase 2 | `ProductCard` `138dp` footer font-scale overflow & hardcoded `bottom: 68` on `floatingCartBarContainer`. | **Medium** | **Yes** | **Yes** (`Ph 2 Rem. Acceptance`) | **`RESOLVED`** | None | `ProductCard.tsx`, `App.tsx`, `phase2-menu-search-category-redesign.test.ts` | Completed (verify visually on Redmi 13C / iPhone). |
| **`P4-Pre-1`, `P4-Pre-2`** | Phase 4 | Dessert flavours omitted & Half & Half UUID leaked into Checkout Stage 2. | **Pre-Impl** | **Yes** | **Yes** (`Ph 4 Acceptance`) | **`RESOLVED`** | None | `CheckoutModal.tsx`, `phase4-cart-and-checkout-redesign.test.ts` | Completed. |
| **`P4-L1`, `P4-L2`** | Phase 4 | `CheckoutModal` `deliveryNotes` open sync & `3` sub-44dp targets (`stepTab`, `gpsResetBtn`, `browserFallbackBtn`). | **Low** | **Yes** | **Yes** (`Ph 4 Rem. Acceptance`) | **`RESOLVED`** | None | `CheckoutModal.tsx`, `LandmarkPickerModal.tsx`, `PaystackWebViewModal.tsx`, `phase4-targeted-remediation.test.ts` | Completed. |
| **`P4-L3`** | Phase 4 | Emojis left in non-`CONFIRMED` sections of `OrderTrackingModal.tsx`. | **Low** | **Yes** *(in Phase 5)* | **Yes** (`Ph 5 Acceptance`) | **`RESOLVED`** | None | `OrderTrackingModal.tsx` | Completed. |
| **`P5-M1`, `P5-L1`, `P5-L2`** | Phase 5 | `OrderTrackingModal` payment badges/totals & PIN `VERIFIED`/cancel conflict; `OrderReceiptModal` pending wording & 360dp wrapping. | **Medium / Low** | **Yes** | **Yes** (`Ph 5 Rem. Acceptance`) | **`RESOLVED`** | None | `OrderTrackingModal.tsx`, `OrderReceiptModal.tsx`, `phase5-targeted-remediation.test.ts` | Completed. |
| **Deferred Low Code / Test Notes** (`Ph1 L1/L2/L4`, `Ph2 L1/L2/P2R-L1/P2R-L2`, `Ph3 L1–L4`, `Ph4 Obs-1`, `Ph5 P5-L3 / P5-R-L1..L3`, `FA-03`, `FA-06`) | Phases 1–5 / Pre-Stitch | Minor non-blocking items: `AYIcon` path sharing (4 glyphs), hardcoded `PlayfairDisplay` vs helper, Expo SDK patch drift (`expo-doctor` `19/20`), dead `hamburgerIcon` style, `browseAllBtn` `36+8=44dp` exact floor, `CustomizerModal` stale-option uncheck lock, `P5-L3` receipt expandable thumbnails, unreachable `PaystackPaymentModal.tsx`, `handleSelectAddress` blank notes when open, `73` pre-existing ESLint warnings in untouched legacy/test files. | **Low** | No | N/A | **`DEFERRED`** | **NON-BLOCKING** | Phase 1–5 Acceptance Reports & Phase 4–5 Rem. Reports | Optional post-launch / future sprint backlog (zero impact on Customer staging or launch). |

### E. Product Scope & Deferred Work

| Workstream / Item | Status | Classification | Notes |
|---|---|---|---|
| **Customer App Core Ordering Flow** (`Home`, `Menu`, `CustomizerModal`, `CartView`, `LandmarkPicker`, `CheckoutModal`, `PaystackWebView`, `OrdersScreen`, `OrderTracking`, `OrderReceipt`, `CancelOrder`) | Implemented & Code-Accepted | **IN CUSTOMER RELEASE SCOPE** | Passes `110/110` Jest suites (`1,704` tests); awaits physical QA & infra cutover. |
| **Account / Auth / Addresses / Support / BottomTabBar** (`AccountScreen`, `AuthModal`, `SavedAddressesModal`, `AccountDeletionModal`, `SupportModal`, `BottomTabBar`) | Functionally Complete *(pre-Stitch visuals)* | **PHASE 6 STITCH DESIGN DEFERRED / NON-BLOCKING** | Functional flows, password recovery, deletion safeguards, and 19-landmark saved addresses are tested & working; Stitch Batch 6 visual redesign has not been started and is not required for functional staging QA unless owner wants Phase 6 before release. |
| **Operations App (`ng.aypizza.ops` / `preview-ops` / KDS)** | **On Hold** (`0` EAS builds, `0` keystores) | **EXCLUDED / ON HOLD** | Explicitly outside this audit; affects only whether `20261203000002` can be enabled before KDS clients upgrade. |
| **Rider Operations (`RiderHomeScreen`, `ng.aypizza.ops`)** | Built in repo inside paused Ops app | **EXCLUDED / ON HOLD** | Migration `20261203000001` keeps 4-digit + legacy 6-digit delivery code compatibility intact. |
| **Unimplemented Non-Launch Features** | Not implemented | **OUT OF SCOPE / DO NOT CLAIM READY** | Standalone Restaurant Web Admin Dashboard (`docs/phase-5-8`), iOS/Android Universal Links (`applinks:`), automated Sentry telemetry (`FA` future), automated backend `auth.users` deletion cron (`FA-07`), multi-store / Paystack transfer-split features. |

---

## 5. Physical-Device QA Status

**Status: `UNVERIFIED`** (`0` physical Android or iOS runs executed on the current `1.1.0` Phases 1–5 Stitch + remediated codebase).

### Mandatory Physical-Device Checks Remaining
1. **Android (`Xiaomi Redmi 13C`, Android 13 / HyperOS, `~360dp`, standalone `preview` APK `ng.aypizza.app` `v1.1.0` `versionCode 2`):**
   - Visual & font rendering at **`1.0x`, `1.2x`, and `1.3x`** accessibility font scales: `PlayfairDisplay-SemiBold.ttf`, `₦` + `tabular-nums` alignment, `AYIcon` sharpness, `4:3` image crops across all `23` products (`Home` & `Menu`), `ProductCard` wrapping, and `DockedFloatingCartBar` clearance over `BottomTabBar`.
   - `CheckoutModal` open -> edit -> close -> Cart `deliveryNotes` change -> reopen lifecycle synchronization (`P4-L1`).
   - Tap ergonomics & `360dp` non-overlap for `P4-L2` controls (`step-tab-1`/`2`/`3`, `Clear GPS suggestion`, Paystack `Open in Browser` header + close button).
   - Keyboard avoidance (`softwareKeyboardLayoutMode: "pan"`) and `ScrollView` behavior on `MenuScreen` search, `CustomizerModal`, `CartView`, `LandmarkPickerModal`, `CheckoutModal`, `CancelOrderConfirmationModal`, `AuthModal`, `SavedAddressesModal`.
   - Delivery & Pickup journeys (Half & Half `+₦1,000`/`+₦1,500`, Dessert flavours, 19 landmarks, GPS timeout/fallback, dynamic tariff match).
   - Paystack sandbox flows: Card/OTP in-app WebView, Bank Transfer, USSD `tel:` handoff, unpaid cancellation/back safety, external Chrome fallback (`aypizza://payment-callback`), cold-start process-kill recovery under HyperOS battery management.
   - Order tracking hero transition (`#3E2723` `CONFIRMED` -> `ACCEPTED`), Realtime & pull-to-refresh milestones, 4-digit Pickup & Delivery PIN copy (`isSensitive`), long status wrapping (`OrderReceiptModal` & `OrderTrackingModal` at `1.3x`), `CONFIRMED`-only cancellation & conflict handling.
   - Offline `expo-print` PDF generation (`AY-Pizza-Receipt-*.pdf`) + `expo-sharing` cancellation/share flow; Guest Keystore persistence (`GuestReceiptStore`); Password recovery link (`aypizza://reset-password#access_token=...`) from Gmail; Account Deletion local wipe + notice; optional remote push if FCM V1 key configured.
2. **iOS (`iPhone 12 Pro Max` + small-viewport / notched simulator or device via Apple TestFlight):**
   - Safe-area top notch & `34dp` bottom home-indicator clearance (`DockedFloatingCartBar` over `BottomTabBar`, `CheckoutModal`, `OrderTrackingModal`, `OrderReceiptModal`), `KeyboardAvoidingView` (`behavior="padding"`).
   - `WKWebView` Paystack Card/3DS frame cookies + Safari external fallback & cold-start `aypizza://payment-callback` recovery.
   - Apple Mail / Gmail link `#access_token` preservation for `aypizza://reset-password`.
   - `UIActivityViewController` PDF receipt sharing & iOS Keychain reinstall/deletion behavior (`GuestReceiptStore`).
   - APNs push permission & notification delivery (once `.p8` key provisioned).

---

## 6. Payment and Backend Readiness

Verified via live read-only `npx supabase migration list` & `npx supabase functions list` (`2026-12-07`), Edge Function code inspection, and repo configuration:

- **Client Environment Targeting:** `.env` targets staging (`EXPO_PUBLIC_APP_ENV=staging`) and `eas.json` separates `"preview"` (`EXPO_PUBLIC_APP_ENV=staging`, `APP_VARIANT=customer`) from `"production"` (`EXPO_PUBLIC_APP_ENV=production`).
- **Paystack Client & Security Architecture:**
  - `CheckoutModal` + `PaystackWebViewModal` enforce `https://checkout.paystack.com/` validation (`isValidInitialPaystackUrl`), `aypizza://payment-callback` interception, `tel:` dialer handoff, blocking `http:`/`javascript:`/`file:` schemes, duplicate-order reuse (`createdOrderParams`), and staging-only simulation gating (`!Config.isProduction`).
  - `paystack-init` (`v5`), `paystack-verify` (`v6`), `paystack-webhook` (`v5`, HMAC-SHA512 timing-safe check), `paystack-simulate` (`v4`, staging project-ref + `APP_ENV=staging` fail-closed), and `push-processor` (`v5`) are **`ACTIVE`** on `gmtlwewpblnnkzuwfcib`.
  - Past live staging evidence (`docs/phase-4-2-7`, `docs/phase-6-0-6-8`) proves Paystack sandbox `bank_transfer`, webhook HMAC-SHA512 verification, `settle_order_payment` idempotency, dual-connection `pg_advisory_xact_lock` mutual exclusion, and unpaid `PENDING_PAYMENT` preservation.
- **Database Migration Status on Staging (`gmtlwewpblnnkzuwfcib`) — Verified Live `2026-12-07`:**
  - **Applied (`23 / 25`):** `20261021000001` through `20261201000001_phase4_1_3_delivery_verification_codes.sql`.
  - **Pending (`2 / 25`):**
    1. `20261203000001_phase4_1_4_unified_verification_codes.sql` — Safe to apply; generates unbiased 4-digit CSPRNG verification codes for **both** delivery and pickup orders and backfills paid pickup orders while leaving legacy `transition_order_status` counter handover working cleanly.
    2. `20261203000002_phase4_1_5_pickup_verification_rpc.sql` — **Must NOT be applied blindly on staging while Operations KDS is paused**: enforces `PICKUP_CODE_REQUIRED` in `transition_order_status`, breaking any older KDS tablet/APK or non-updated admin caller completing pickup orders.
- **Production Gap:** No dedicated production Supabase project, migrations, Edge Functions, `PAYSTACK_SECRET_KEY` (`sk_live_*`), or Paystack Live Webhook exist in repo/environment configuration yet.

---

## 7. Android Build and Distribution Readiness

Verified via `app.json`, `app.config.ts`, `eas.json`, live `eas whoami` / `eas project:info` / `eas channel:list` / `eas build:list --platform android`, and prior EAS GraphQL audit (`phase-4-1-5-android-signing-credentials-audit.md`):

- **EAS Project:** `@shinobi04/ay-pizza` (`ID: a0aaa783-3f92-4b05-b32f-e44ccc7bfd38`), authenticated locally as owner **`shinobi04`**.
- **Customer Variant & App ID:** `eas.json` `"preview"` sets `APP_VARIANT=customer` and `EXPO_PUBLIC_APP_VARIANT=customer`; [app.config.ts](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/app.config.ts#L5-L27) binds `android.package: "ng.aypizza.app"`, `"name": "AY Pizza"`, and `"extra.appVariant": "customer"`. *(No local shell `APP_VARIANT` override should be set when invoking builds.)*
- **Versioning & OTA Isolation:** `version: "1.1.0"`, `android.versionCode: 2`, `runtimeVersion: { "policy": "fingerprint" }` (`bebe18e4127faf07b65e3531eabf64e33fd93348`), `channel: "customer-staging"` (isolated from Ops `"ops-staging"`).
- **Permissions & Native Config:** `scheme: "aypizza"`, `softwareKeyboardLayoutMode: "pan"`, `predictiveBackGestureEnabled: false`, `RECEIVE_BOOT_COMPLETED`, `POST_NOTIFICATIONS`, `ACCESS_COARSE_LOCATION`, `ACCESS_FINE_LOCATION`, splash `#B91C1C`, adaptive icon `#B91C1C`.
- **Signing & Credential State:** Remote JKS keystore for `ng.aypizza.app` (`id: f2d66816...`) is **provisioned and verified on EAS** (signed `25` historical APKs). Supports `--non-interactive`.
- **Build Currency Gap (`Blocking for QA`):** Most recent Android APK (`5951ba37-173f-43da-a105-18cf9e66e1a9`, built `2026-11-07`, `1.0.0`, `versionCode 1`, channel `staging`, fingerprint `5b3a2686...`) **expired `2026-11-21`**. Remote `customer-staging` channel will initialize upon building/updating `preview`.
- **Play Submission & FCM Gaps:** `googleServiceAccountKeyForFcmV1: null` (non-blocking for APK build/core app; needed for Android remote push) and `googleServiceAccountKeyForSubmissions: null` / empty `submit.production: {}` (needed before automated Play Store `.aab` submission).

---

## 8. iOS Build and Distribution Readiness

Verified via `app.json`, `app.config.ts`, `eas.json`, live `eas build:list --platform ios --limit 3` (`[]`), and `AY-PIZZA-CUSTOMER-APP-FINAL-RELEASE-READINESS-PLAN.md` (`Part 4`):

- **Current Status: `NOT READY`** (`0` iOS builds on EAS; `appleTeams: []`; `iosAppCredentials: []`).
- **Confirmed Local Config Baseline:** `ios.bundleIdentifier: "ng.aypizza.app"`, `supportsTablet: true`, `scheme: "aypizza"`, `expo-location` `locationWhenInUsePermission` string declared.
- **Unresolved Blockers Before iOS TestFlight Build:**
  1. **Apple Developer Program & Team Ownership:** Owner-owned Apple Developer account enrollment & App Store Connect team linkage (`appleTeams: []` on EAS; invite `shinobi04` with App Manager + Certificates, Identifiers & Profiles access).
  2. **App Store Connect Record & Signing Credentials:** Register explicit App ID `ng.aypizza.app` (with Push Notifications capability), provision Distribution Certificate, App Store Provisioning Profile, and APNs Auth Key (`.p8`).
  3. **Config Additions Required (with Auth before iOS build):** Add `ios.buildNumber` (e.g., `"1"`) and `ios.infoPlist.ITSAppUsesNonExemptEncryption: false` (upon owner confirmation) in [app.json](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/app.json), plus a `"distribution": "store"` iOS staging profile (`channel: "customer-staging"`) and `submit.production` metadata in [eas.json](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/eas.json).

---

## 9. Automated Test and Code Quality Status

All four verification gates were independently re-executed on `2026-12-07` after all Phases 1–5 + remediation edits (`0` source modifications):

| Check | Exact Command | Independently Observed Result | Comparison to Prior Accepted Baselines |
|---|---|---|---|
| **Full Jest Suite** | `npx jest --runInBand --silent` | **PASS** — **`110 passed, 110 total` suites; `1,704 passed, 1,704 total` tests**; `0` skipped; `0` failed (`30.302 s`) | Matches Phase 4 Remediation Acceptance (`110/110` suites, `1,704/1,704` tests) cleanly (+7 suites / +99 tests over pre-Stitch `103`-suite baseline) |
| **TypeScript Typecheck** | `npx tsc --noEmit` | **PASS** — Exit code `0`, **`0` errors** | Consistent `0` errors across Phases 1–5 |
| **Expo ESLint** | `npx expo lint` | **PASS** — Exit code `0`, **`0` errors**, `73` pre-existing warnings (`0` errors and `0` warnings in Phase 1–5 & remediation UI files) | Consistent `0` errors; warnings down from `76` (Phase 1) to `73` |
| **Expo Native Fingerprint** | `npx --yes @expo/fingerprint fingerprint:generate` | **MATCH** — `bebe18e4127faf07b65e3531eabf64e33fd93348` | Unchanged from Phases 1–5 baseline (`5b3a2686...` on Nov 7 APK) |

---

## 10. Staging Release Assessment

**Verdict: `READY WITH CONDITIONS`**

- **Why not `UNVERIFIED` or `NOT READY`:** Android Customer staging code, variants, EAS project linkage, remote Android JKS signing credentials, staging Edge Functions (`paystack-init`, `paystack-verify`, `paystack-webhook`, `paystack-simulate`), and `23/25` migrations are verified and operational.
- **Conditions Required to Proceed Safely into Android Staging Cycle:**
  1. Owner authorizes applying **`20261203000001`** only on `gmtlwewpblnnkzuwfcib` (leaving `20261203000002` unapplied while Ops KDS is on hold).
  2. Confirm staging Supabase Auth Redirect URL allowlist includes `aypizza://reset-password` and staging `PAYSTACK_SECRET_KEY` (`sk_test_*`) / Paystack Test Webhook remain active.
  3. Optionally create a clean Git checkpoint commit on `checkpoint/phase-4-2-3-1` (excluding `.vscode/settings.json` & `scripts/temp-assign-*.js`), then authorize **`eas build --platform android --profile preview --non-interactive`**.
- **Platform Caveat:** Staging **iOS (TestFlight)** is **`NOT READY`** until the Apple Developer Program / Team / `app.json` + `eas.json` blockers (Section 8) are resolved.

---

## 11. Production Release Assessment

**Verdict: `NOT READY`**

Automated tests (`110/110` Jest suites) verify logic and React/DOM behavior only and do **not** satisfy production readiness. Production release is currently blocked by:
1. Unexecuted physical-device acceptance testing on **Xiaomi Redmi 13C (`360dp` Android)** and **iPhone 12 Pro Max (iOS TestFlight)** (`P4-M1`).
2. Unresolved Apple Developer Program enrollment, `appleTeams` linkage, iOS signing/certificates, and TestFlight build configuration (`BLD-IOS-01`).
3. Unprovisioned dedicated **Production Supabase project**, production migrations/backfills, Edge Function deployments & secrets (`PAYSTACK_SECRET_KEY=sk_live_*`, `CRON_SECRET`, `EXPO_ACCESS_TOKEN`), and **live Paystack merchant activation/KYC (`pk_live_*`)** + webhook registration.
4. Missing remote push credentials (**FCM V1 key** on Android + **APNs `.p8` key** on iOS) if shipping active push notifications.
5. Account Deletion server-side fulfillment SLA or automated Edge Function (`FA-07`) required for Apple App Store Guideline 5.1.1(v) / Google Play compliance.
6. Store submission assets, Google Play Console / App Store Connect listings (`submit.production`), runtime guard check on `pk_test_` keys (`ENV-GUARD-01`), and owner confirmation of final menu, pricing, tariffs, support hotline/WhatsApp flags, and operating hours.

---

## 12. Outstanding Dependencies and Required Access

| Dependency / Access Needed | Needed For | Current Owner / State |
|---|---|---|
| **Physical Xiaomi Redmi 13C (`~360dp`, Android 13 / HyperOS)** | Android Physical QA (`P4-M1`) | Owner / QA Tester hardware |
| **Apple Developer Program Membership + App Store Connect Team Invite + iPhone 12 Pro Max** | iOS TestFlight build & Physical QA | Owner Apple ID / business enrollment (`appleTeams: []`) |
| **Supabase Dashboard / CLI Auth (`gmtlwewpblnnkzuwfcib` + future `ay-pizza-prod`)** | Migration `20261203000001`, Auth redirect allowlist check, Prod project creation | Owner / Supabase CLI (`v2.117.0` linked locally to `gmtlwewpblnnkzuwfcib`) |
| **Paystack Dashboard Access (Test Mode + Live KYC / `pk_live_`/`sk_live_`)** | Confirm staging webhook & keys; provision production gateway | AY Pizza / Owner Paystack merchant account |
| **Firebase Project Service Account (`FCM V1`) & Apple APNs Key (`.p8`)** | Remote Android & iOS push notifications | Owner Google/Firebase & Apple Developer Portals |
| **Google Play Console & App Store Connect Store Assets/Accounts** | Production store submissions | Owner store accounts |

---

## 13. Prioritized Release Action Plan

*(All actions listed below are **PROPOSED ONLY** — none were initiated by this read-only audit.)*

### Priority 1 — Must Complete Before Staging Build & Device QA
| Step | Exact Task | Why Necessary | Dependencies | Evidence Required | Auth Required? | Action Type |
|---|---|---|---|---|---|---|
| **1.1** | Create clean Git checkpoint commit on `checkpoint/phase-4-2-3-1` (excluding `.vscode/settings.json` & `scripts/temp-assign-*.js`) | Ensures EAS builds trace to an exact committed snapshot instead of `69aa77ef` + dirty tree | None | `git status --short` clean of app edits + commit SHA | **Yes** | Local Git |
| **1.2** | Verify staging Auth Redirect URLs (`aypizza://reset-password`) + active `sk_test_*` & Paystack Test Webhook on `gmtlwewpblnnkzuwfcib` | Prevents false failures in Redmi Tests #6–#10, #14, #16 | Supabase & Paystack dashboard access | Confirmed dashboard checklist / screenshot | **Yes** *(dashboard)* | Remote Backend |
| **1.3** | Apply **`20261203000001_phase4_1_4_unified_verification_codes.sql`** ONLY to staging (`gmtlwewpblnnkzuwfcib`); **hold `20261203000002`** | Unlocks 4-digit pickup & delivery PIN QA without breaking paused Ops KDS handover (`PICKUP_CODE_REQUIRED`) | Step 1.2 / CLI link | `supabase migration list` shows `20261203000001` applied | **Yes** | Remote Backend |
| **1.4** | Clear any shell `APP_VARIANT` / `EXPO_PUBLIC_APP_VARIANT`, run `eas build --platform android --profile preview --non-interactive` (`ng.aypizza.app`, `1.1.0`, `versionCode 2`, `customer-staging`) | Replaces expired Nov 7 (`1.0.0`) APK with current Phases 1–5 + remediated build | Steps 1.1–1.3 (`1.4` can build right after `1.1`) | Finished `.apk` artifact URL on EAS + build ID | **Yes** | EAS Build |
| **1.5** | *(Owner Action, Parallel)* Enroll/confirm Apple Developer account, invite `shinobi04` (App Manager + Certs/IDs/Profiles), create `ng.aypizza.app` app record, confirm `ITSAppUsesNonExemptEncryption: false` | Unblocks iOS TestFlight (`BLD-IOS-01`) | Apple Developer account & credit card | Confirmed Apple Team ID & App Store Connect invite | Owner Action | Apple Portal |

### Priority 2 — Must Complete During Staging
| Step | Exact Task | Why Necessary | Dependencies | Evidence Required | Auth Required? | Action Type |
|---|---|---|---|---|---|---|
| **2.1** | Uninstall any debug/old APK on **Xiaomi Redmi 13C**, install `1.1.0` `preview` APK, execute full 16-case Android QA + `1.0x/1.2x/1.3x` font-scale + `P4-L1`/`P4-L2` tap/reopen/layout checks | Closes carried hardware QA (`P4-M1`, `M2`, `P2-M3`, `P3-M1`, Phase 5 QA) | Steps 1.2, 1.3, 1.4 | Signed off Redmi 13C screenshots, recordings, and staging order IDs | No *(device QA)* | Physical Device |
| **2.2** | Update `app.json` (`ios.buildNumber`, `ITSAppUsesNonExemptEncryption`) & `eas.json` (`preview-ios` `distribution: "store"`), link Apple Team (`eas credentials -p ios`), build & submit iOS `1.1.0` to TestFlight Internal | Enables iPhone TestFlight staging QA | Step 1.5 | TestFlight build `1.1.0 (1)` available to install | **Yes** | Local Config + EAS Build |
| **2.3** | Install TestFlight build on **iPhone 12 Pro Max** and execute the 10-case iOS hardware checklist (`34dp` bottom inset, `WKWebView`/Safari deep link, Apple Mail `#access_token`, PDF share, Keychain, deletion) | Verifies iOS-specific layout, links, and storage | Step 2.2 + Step 1.3 | iPhone 12 Pro Max pass log + captures | No *(device QA)* | Physical Device |
| **2.4** | Provision EAS Android `FCM V1` service account & Apple `APNs .p8` key and verify end-to-end `push-processor` delivery on both physical devices *(if push notifications launch enabled)* | Closes `PUSH-CREDS` gap | Firebase + Apple Developer Portals | Device push banner screenshots + `notification_outbox` `'sent'` rows | **Yes** | Credentials + Device |

### Priority 3 — Must Complete Before Production
| Step | Exact Task | Why Necessary | Dependencies | Evidence Required | Auth Required? | Action Type |
|---|---|---|---|---|---|---|
| **3.1** | Fix/resolve any defects found during Staging physical QA (if any) and confirm owner sign-off on menu catalog, UNILAG/Mainland landmarks & tariffs, operating hours, support phone/WhatsApp verification flags | Ensures authoritative business catalog/tariffs | Priority 2 complete | Owner sign-off record | **Yes** *(if edits needed)* | Owner / Code |
| **3.2** | Provision dedicated **Production Supabase project (`ay-pizza-prod`)**, apply verified migrations (`excluding` unready hard KDS gate if Ops remains separate/on hold, or deploy updated KDS + `20261203000002` together), deploy production Edge Functions (`paystack-init`, `paystack-verify`, `paystack-webhook`, `push-processor` — never `paystack-simulate`), configure cron & production Vault secrets | Enforces strict staging/prod isolation | Live Paystack KYC (`sk_live_`/`pk_live_`) | Migration ledger + Edge Function deployment log + webhook test | **Yes** | Remote Backend |
| **3.3** | Add production `pk_test_` guard in `src/config/env.ts` / `PaystackProvider` (`ENV-GUARD-01`), sync `package.json` version (`1.1.0`), implement `FA-07` account deletion backend workflow/SLA, verify `eas.json` `"production"` secrets | Prevents accidental test-key leakage & satisfies store account-deletion policy | Step 3.2 credentials | Green `tsc`, `expo lint`, Jest, verified config diff | **Yes** | Local Code + Backend |
| **3.4** | Run production store builds (`eas build --platform android --profile production` `.aab` & `ios` store `.ipa`), execute controlled micro-amount live Naira smoke test, and submit to Google Play & App Store Connect | Produces signed store artifacts verified in live environment | Steps 3.1–3.3 | Approved Play Console `.aab` & App Store Connect review pass | **Yes** | Build + Deployment |

### Priority 4 — Non-Blocking Improvements (Deferrable)
| Step | Exact Task | Why Necessary | Evidence Required | Auth Required? | Action Type |
|---|---|---|---|---|---|
| **4.1** | Optional Phase 6 Stitch redesign (`AccountScreen`, `AuthModal`, `SavedAddressesModal`, `SupportModal`, `AccountDeletionModal`, `BottomTabBar`) | Purely visual Stitch completion for Batch 6 screens (functional flows already work) | Phase 6 acceptance audit | **Yes** | Local Code |
| **4.2** | Clean up deferred Low items (`P3-L1` stale cart option UI toggle, `P5-L3` expandable receipt thumbnails, `P5-R-L1`, `FA-03` remove unreachable `PaystackPaymentModal.tsx`, `FA-06`, `L1` `AYIcon` 4 distinct paths, `73` legacy lint warnings, `expo install --check` SDK patch alignment) | Code hygiene & edge UX polish | Updated Jest + lint + doctor clean | **Yes** | Local Code |
| **4.3** | Universal Links (`applinks:` / Android App Links) & error telemetry (e.g., Sentry) | Post-launch scale hardening beyond `aypizza://` custom scheme | Verified link association & telemetry events | **Yes** | Config + Local Code |

---

## 14. Deferred and Non-Blocking Items

Confirmed safely deferred and **non-blocking for Customer Staging**:
- Batch 6 / Phase 6 Stitch visual restyling (`AccountScreen`, `AuthModal`, `SavedAddressesModal`, `SupportModal`, `AccountDeletionModal`, `BottomTabBar`).
- Operations App (`ng.aypizza.ops`, `preview-ops` keystore, KDS/Rider store readiness — on hold).
- Legacy cleanup items: `FA-03` (`PaystackPaymentModal.tsx`), `FA-06` (`SavedAddressesModal` constant / duplicate sign-out token clear), Phase 1 `L1`/`L2`/`L4` (`7` `expo-*` patch alignment), Phase 2 `P2-L1`/`P2-L2`/`P2R-L1`/`P2R-L2`, Phase 3 `P3-L1`–`P3-L4`, Phase 4 `Obs-1`, Phase 5 `P5-L3` & `P5-R-L1`–`P5-R-L3`, and `73` pre-existing ESLint warnings.

---

## 15. Explicit Scope and Safety Confirmation

This audit was performed **strictly READ-ONLY** on `2026-12-07`:
- Zero source files, tests, dependencies, `app.json`, `eas.json`, or `.env` files were modified.
- Zero Supabase migrations, Edge Function deployments, database writes, or secret modifications were executed.
- Zero EAS builds, submissions, credential changes, or OTA updates were executed.
- Zero Git commits, pushes, resets, checkouts, stashes, or cleanups were performed.
- No credentials, API keys, passwords, or secret tokens were exposed in this report.
- The sole file created by this audit is `AY-PIZZA-CUSTOMER-APP-RELEASE-READINESS-AUDIT.md`.
