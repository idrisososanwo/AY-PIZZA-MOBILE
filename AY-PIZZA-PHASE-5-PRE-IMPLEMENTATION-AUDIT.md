# AY PIZZA — PHASE 5 POST-PURCHASE PRE-IMPLEMENTATION AUDIT

**Audit Verdict:** **`READY WITH CONDITIONS`**  
**Audit Mode:** Strictly Read-Only Pre-Implementation Audit (`0` source files, tests, configs, dependencies, migrations, Edge Functions, or Git state modified)  
**Repository:** `C:\Users\Ososanwo Idris\Documents\AY PIZZA MOBILE`  
**Git Branch / HEAD Commit (Unchanged):** `checkpoint/phase-4-2-3-1` @ `69aa77ef54ab29d1087381cf8ee00e2ac29080c6`  
**Expo Fingerprint (`npx --yes @expo/fingerprint fingerprint:generate`):** `bebe18e4127faf07b65e3531eabf64e33fd93348` *(unchanged from Phase 1–4 baseline)*  
**Audit Date:** 2026-12-07  

---

## 1. Executive Summary

Phase 5 covers the customer post-purchase suite: **Order History** ([OrdersScreen.tsx](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/components/OrdersScreen.tsx)), **Live Order Tracking & Itemized Details** ([OrderTrackingModal.tsx](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/components/OrderTrackingModal.tsx)), **Cancellation Confirmation** ([CancelOrderConfirmationModal.tsx](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/components/CancelOrderConfirmationModal.tsx)), and **Digital & PDF Receipt** ([OrderReceiptModal.tsx](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/components/OrderReceiptModal.tsx) + [receipt-pdf-service.ts](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/domains/receipt/receipt-pdf-service.ts)).

Direct inspection confirms that the Phase 5 Stitch references match the visual grammar accepted in Phases 1–4 (`#FFF7E6` canvas, `#FFFBF2` cards, `#3E2723` dark chocolate hero/header emphasis, `#B91C1C` primary red CTAs, `#F59E0B` gold accents, `#D3C3C0` hairline dividers, `44dp` target sizing, Playfair headings + tabular amounts). However, **literal porting of the Stitch HTML designs would introduce critical functional, financial, and security regressions**:
1. **Tracking & Cancellation Contradictions:** `ay_pizza_live_order_tracking.html` collapses dual-track milestones (5 Pickup stages vs 6 Delivery stages including `IN_TRANSIT`) into 4 generic steps, merges `CONFIRMED` + `ACCEPTED` while showing an active `"Cancel Order (If Permitted)"` button beside `"Preparing"`, masks the customer's 4-digit Handover PIN as `• • • •`, and omits customer delivery landmark/room details, Push opt-in, realtime sync badges, audit logs, and refund notices.
2. **Invented Charges & Static `"Paid"` Labelling:** Both `ay_pizza_order_details.html` and `ay_pizza_digital_receipt.html` invent `"Applicable Charges"`, keep unsupported `"Crust Slot 01"`, hardcode `"Paid"` / `"Confirmed Settlement"` unconditionally (unsafe for `CANCELLED` / `REFUNDED` / `PENDING_PAYMENT`), and omit key itemized data (`flavors`, `specialInstructions`, `deliveryFee`, `discountAmount`, `paymentReference`, `deliveryAddress`).
3. **History & Navigation Mismatches:** `ay_pizza_order_history.html` includes an unbacked top-bar `"Guest Receipt"` button with no order/token context, hardcodes `"• Payment Not Captured"` on cancelled orders (contradicting paid customer cancellations flagged `REFUND_REQUIRED`), omits the active `CONFIRMED` cancel trigger, and routes Details to a redundant standalone page instead of reusing `OrderTrackingModal` / `OrderReceiptModal`.
4. **Codebase Gaps Discovered During Audit:**
   - **Pre-existing customization/filter gaps (`P5-Pre-1`, Medium):** `OrderTrackingModal.tsx` (`Ordered Items` `L1013` and expanded `Receipt` `L1169`) and `OrderReceiptModal.tsx` (`L359`) fail to filter `HALF_AND_HALF_OPTION_ID` (`55555555-5555-5555-5555-555555555505`) alongside `'half-'`; additionally, `OrderReceiptModal.tsx` (`L345-369`) does not display `specialInstructions`, and neither modal displays `item.flavors`. Upstream, `order-service.ts` `createAuthoritativeOrder` (`L160-189`) and `normalizeOrder` (`L606-622`) do not persist/map `item.flavors` from `CartItem` onto DB `order_items` (confirmed fact requiring owner visibility).
   - **Brittle test contracts (`P5-Pre-2`, High Risk if uncoordinated):** `phase1-5-order-tracking-history-account.test.ts` and `phase5-4-3-steps2-and-3-tracking.test.ts` perform raw `fs.readFileSync(...)` string assertions on exact emojis, hex `#FFFFFF` card backgrounds, `headerActionBtn` `width: 38` dimensions, and refund copy (`'Refund Processing — Manager Review in Progress ⏳'`).

**Verdict: `READY WITH CONDITIONS`** — Phase 5 can proceed cleanly once the owner approves the explicit scope decisions in Section 15 and implementation preserves all lifecycle, cancellation, 4-digit PIN, GuestReceiptStore, PDF export, and Operations/KDS/Rider boundaries documented below.

---

## 2. Repository & Git Baseline

Verified directly in `C:\Users\Ososanwo Idris\Documents\AY PIZZA MOBILE`:
- **Active Branch:** `checkpoint/phase-4-2-3-1` (unchanged)
- **HEAD Commit:** `69aa77ef54ab29d1087381cf8ee00e2ac29080c6` (unchanged)
- **Expo Runtime Fingerprint (`npx --yes @expo/fingerprint fingerprint:generate`):** `bebe18e4127faf07b65e3531eabf64e33fd93348` (unchanged across Phases 1–4)
- **Predecessor Reports & Blueprint Reviewed:**
  - Master blueprint: `AY-PIZZA-MASTER-STITCH-IMPLEMENTATION-BLUEPRINT.md` + `AY-PIZZA-STITCH-POST-PURCHASE-DESIGN-AUDIT.md`
  - Phase 1–4 implementation & independent acceptance reports (`AY-PIZZA-PHASE-4-PRE-IMPLEMENTATION-AUDIT.md`, `AY-PIZZA-PHASE-4-IMPLEMENTATION-REPORT.md`, [AY-PIZZA-PHASE-4-INDEPENDENT-ACCEPTANCE-REPORT.md](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/AY-PIZZA-PHASE-4-INDEPENDENT-ACCEPTANCE-REPORT.md))
- **Git Working Tree (`git status --short`):** Unchanged from accepted Phase 4 state (`M` on Phase 1–4 files including `App.tsx`, `package.json`, `package-lock.json`, `jest.config.js`, `jest.setup.js`, `tokens.ts`, `CartView.tsx`, `CheckoutModal.tsx`, `LandmarkPickerModal.tsx`, `OrderTrackingModal.tsx`, `PaystackWebViewModal.tsx`, plus Phases 1–4 test suites and reports; only `AY-PIZZA-PHASE-5-PRE-IMPLEMENTATION-AUDIT.md` added at completion).

---

## 3. Stitch Design Inventory (`design_references/post-purchase/` + Confirmation Hero)

Inspected directly: `0` local images/CSS files exist in `design_references/`; all CSS/fonts/icons in HTML references rely on Tailwind CDN, Google Fonts (`Playfair Display`, `Poppins`, `Spline Sans Mono`, `Material Symbols Outlined`), and two external `lh3.googleusercontent.com/aida/...` image URLs (which **must never be ported**; use `getProductImage` static WebP assets).

| Stitch Reference | Lines | Design Elements to Adopt | Conflicts / Prohibited Elements to Reject or Adapt |
|---|---|---|---|
| [ay_pizza_order_confirmation.html](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/design_references/cart-checkout/ay_pizza_order_confirmation.html) | `201` | `#3E2723` dark chocolate hero (`PAYSTACK SETTLEMENT CONFIRMED`, `Your Order is in the Kitchen`, `#F59E0B` order reference), clean fulfilment & summary cards. | **Already integrated in Phase 4** as `heroCardConfirmed` (`CONFIRMED`/`PAID` inside `OrderTrackingModal.tsx:655-683`). Do not split Confirmation into a separate dead-end screen. |
| [ay_pizza_live_order_tracking.html](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/design_references/post-purchase/ay_pizza_live_order_tracking.html) | `254` | Sticky `#FFF7E6` header (`44dp` back + `Receipt` trigger), `#3E2723` active status hero with embedded Handover Code footer strip, numbered vertical timeline inside `#FFFBF2`/`#D3C3C0` card, 2-col Restaurant/Support row, clean Cancel trigger styling, `h-11` (`44dp`) targets. | **REJECT/ADAPT:** Collapses 5 Pickup / 6 Delivery steps into 4 static stages; merges `CONFIRMED` + `ACCEPTED` while showing Cancel button on `Preparing`; masks PIN as `• • • •`; omits customer Delivery landmark/room, `LIVE`/`SYNC` Realtime indicator, push alerts prompt, audit event timestamps, and cancelled refund notice. |
| [ay_pizza_order_history.html](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/design_references/post-purchase/ay_pizza_order_history.html) | `271` | Clean header + underline status filter tabs (`All | Active | Completed | Cancelled`), bordered highlight on Active cards (`#3E2723`), tabular card footer price + `Details` / `Track` / `Reorder` buttons (`h-11`), 4-tab bottom nav framing (`Home | Menu | Orders | Account`). | **REJECT/ADAPT:** Unbacked header `"Guest Receipt"` button (OrdersScreen already auto-merges `GuestReceiptStore` + customer DB); blanket `"• Payment Not Captured"` copy on cancelled orders; fake `"Lagos Suya Special"`, `"Margherita Classica"`, `"₦—"`; omits in-card `CONFIRMED` Cancel trigger & refund-review callouts. |
| [ay_pizza_order_details.html](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/design_references/post-purchase/ay_pizza_order_details.html) | `229` | Status + Payment header card, `64×64` item thumbnails & `grid-cols-2` Half & Half split thumbnail in itemized review, tabular pricing breakdown, `#B91C1C` primary CTA footer. | **REJECT/ADAPT:** Separate standalone route duplicating `OrderTrackingModal` Sections D–E + `OrderReceiptModal`; invented `"Applicable Charges"` row; unsupported `"Crust Slot 01"`; `"Lagos Suya Special"`; omits `Discount`, `Delivery Verification Code`, `flavors`, and customization prices; external `lh3.googleusercontent.com` URLs. |
| [ay_pizza_digital_receipt.html](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/design_references/post-purchase/ay_pizza_digital_receipt.html) | `214` | `#3E2723` receipt masthead (`AY PIZZA`, `#F59E0B` tagline, King Jaja address), tabular metadata & itemized rows, `Share` + primary PDF footer bar (`h-11`). | **REJECT/ADAPT:** Hardcoded top-right `"Paid"` pill & `"Confirmed Settlement"` (unsafe for `CANCELLED` / `REFUNDED` / `PENDING_PAYMENT`); omits **Delivery Fee** and invents **`Applicable Charges`**; drops Customer Name, Fulfilment/Address, `paymentReference`, `flavors`, `specialInstructions`, `Discount`, lifecycle timestamps; retains `"Crust Slot 01"`; web button calls `"Download PDF Receipt"` instead of reflecting OS `Share / Save PDF` sheet. |

---

## 4. Current Order Lifecycle (End-to-End Trace)

1. **Order Creation (`CheckoutModal` Stage 2 -> [order-service.ts](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/domains/order/order-service.ts#L125-L265)):** Calls `create_order_authoritative` RPC (with offline fallback in non-production). Creates a `PENDING_PAYMENT` order and returns cryptographic 256-bit `receiptToken`, persisted locally via `GuestReceiptStore.saveReceipt(...)` (`CheckoutModal.tsx:360`).
2. **Authoritative Settlement & Direct Tracking Handoff ([App.tsx](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/App.tsx#L520-L598)):**
   - Only after `paymentService.verifyPayment` (or receipt recovery confirming paid status) succeeds, `CheckoutModal` calls `onPaymentSuccess` -> `App.tsx:handlePaymentSuccess`.
   - `handlePaymentSuccess` validates `orderId`, deduplicates concurrent launches (`completedTrackingOrderIdsRef`), saves `receiptToken` via `GuestReceiptStore.saveReceipt`, double-checks `orderService.getOrderReceipt` + `isPaidOrderStatus(authRes.order.status)`, closes Checkout/Paystack modals, clears `cartStore` + pending payment context, refreshes `guestOrders` state, and opens `OrderTrackingModal` (`setSelectedOrderForTracking({ orderId, receiptToken })`).
3. **Live Order Tracking ([order-tracking-service.ts](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/domains/order/order-tracking-service.ts#L41-L262)):**
   - Initial authoritative load via `orderService.getOrderReceipt(orderId, receiptToken)` (`get_order_by_receipt` SQL RPC, which auto-recovers token from `GuestReceiptStore` or uses `auth.uid()` if token omitted), guarded by a `10s` timeout.
   - Opens Supabase Realtime channel (`postgres_changes` `UPDATE` filtered by `id=eq.${orderId}`), enforces monotonic versioning (`incomingVersion >= existingVersion`), and treats Realtime events strictly as re-fetch signals (always re-querying `getOrderReceipt`).
   - **DEF-42-05 Guest Isolation:** Checks `supabase.auth.getSession()` vs `incomingOrder.customerId`; if caller is an unauthenticated guest (no matching `auth.uid()`), tears down the Realtime channel to avoid dead RLS-suppressed subscriptions and relies cleanly on `10s` polling.
   - **Terminal Cleanup:** Upon `DELIVERED` or `CANCELLED` (note: check `REFUNDED` as terminal if reached while modal open — currently `L71, 131, 248` check `'DELIVERED' || 'CANCELLED'`), tears down timers and channels.
4. **Order History & Receipt Synchronization ([OrdersScreen.tsx](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/components/OrdersScreen.tsx#L64-L273)):**
   - Merges `GuestReceiptStore.getAllReceipts()` (up to 20 SecureStore records, fetching details for up to `10` pending entries via `getOrderReceipt`) + `orderService.getCustomerOrders(userId)` (`orders` table filtered `.eq('customer_id', customerId)` via RLS), sorted descending by timestamp.
   - Opens `OrderTrackingModal` (`Track Live`) or `OrderReceiptModal` (`View Receipt` / `View Details`), polling active open receipts every `4,000 ms` (`L244-L273`) so status/refund transitions reflect live.

---

## 5. Status and Tracking Architecture

Verified against [src/types/order.ts](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/types/order.ts#L7-L19), [order-status.ts](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/domains/order/order-status.ts#L17-L36), and [supabase/migrations/20261203000002_phase4_1_5_pickup_verification_rpc.sql](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/supabase/migrations/20261203000002_phase4_1_5_pickup_verification_rpc.sql#L567-L629):

- **All `11` Backend Order Statuses:**
  - Pre-settlement (`isPaidOrderStatus === false`): `'DRAFT'`, `'PENDING_PAYMENT'` (never eligible for customer tracking or handover PINs).
  - Post-settlement (`PAID_ACTIVE_ORDER_STATUSES`): `'PAID'`, `'CONFIRMED'`, `'ACCEPTED'`, `'PREPARING'`, `'READY_FOR_PICKUP'`, `'IN_TRANSIT'`, `'DELIVERED'`.
  - Terminal negative: `'CANCELLED'`, `'REFUNDED'`.
- **Dual-Track Journey Integrity (`OrderTrackingModal.tsx:72-180`):**
  - **Store Pickup (`PICKUP_MILESTONES`, 5 stages):** `CONFIRMED` (*Order Received*) -> `ACCEPTED` (*Order Confirmed*) -> `PREPARING` (*Baking in Stone Oven*) -> `READY_FOR_PICKUP` (*Ready for Collection*) -> `DELIVERED` (*Order Collected*). Backend explicitly forbids `IN_TRANSIT` for pickup (`transition_order_status` `L596-603`).
  - **Delivery (`DELIVERY_MILESTONES`, 6 stages):** `CONFIRMED` -> `ACCEPTED` -> `PREPARING` -> `READY_FOR_PICKUP` (*Ready for Dispatch*) -> `IN_TRANSIT` (*Out for Delivery*) -> `DELIVERED` (*Delivered*). Backend requires `READY_FOR_PICKUP -> IN_TRANSIT -> DELIVERED` (`L604-621`).
- **Authoritative Timestamp Resolution:** Driven from `orders` columns (`createdAt`, `acceptedAt`, `preparedAt`, `readyAt`, `inTransitAt`, `completedAt`) with fallback to `order.events` (`order_status_events`). **Do not invent delivery ETA countdowns or live GPS map tracking.**

---

## 6. Cancellation Rules

Verified across [OrderTrackingModal.tsx](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/components/OrderTrackingModal.tsx#L324-L326,L396-L417,L791-L824), [OrdersScreen.tsx](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/components/OrdersScreen.tsx#L517-L534,L601-L635), [OrderReceiptModal.tsx](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/components/OrderReceiptModal.tsx#L488-L497), [CancelOrderConfirmationModal.tsx](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/components/CancelOrderConfirmationModal.tsx), [order-service.ts](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/domains/order/order-service.ts#L504-L570), and [20261201000001_phase4_1_3_delivery_verification_codes.sql](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/supabase/migrations/20261201000001_phase4_1_3_delivery_verification_codes.sql#L979-L1081):

- **Strict Eligibility Rule:** Self-service cancellation is permitted **ONLY when `order.status === 'CONFIRMED'`**.
- **Ineligible States:** `ACCEPTED`, `PREPARING`, `READY_FOR_PICKUP`, `IN_TRANSIT`, `DELIVERED`, `CANCELLED`, `REFUNDED`, `DRAFT`, `PENDING_PAYMENT`. Once `ACCEPTED` or later active states begin, UI hides Cancel triggers and `OrderTrackingModal` shows `inOvenNoticeBox` (*"Self-service cancellation is closed..."*).
- **Server-Side Enforcement (`cancel_order_by_customer` RPC):**
  - Acquires `FOR UPDATE` row lock on `public.orders` to serialize race conditions if kitchen staff call `transition_order_status('ACCEPTED')` concurrently.
  - Verifies ownership via `auth.uid() = o.customer_id` OR `digest(TRIM(p_receipt_token), 'sha256') = o.receipt_token_hash`.
  - Handles idempotency (`status = 'CANCELLED'` -> returns `ALREADY_CANCELLED`).
  - Rejects any non-`CONFIRMED` status with `ORDER_ALREADY_ACCEPTED` (`"This order has already been accepted by the kitchen..."`), incrementing zero state changes.
  - On success: atomically transitions `status -> 'CANCELLED'`, sets `refund_status -> 'REFUND_REQUIRED'`, records reason, increments `version`, and revokes any active `order_delivery_codes` row (`status = 'REVOKED'`).
- **Race / Failure UX:** `handleCancelOrder` (`OrderTrackingModal.tsx:408-411`, `OrdersScreen.tsx:624-627`) catches rejection, calls `handleManualRefresh()` / `loadOrders()`, and alerts the user if kitchen accepted mid-action. *(Note: Phase 5 UI styling for `CancelOrderConfirmationModal` must keep `closeModal` safe while `isCancelling === true` and preserve `reasonsContainer` + `200`-char `Other` `TextInput`.)*

---

## 7. Handover Verification Security (4-Digit Delivery & Pickup Codes)

Audited directly across local migrations `20261201000001`, `20261203000001`, and `20261203000002` + [OrderTrackingModal.tsx](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/components/OrderTrackingModal.tsx#L307-L323,L721-L789):

- **Cryptographic Storage & Generation:**
  - `generate_numeric_delivery_code()` uses `gen_random_bytes(4)` rejection sampling (`< 4294960000`) to generate unbiased **4-digit codes (`0000`–`9999`)** rejecting trivial repeats (`^(\d)\1{3}$`), issued idempotently on verified settlement (`issue_order_delivery_code`) for both `'delivery'` and `'pickup'`.
  - Stored in `public.order_delivery_codes` with zero direct client RLS policies (`REVOKE ALL` from `PUBLIC, anon, authenticated`), storing per-order `code_salt`, salted SHA-256 `code_hash`, and `pgp_sym_encrypt` `encrypted_code` keyed via HMAC-SHA256 using `public.server_crypto_secrets`.
- **Customer Display Eligibility & Confidentiality (`get_order_by_receipt` & `get_delivery_verification_code`):**
  - Decrypted **strictly** for `is_customer_owner` (`auth.uid() = o.customer_id` OR valid `receipt_token` holder) — **explicitly denied to staff/riders (`public.is_staff_or_admin()` cannot decrypt codes via `get_order_by_receipt`)**.
  - Customer UI (`showActiveDeliveryCode`) renders the **actual 4 digits** (`PICKUP VERIFICATION CODE` / `DELIVERY VERIFICATION CODE`) **only when**: `fulfillmentType IN ('delivery', 'pickup')`, `isPaidOrderStatus(order.status) === true`, `!isCancelled && !isCompleted`, `deliveryVerificationCode` exists, and `deliveryCodeStatus` is not `'REVOKED'` or `'EXPIRED'`. Once `DELIVERED` or `deliveryCodeStatus === 'VERIFIED'`, UI swaps cleanly to `delivery-code-verified-badge` (`Handover/Collection Code Verified`).
  - **No Leakage:** Clipboard copy uses `{ android: { isSensitive: true } }`; `receipt-pdf-service.ts`, `OrderReceiptModal.tsx`, logs, error messages, and `OrdersScreen` summary cards never expose verification codes or `receiptToken`.
- **Staff / Rider Enforcement & Replay Protection (KDS/Rider Unmodified):**
  - `verify_delivery_code` requires `role = 'rider'`, `assigned_rider_id = auth.uid()`, `status = 'IN_TRANSIT'`, enforces 24h expiry, 5 failed attempts -> 15-minute lockout (`TOO_MANY_ATTEMPTS`), constant-time SHA-256 check (`constant_time_hex_equal`), atomic `ACTIVE -> VERIFIED` update (`verified_by_rider_id`), `audit_logs`, and transaction-local GUC `aypizza.delivery_code_verified_order` required by `transition_order_status` (`DELIVERY_CODE_REQUIRED`). Supports legacy active 6-digit codes alongside 4-digit codes.
  - `verify_pickup_code` requires `role IN ('counter', 'staff', 'manager', 'admin')` (denies `customer`, `rider`, `kitchen`), `fulfillment_type = 'pickup'`, `status = 'READY_FOR_PICKUP'`, primary `payment_transactions` check, 4-digit format, 5 attempts / 15-min lockout, atomic consumption (`verified_by_staff_id`), `audit_logs`, and GUC `aypizza.pickup_code_verified_order` required by `transition_order_status` (`PICKUP_CODE_REQUIRED`).
  - **KDS/Rider Compatibility:** Verified `KitchenDisplaySystem.tsx` -> `kds-service.ts` (`verify_pickup_code`) and `rider-service.ts` (`verify_delivery_code`) already rely on these RPCs; Phase 5 customer UI restyling requires **zero** Operations/KDS/Rider modifications.

---

## 8. Receipt & PDF Architecture

Verified in [GuestReceiptStore](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/domains/order/guest-receipt-store.ts), [OrderReceiptModal.tsx](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/components/OrderReceiptModal.tsx), and [receipt-pdf-service.ts](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/domains/receipt/receipt-pdf-service.ts):
- **Persistence & Recovery:** `GuestReceiptStore` uses `expo-secure-store` (Android Keystore / iOS Keychain) serialized via an async index mutex (`withIndexLock`), retains FIFO up to `20` orders, and intentionally retains cancelled/delivered receipts across app restarts and payment callback recovery.
- **Working PDF Generation Preserved:** `generateReceiptPdf` generates 100% offline HTML (`buildReceiptHtml`), prints via `Print.printToFileAsync({ html, base64: true })`, writes directly into SDK 58 scoped `new File(Paths.cache, buildUniquePdfFilename(orderNumber))`, and triggers `Sharing.shareAsync(..., { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' })`. User share-sheet dismissal returns cleanly without falling back to text; genuine PDF/sharing errors prompt the user for `buildSanitizedReceiptText` plain-text sharing.
- **Authoritative Status & Data Gaps Found (`P5-Pre-1`):**
  - `resolvePaymentConfirmation` (`receipt-pdf-service.ts:185-265`) and `OrderReceiptModal.tsx:162-184` accurately separate `PAID`, `REFUNDED`, `CANCELLED` (refund-flagged), and `PENDING_PAYMENT` states — preserve this in Stitch styling (rejecting Stitch's unconditional `Paid` badge).
  - However, **UI parity gaps exist today**:
    1. `OrderReceiptModal.tsx:359`, `buildSanitizedReceiptText:96`, and `OrderTrackingModal.tsx:1013, 1169` filter `!c.optionId.startsWith('half-')` (or omit filtering entirely in `Ordered Items`), failing to exclude `HALF_AND_HALF_OPTION_ID` (`55555555-5555-5555-5555-555555555505`).
    2. `OrderReceiptModal.tsx:345-369` omits `item.specialInstructions` (even though `receipt-pdf-service.ts:367-369` & `OrderTrackingModal.tsx:1018` render it).
    3. Neither `OrderReceiptModal.tsx`, `OrderTrackingModal.tsx`, nor `OrdersScreen.tsx` (`handleReorder`) renders/forwards `item.flavors` — and upstream `create_order_authoritative` (`rpcItems`) & `normalizeOrder` (`order-service.ts:606-622`) do not currently store/map `flavors` on `order_items` (so PDFs only get `flavors` when passed a `CartItem` or mock object containing `flavors`).

---

## 9. Phase 1–4 Regression & `P4-L3` Emoji Assessment

- **Coexistence with Phases 1–4:**
  - Use Phase 1 `Palette.*` (`canvasCream: '#FFF7E6'`, `cardWarmIvory: '#FFFBF2'`, `surfaceContainer: '#F8F0DF'`, `hairlineWarm: '#D3C3C0'`, `chocolateBrown: '#3E2723'`, `primaryRed: '#B91C1C'`, `primaryRedSoft: '#FFEDEA'`, `goldenOrange: '#F59E0B'`, `amberSoft: '#FFEEDE'`), `Typography.*` (`PlayfairDisplay-SemiBold` **without** `fontWeight` overrides), `FontFamilies.tabularVariant`, `AYIcon` (already SVG-backed via `react-native-svg`), `AYModalCloseButton`, and `HalfHalfSplitPreview` (`variant="thumb"` for itemized Order Details/Tracking thumbnails).
  - **Preserve Phase 4 `heroCardConfirmed` Integration:** `OrderTrackingModal.tsx:655-683` (`testID="confirmed-hero-card"`, `#3E2723` background on `CONFIRMED` / `PAID` switching cleanly to `heroCard` on `ACCEPTED`) is already accepted and verified by `phase4-cart-and-checkout-redesign.test.ts:771-857`. **Upgrade** the adjacent `delivery-verification-code-card`, non-`CONFIRMED` heroes, timeline, receipt preview, and support sections cleanly to match Stitch `#FFFBF2`/`#D3C3C0`/`<AYIcon>`.
- **Audit of `P4-L3` Remaining Emojis (`OrderTrackingModal.tsx`, `OrdersScreen.tsx`, `OrderReceiptModal.tsx`, `CancelOrderConfirmationModal.tsx`):**
  - **Replace with `<AYIcon>` in Phase 5 JSX:**
    - `OrderTrackingModal.tsx`: header fulfillment badge (`🛵`/`🏬`, `L551`), refresh button (`🔄`, `L593`), error notice (`⚠️`/`🔄`, `L617, 622`), refund box (`💳`, `L709`), cancel card (`⏱️`/`✕`, `L795, 808`), oven notice (`🔥`, `L816`), timeline circles (`📝`/`👨‍🍳`/`🔥`/`📦`/`🛵`/`🍕`/`🎉`, `L76-150` + `heroEmoji` `L435-535`), notification card (`🔔`, `L909, 929`), section headers (`📍`, `🏬`, `🏷️`, `🍕`, `🧾`, `📜`), Half & Half line (`🍕 Half:`, `L1166`), PDF button (`📄`, `L1272`), and support actions (`📞`, `💬`, `📋`, `L1314-1332`). *(Check `testID` / string assertions in `phase5-4-3` & `phase1-5`.)*
    - `OrdersScreen.tsx`: status badges (`L275-295`), empty icon (`🚫`/`🍕`, `L378`), browse button (`L395`), fulfillment row (`🛵`/`🏬`, `L444-445`), action buttons (`📡`/`🔄`/`🧾`/`✕`, `L493-532`).
    - `OrderReceiptModal.tsx`: status hero icon (`🚫`/`💳`/`✅`/`🍕🎉`, `L248-256`), fulfillment label (`L328-329`), Half & Half item row (`🍕 Half:`, `L355`), share/track/cancel/close buttons (`📤`/`📡`/`✕`/`🍕`, `L473-513`).
    - `CancelOrderConfirmationModal.tsx`: title (`🚫`), warning (`⚠️`), error (`⚠️`), `Keep Order 🍕` (`L69, 84, 95, 146`).
  - **Keep Carefully Compatibility-Checked (Do Not Blindly Strip Without Coordinating Tests):**
    - `OrdersScreen.tsx:300, 302, 467-468`: `'Refund Processing — Manager Review in Progress ⏳'` and `'Refund Confirmed ✅'` are directly asserted by `phase1-5-order-tracking-history-account.test.ts:111-112`.
    - `OrderReceiptModal.tsx:111, 174-183` (`buildSanitizedReceiptText` & default `paymentStatus` strings): `'Verified Paid via Paystack ✅'` / `'Payment Pending ⏳'` are asserted by `phase5-5-receipts-account-and-support.test.ts:88, 157-160`.
- **Sub-`44dp` Touch Targets Identified for Phase 5 Remediation (`OrderTrackingModal.tsx` & `CancelOrderConfirmationModal.tsx`):**
  - `OrderTrackingModal.tsx`: `headerActionBtn` (`38×38`, `L1448`), `cancelActionBtn` (`minHeight: 40`, `L1666`), `receiptToggleBtn` (`minHeight: 40`, `L2195`), `deliveryCodeCopyBtn` (`minHeight: 38`, `L2419`) lack `hitSlop` to reach `44dp`.
  - `CancelOrderConfirmationModal.tsx`: `reasonPill` (`paddingVertical: 8`, `L270`) lacks `minHeight: 44` / `hitSlop`.
- **Cross-Cutting UI Boundary (`BottomTabBar.tsx`):**
  - [BottomTabBar.tsx](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/components/BottomTabBar.tsx) currently uses `Palette.cardWhite`, `Palette.borderSubtle`, and emojis (`🍕`, `📖`, `🧾`, `👤`). Because it is global across Home, Menu, Orders, and Account, updating it to Stitch `#FFFBF2` + `#D3C3C0` + `AYIcon` (or deferring to Phase 6) requires an explicit owner scope decision (Section 15).
- **Physical-Device QA Condition:** Carried from Phases 1–4 (`Redmi 13C 360dp` Android 13/HyperOS + iPhone safe-area viewports). Code tests alone do not verify font scaling (`1.0x`/`1.2x`/`1.3x`), soft-keyboard behavior, Playfair glyph crispness, or live PDF share-sheet / Realtime handover flows.

---

## 10. Component-by-Component Implementation Mapping

| Stitch Surface | Target RN File | Action | Data / Backend Source | Business & Security Rules / Risks |
|---|---|---|---|---|
| **Order History** | [OrdersScreen.tsx](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/components/OrdersScreen.tsx) | Adapt in-place | `GuestReceiptStore.getAllReceipts()` + `orderService.getCustomerOrders(userId)` + `getOrderReceipt()` | Keep unified guest+auth load; preserve `'active' | 'completed' | 'cancelled'` keys (add `'all'` only if approved); preserve `order?.status === 'CONFIRMED'` cancel CTA & refund-review callouts; keep `minHeight: 44` (`>= 4` times); replace `handleReorder` unit calculation safety reliance; remove Stitch `"Guest Receipt"` button & `"Payment Not Captured"` blanket label. |
| **Live Tracking & Order Details** | [OrderTrackingModal.tsx](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/components/OrderTrackingModal.tsx) | Adapt in-place *(unified tracking + details + expandable receipt)* | `OrderTrackingService.startTracking` (`get_order_by_receipt` + owner Realtime + `10s` guest polling) | Preserve Phase 4 `heroCardConfirmed` (`CONFIRMED`/`PAID` `#3E2723`), visible readable 4-digit PIN + `isSensitive` Copy (swap to verified badge on `VERIFIED`/`DELIVERED`), 5-stage Pickup vs 6-stage Delivery timelines, `CONFIRMED`-only cancellation, `inOvenNoticeBox`, `HalfHalfSplitPreview` (`thumb`) in Ordered Items + `HALF_AND_HALF_OPTION_ID` filtering, `<AYIcon>` replacements, `>= 44dp` targets (`headerActionBtn`, `cancelActionBtn`, `receiptToggleBtn`, `deliveryCodeCopyBtn`), and `Brand` support links. |
| **Cancellation Sheet** | [CancelOrderConfirmationModal.tsx](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/components/CancelOrderConfirmationModal.tsx) | Adapt in-place | Calls parent `cancelOrderByCustomer(orderId, receiptToken, reason)` | Preserve 5 reasons + 200-char custom input, Paystack refund warning copy, `KeyboardAvoidingView` + `insets.bottom`, `<AYIcon>` replacements, and `minHeight: 44` / `hitSlop` on `reasonPill`. |
| **Digital & PDF Receipt** | [OrderReceiptModal.tsx](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/components/OrderReceiptModal.tsx) + [receipt-pdf-service.ts](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/domains/receipt/receipt-pdf-service.ts) | Adapt `OrderReceiptModal` UI; **keep PDF service & `buildSanitizedReceiptText` intact** | `OrderReceiptModalProps` (from `OrdersScreen` / `OrderTrackingModal`) -> `shareReceipt()` (`expo-print` `base64` + `Paths.cache` + `expo-sharing`) | Adopt `#3E2723` masthead + `#FFFBF2`/`#D3C3C0` breakdown + dynamic status badge (`PAID`/`REFUNDED`/`CANCELLED`/`PENDING`), remove `"Crust Slot 01"` & `"Applicable Charges"`, filter `HALF_AND_HALF_OPTION_ID`, render `specialInstructions` & `flavors` when present, keep `minHeight: 48` on `primaryBtn`/`secondaryBtn`, preserve `receipt-share-btn` + `"Share / Save PDF"` clarity, and never expose `receiptToken`. *(Check `Colors.warmCream` / `phase1-5` string assertions.)* |
| **Bottom Nav (Cross-Tab)** | [BottomTabBar.tsx](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/components/BottomTabBar.tsx) | Conditional *(pending owner decision)* | `activeTab`, `activeOrdersCount` from `App.tsx` | Affects Home, Menu, Orders, and Account simultaneously; keep `insets.bottom` & `>= 48dp` tabs. |

---

## 11. Data, Business-Rule & Security Preservation Requirements

1. **No New Order Statuses or Timelines:** Strictly preserve the `11` backend `OrderStatus` values, 5 Pickup stages, and 6 Delivery stages (`PICKUP_MILESTONES` / `DELIVERY_MILESTONES`). Never show `IN_TRANSIT` for pickup; never fabricate courier maps or countdown ETAs.
2. **Confidentiality & Credential Protection:** `receiptToken` (`GuestReceiptStore`) must never appear in UI, share text, logs, or PDFs. Active 4-digit handover PINs must decrypt strictly via `get_order_by_receipt` / `get_delivery_verification_code` for authorized owners/token-holders, copy with `{ android: { isSensitive: true } }`, and hide cleanly on `CANCELLED` / `REFUNDED` / `EXPIRED` / `REVOKED` / `VERIFIED` / `DELIVERED`.
3. **Strict `CONFIRMED`-Only Self-Service Cancellation:** Hide all Cancel triggers once `status !== 'CONFIRMED'` (`ACCEPTED` or later), preserve `cancel_order_by_customer` race protection, and display accurate `refundStatus` feedback (`REFUND_REQUIRED` / `REFUND_PENDING` -> `REFUNDED`).
4. **Offline PDF Receipt Fidelity:** Keep `expo-print` (`base64: true`) -> `File(Paths.cache, ...)` -> `expo-sharing` and plain-text error-only fallback untouched.
5. **No Backend / Operations Edits:** Zero edits to `supabase/` migrations, Edge Functions, `KitchenDisplaySystem.tsx`, `Rider` workflows, `kds-service.ts`, or `rider-service.ts`.

---

## 12. Risks and Dependencies

- **High — Raw-Source / Style Test Brittleness (`P5-Pre-2`):**
  - `phase1-5-order-tracking-history-account.test.ts` checks `OrdersScreen.tsx` (`Palette.cardWhite`, exact refund strings `'Refund Processing — Manager Review in Progress ⏳'` / `'Refund Confirmed ✅'`, `>= 4` `minHeight: 44`), `OrderTrackingModal.tsx` (`supportCallBtn`, `supportWhatsAppBtn`, `shareOrderBtn`), and `OrderReceiptModal.tsx` (`Colors.warmCream`, `Colors.primaryRed`, `Colors.charcoal`, `#FFFFFF`).
  - `phase5-4-3-steps2-and-3-tracking.test.ts:250-266` asserts verbatim stylesheet text inside `OrderTrackingModal.tsx` (`card: { backgroundColor: '#FFFFFF'...`, `headerActionBtn: { width: 38, height: 38, borderRadius: 19,`, `summaryLabel`, `totalVal`, `itemPrice`) plus exact `'Confirmed'`, `'Order Received'`, `'Ready for Collection'`, `'Out for Delivery'` labels.
  - `phase5-5-receipts-account-and-support.test.ts` asserts `buildSanitizedReceiptText` strings with `'Verified Paid via Paystack ✅'` and `'Payment Pending ⏳'`.
  - Any Phase 5 style/emoji updates in these files require coordinated test updates (only updating visual tokens/emojis while keeping behavioral & security assertions 100% intact) OR preserving tested constants additively.
- **Medium — Milkshake / Ice Cream `flavors` Upstream Schema Gap & `handleReorder` Parity (`P5-Pre-1`):** `CartItem.flavors` is not sent by `createAuthoritativeOrder` (`rpcItems`) or mapped by `normalizeOrder`, so persisted DB orders do not carry `flavors` back into `OrderTrackingModal`, `OrderReceiptModal`, PDFs, or `handleReorder` (while offline/mock objects with `flavors` work only if the UI renders `item.flavors` cleanly). Also `handleReorder` relies on `cartStore.normalizeCartItem` to recompute topping prices and currently skips unavailable products cleanly without copying `item.flavors`.
- **Low — `OrderTrackingService` `REFUNDED` Terminal Stop:** `order-tracking-service.ts` lines 71, 131, and 248 stop polling on `DELIVERED` or `CANCELLED`; `REFUNDED` transition while tracking is open would continue 10s polling until closed unless treated cleanly (minor / existing behavior).

---

## 13. Test and Validation Baseline (Executed Read-Only)

| Validation Gate | Command | Observed Result |
|---|---|---|
| **Focused Post-Purchase, Verification, Cancellation & Receipt Jest Suites** | `npx jest phase1-5-order-tracking-history-account phase4-1-1-direct-tracking-and-receipt phase4-1-1-1-pdf-receipt-sharing phase4-1-3-payment-tracking-and-delivery-verification phase4-1-4-unified-verification-codes phase4-1-5-pickup-verification phase4-2-tracking-and-notifications phase5-4-2-cart-and-tracking phase5-4-3-steps2-and-3-tracking phase5-5-receipts-account-and-support phase5-5-customer-order-cancellation phase6-0-3-cancellation-and-notification-fixes phase6-0-5-1-cancellation-eligibility-alignment phase6-0-5-4-cancellation-persistence phase4-cart-and-checkout-redesign --runInBand --silent` | **PASS** — `15 passed, 15 total` suites; `234 passed, 234 total` tests; `0` failures; `0` skipped (`14.83 s`, exit code `0`). |
| **TypeScript Typecheck** | `npx tsc --noEmit` | **PASS** — Exit code `0`, `0` errors. |
| **Expo ESLint** | `npx expo lint` | **PASS** — Exit code `0`, `0` errors, `73` pre-existing warnings (`0` errors / `0` warnings in post-purchase UI components). |
| **Expo Native Fingerprint** | `npx --yes @expo/fingerprint fingerprint:generate` | **`bebe18e4127faf07b65e3531eabf64e33fd93348`** *(verified in audit baseline; zero native changes).* |

---

## 14. Recommended Implementation Sequence

1. **Step 1 — `OrdersScreen.tsx`:** Apply Stitch `#FFFBF2` / `#D3C3C0` / `#3E2723` active borders, underline status tabs (keeping `'active'`, `'completed'`, `'cancelled'` states), Playfair screen header, tabular totals, `<AYIcon>` replacements for badges/buttons/empty state, and `minHeight >= 44dp` while keeping `CONFIRMED`-only Cancel CTA, refund-review text compatibility, and `GuestReceiptStore` + RLS merge.
2. **Step 2 — `OrderTrackingModal.tsx` (Unified Tracking + Itemized Details + Expandable Receipt):** Preserve `heroCardConfirmed` (`CONFIRMED`/`PAID`); restyle non-`CONFIRMED` heroes, readable 4-digit PIN card (`showActiveDeliveryCode` / `showVerifiedDeliveryBadge`), dual-track `PICKUP_MILESTONES` (5) / `DELIVERY_MILESTONES` (6) timeline, delivery/pickup info, Half & Half thumbnails (`HalfHalfSplitPreview variant="thumb"`) + `HALF_AND_HALF_OPTION_ID` filter + optional `item.flavors` rendering, support actions, and expandable receipt to `#FFFBF2` / `#D3C3C0` / `<AYIcon>`, elevating `headerActionBtn`, `cancelActionBtn`, `receiptToggleBtn`, and `deliveryCodeCopyBtn` to `>= 44dp` effective hit targets.
3. **Step 3 — `CancelOrderConfirmationModal.tsx`:** Restyle to Stitch `#FFF7E6`/`#FFFBF2`/`#D3C3C0`, `<AYIcon>`, and `>= 44dp` reason pills while keeping all reasons, refund callout, and `KeyboardAvoidingView`.
4. **Step 4 — `OrderReceiptModal.tsx`:** Restyle to Stitch `#3E2723` masthead, `#FFFBF2`/`#D3C3C0` breakdown, dynamic status pill (`PAID`/`REFUNDED`/`CANCELLED`/`PENDING`), `HALF_AND_HALF_OPTION_ID` filtering, `specialInstructions` & optional `flavors` rows, `<AYIcon>`, tabular amounts, and `>= 48dp` Share/Save PDF + Done/Track/Cancel actions while keeping `receipt-pdf-service.ts` and `buildSanitizedReceiptText` contracts intact.
5. **Step 5 — Coordinated Regression & New Phase 5 Tests:** Add a dedicated `phase5-post-purchase-redesign.test.ts` mounted test suite covering `OrdersScreen`, `OrderTrackingModal` (Pickup 5 vs Delivery 6, 4-digit PIN visibility, `CONFIRMED`-only cancel), `OrderReceiptModal` (`HALF_AND_HALF_OPTION_ID` exclusion, dynamic statuses, PDF sharing), and `CancelOrderConfirmationModal`; run full Jest, `tsc`, `expo lint`, and fingerprint checks.

---

## 15. Explicit Owner Decisions Required Before Phase 5 Authorization

1. **Navigation Consolidation (Unified Modals vs Extra Details Route + `"Guest Receipt"` Header Button):** Approve integrating Stitch's `Order Details` visual design directly into `OrderTrackingModal` (Sections D–E) and `OrderReceiptModal` (preserving AY Pizza's streamlined 2-modal flow), and approve **removing** Stitch's unbacked `"Guest Receipt"` header button on `OrdersScreen` since guest receipts already load automatically from `GuestReceiptStore`.
2. **History Filter Tabs (`All` vs `Active | Completed | Cancelled`):** Confirm whether to add Stitch's `All` tab to `OrdersScreen` alongside `Active | Completed | Cancelled` (with `Active` default or `All` default), preserving `'active'`, `'completed'`, `'cancelled'` internal filter keys.
3. **Coordinated Updates to Legacy Brittle Snapshot/String Tests (`phase1-5`, `phase5-4-3`, `phase5-5`):** Approve updating purely visual/emoji/stylesheet-string assertions in `phase1-5-order-tracking-history-account.test.ts`, `phase5-4-3-steps2-and-3-tracking.test.ts` (e.g., `#FFFFFF` -> `#FFFBF2`, `38` -> `44` hit targets, `<AYIcon>` replacing emojis), and `phase5-5-receipts-account-and-support.test.ts` (if `buildSanitizedReceiptText` emojis change), with **zero** behavioral/security/pricing relaxation.
4. **Cross-Tab `BottomTabBar.tsx` Scope Boundary:** Decide whether [BottomTabBar.tsx](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/components/BottomTabBar.tsx) (shared across Home/Menu/Orders/Account) should be restyled cleanly (`#FFFBF2`, `#D3C3C0`, `<AYIcon>`) during Phase 5 or kept scoped to Phase 6 alongside Account/Navigation polish.
5. **Dessert `flavors` DB Persistence (`order_items` / `create_order_authoritative`):** Confirm keeping backend/database schema unchanged during Phase 5 (UI will render `item.flavors` defensively whenever present on an `OrderItem` / receipt payload, while DB persistence of dessert `flavors` would require a separate authorized backend migration).

---

## 16. Final Verdict

**Verdict: `READY WITH CONDITIONS`**

Phase 5 is technically sound and ready to implement once the owner resolves Decisions #1–#5 above, subject to:
1. Strict preservation of the `11`-status state machine, dual-track Pickup (`5`) vs Delivery (`6`) milestones, `CONFIRMED`-only self-service cancellation, readable 4-digit PIN rules, `GuestReceiptStore` + `receiptToken` confidentiality, offline `expo-print` PDF sharing, and zero Operations/KDS/Rider/backend modifications.
2. Coordinated updates to legacy structural tests where Stitch styling legitimately changes `#FFFFFF`/`width: 38`/emoji literals while retaining all behavioral and security checks.
3. Joint physical-device QA verification (**Xiaomi Redmi 13C `360dp` Android 13/HyperOS** + iPhone safe-area viewports) covering live Realtime/guest polling tracking, 4-digit PIN readability & copy, cancellation lock at `ACCEPTED`, and PDF share sheet export.
