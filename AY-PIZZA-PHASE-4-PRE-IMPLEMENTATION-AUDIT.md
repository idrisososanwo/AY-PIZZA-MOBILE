# AY PIZZA — PHASE 4 CART & CHECKOUT PRE-IMPLEMENTATION AUDIT

**Audit Verdict:** **`READY WITH CONDITIONS`**  
**Audit Mode:** Strictly Read-Only Pre-Implementation Audit (`0` source, test, config, dependency, migration, Edge Function, or Git mutations)  
**Repository:** `C:\Users\Ososanwo Idris\Documents\AY PIZZA MOBILE`  
**Git Branch (Unchanged):** `checkpoint/phase-4-2-3-1`  
**Baseline Commit (Unchanged):** `69aa77ef54ab29d1087381cf8ee00e2ac29080c6`  
**Expo Fingerprint (Unchanged):** `bebe18e4127faf07b65e3531eabf64e33fd93348`  
**Audit Date:** 2026-12-05

---

## 1. Baseline & Scope Verification

Verified directly in the active workspace prior to report generation:

- **Working Directory:** `C:\Users\Ososanwo Idris\Documents\AY PIZZA MOBILE`
- **Active Git Branch & HEAD:** `checkpoint/phase-4-2-3-1` at `69aa77ef54ab29d1087381cf8ee00e2ac29080c6`
- **Expo Runtime Fingerprint:** `bebe18e4127faf07b65e3531eabf64e33fd93348` (unchanged across Phases 1–3)
- **Git Working Tree Before Audit Report Creation:** Matches the completed Phase 1–3 implementation state (25 tracked modified files `M` across `App.tsx`, `jest.config.js`, `jest.setup.js`, `package.json`, `package-lock.json`, `src/theme/tokens.ts`, `src/components/*`, `src/domains/cart/*`, `src/domains/customizer/*`, `src/__tests__/*`; untracked `assets/fonts/`, `design_references/`, `src/components/ui/*`, `src/components/common/HalfHalfSplitPreview.tsx`, `src/__tests__/phase1–3` redesign suites, `.vscode/settings.json`, and existing helper scripts). Zero Phase 4 edits have begun.
- **Completed Predecessor Gates:**
  - Phase 1 Design Foundation + M1 `cart-store.ts` Legacy Half & Half Hydration Hardening (accepted).
  - Phase 2 Menu, Search & Category Browsing + P2-M1/P2-M2 Remediation (accepted).
  - Phase 3 Product Details & Customisation Redesign ([AY-PIZZA-PHASE-3-INDEPENDENT-ACCEPTANCE-REPORT.md](file:///C:/Users/Ososanwo%20Idris/.gemini/antigravity/brain/723193bd-dfb5-4f4b-8a28-2c866edd4ad2/AY-PIZZA-PHASE-3-INDEPENDENT-ACCEPTANCE-REPORT.md) — `ACCEPTED WITH CONDITIONS`: `106/106` Jest suites / `1,650` tests, `0` TS errors, `0` ESLint errors, pending physical `360dp` device QA).
- **Phase 4 Authorized Scope Boundary:** [CartView.tsx](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/components/CartView.tsx), [CheckoutModal.tsx](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/components/CheckoutModal.tsx), [LandmarkPickerModal.tsx](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/components/LandmarkPickerModal.tsx), Phase 4 Paystack handoff / recovery UI inside `CheckoutModal` Stage 3 and [PaystackWebViewModal.tsx](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/components/PaystackWebViewModal.tsx) (plus optional Paystack Confirmation hero synchronization with Phase 5/Post-Purchase). Operations/KDS/Rider, Splash Screen, Supabase Edge Functions, and database migrations remain **strictly out of scope for code edits**.

---

## 2. Executive Summary & Verdict

Phase 4 has clean architectural foundations thanks to Phase 1 tokens (`Palette.*`, `FontFamilies.displaySemiBold`, `Typography`, `AYIcon`, `AYHeaderBar`, `AYStatusBanner`) and Phase 3's [HalfHalfSplitPreview.tsx](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/components/common/HalfHalfSplitPreview.tsx) (which already ships a `thumb` 64×64 dual-half variant for Cart/Checkout).

However, **none of the five Stitch Cart & Checkout HTML references can be ported literally**:
1. Stitch **reintroduces payment-bypass & unsupported-charge defects**: `ay_pizza_payment_method.html` links `"Pay with Paystack"` directly to `CheckoutConfirmation.html`, adds non-functional exclusive `Card | Bank Transfer | USSD` channel radios (not supported by `paystack-init`), and renders dev-only `Select / Loading / Pending / Failed / Cancelled` state tabs; `ay_pizza_cart.html` and `ay_pizza_checkout.html` invent `"Applicable Charges"` and `"Other Applicable Charges"` rows that do not exist in AY Pizza's `subtotal + deliveryFee = total` model.
2. Stitch **strips mandatory live capabilities**: removes item `Edit` / `Remove` / `Clear All`, removes empty-cart suggestions, removes `PriceChangeNotice` and checkout blocker guidance, removes the **19-landmark** picker / optional GPS assist / required room/hostel field, replaces live profile pre-fill with a broken `Guest | Account` tab switcher, hides Size/Toppings/Flavors/Half&Half secondary flavor in Checkout summary, and splinters AY Pizza's streamlined single-sheet Checkout (`phase5-2-streamlined-checkout.test.ts`) into four separate browser pages (`Cart -> Fulfilment -> Checkout -> Payment -> Confirmation`).
3. **Critical regression hazard:** Seven existing Jest test suites assert exact strings and `testID`s on `CartView.tsx` and `CheckoutModal.tsx` via `fs.readFileSync(...)` and React element traversal (e.g., `empty-cart-duplicate-cta.test.ts`, `phase1-4`, `phase5-1`, `phase5-2`, `phase5-3`, `phase5-4-3`, `phase5-5`).

**Verdict: `READY WITH CONDITIONS`** — safe to implement Phase 4 in-place over `CartView.tsx`, `CheckoutModal.tsx`, and `LandmarkPickerModal.tsx` once the owner approves the 5 adaptation decisions in Section 13, fixes 2 existing minor item-display/filter defects noted in Sections 5 & 7, and preserves all server-authoritative Paystack and test invariants.

---

## 3. Audit of All Five Stitch Cart & Checkout HTML References

Inspected directly in [design_references/cart-checkout/](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/design_references/cart-checkout/):

| Stitch Reference | Visual Elements to Adopt | Non-Compatible / Prohibited Elements to Reject or Adapt |
|---|---|---|
| [ay_pizza_cart.html](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/design_references/cart-checkout/ay_pizza_cart.html) (`273` lines) | Warm `#FFF7E6` canvas, `#FFFBF2` item/summary cards, `#D3C3C0` hairlines, 2-pane `64×64` Half & Half thumbnail (`HalfHalfSplitPreview` `thumb` variant), Playfair headings + tabular Naira totals, clean empty card framing. | **REJECT:** Dev `"Empty View"` header toggle (`L121`), invented `"Crust Slot 01"`, `"Lagos Suya Special"`, `"₦—"` placeholders, invented `"Applicable Charges: Calculated at checkout"` (`L216`), `28×28` steppers (`w-7 h-7` < `44dp`), unconditional top back button on empty cart (violates `empty-cart-duplicate-cta.test.ts`), missing `Edit`/`Clear All`/`PriceChangeNotice`/`useSafeAreaInsets().bottom`. |
| [ay_pizza_fulfilment_selection.html](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/design_references/cart-checkout/ay_pizza_fulfilment_selection.html) (`227` lines) | `#3E2723` active / `#FFFBF2` inactive Delivery vs Pickup cards (`#F59E0B` active badge), clean Saved Address card framing, crisp King Jaja pickup location card. | **REJECT:** Standalone `"Step 1 of 3"` route stripping fulfilment from Cart/Checkout, placeholder `"Saved Address Slot"` without **19-landmark** selector / optional **GPS Assist** / required **Room/Hostel** field, fake `"Pickup Instructions"` textarea (`L184` has no backend field). |
| [ay_pizza_checkout.html](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/design_references/cart-checkout/ay_pizza_checkout.html) (`262` lines) | Clear card hierarchy for Contact Info, Fulfilment Summary, Itemized Review, Pricing Card, and Order Note (`#FFFBF2` / `#D3C3C0`). | **REJECT:** `"Step 2 of 3"` page split, manual `"Guest \| Account"` switcher + read-only verified contact lock (`L131-164`), compact `1x <name>` rows hiding Size / Toppings / Flavors / Half & Half secondary flavor / item instructions, invented **`"Other Applicable Charges"`** (`L212`), direct href to `CheckoutPayment.html`. |
| [ay_pizza_payment_method.html](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/design_references/cart-checkout/ay_pizza_payment_method.html) (`302` lines) | Editorial styling for the 5 payment states: Ready, **Connecting (`pay-loading`)**, **Awaiting Confirmation (`pay-pending`, `#FFEEDE`)**, **Unsuccessful (`pay-failed`, `#FFEDEA`)**, **Cancelled (`pay-cancelled`, `#FFFBF2`)**, plus the **External Authorisation Notice** card (`verified_user` icon, `L191-199`). | **CRITICAL REJECT:** Direct `<a>` from `"Pay with Paystack"` (`L274`) straight to `CheckoutConfirmation.html` (security bypass), interactive `aria-checked` channel radios (`Card \| Transfer \| USSD`) claiming per-channel Paystack pre-selection (`paystack-init` does not pass `channels`), dev 5-state switcher bar (`L128-144`), missing `insets.bottom`, missing manual `"I Have Paid — Check Payment Status"`, missing non-production QA simulation box. |
| [ay_pizza_order_confirmation.html](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/design_references/cart-checkout/ay_pizza_order_confirmation.html) (`201` lines) | **CONFIRMED Hero Banner** (`#3E2723` dark card, `#B91C1C` check badge, `#F59E0B` `"Paystack Settlement Confirmed"` kicker & tabular `Order Reference` row, `L130-148`), clean Fulfilment card & Order Summary card. | **ADAPT, DO NOT ADD AS INTERMEDIATE DEAD-END MODAL:** Live `App.tsx` `handlePaymentSuccess` transitions directly into `OrderTrackingModal`. Apply the `#3E2723` Hero confirmation visual design either as an optional concise confirmation view inside `OrderTrackingModal` (Phase 5/Post-Purchase) or keep `handlePaymentSuccess -> OrderTrackingModal` contract unchanged (Section 13 Decision 4). |

---

## 4. Existing Architecture & End-to-End Customer Flow

Verified in [App.tsx](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/App.tsx#L506-L710), [CartView.tsx](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/components/CartView.tsx#L1-L700), [CheckoutModal.tsx](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/components/CheckoutModal.tsx#L95-L1695), and [cart-store.ts](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/domains/cart/cart-store.ts#L1-L896):

1. **Cart Entry & Editing (`isCartOpen` in `App.tsx`):**
   - `CartView` renders in 4 sections: `1. Your Order` (`cart-items-card`), `2. Fulfilment Method` (`cart-fulfillment-card`), `3. Cost Breakdown` (`cart-cost-card` + `cart-readiness-card`), and `cart-persistent-footer` outside `ScrollView`.
   - `Edit` opens `CustomizerModal` via `App.tsx` `handleEditCartItem`; `Remove` / `Clear All` call `cartStore`; Checkout button (`cart-checkout-cta`) opens `CheckoutModal` via `onProceedToCheckout`.
2. **Streamlined Single-Sheet Checkout (`CheckoutModal.tsx`):**
   - `checkoutStep` toggles between `1 | 2` (unified review & details sheet rendering both `checkout-stage-1` and `checkout-stage-2` inline) and `3` (`checkout-stage-3` Paystack settlement).
   - Stage 1–2 captures/pre-fills editable **Contact Info**, syncs **Delivery/Pickup + 19 Landmarks + GPS Assist + Saved Addresses + Room/Address + Delivery Notes**, reviews items and subtotal/fee/total, calls `orderService.createAuthoritativeOrder(cartState, customerDetails)`, stores `receiptToken` in `GuestReceiptStore` (`SecureStore`), sets `createdOrderParams`, advances to `checkoutStep = 3`, and invokes `initializePaymentSession(params)` (`paystack-init`).
3. **Paystack Settlement & Recovery:**
   - Primary checkout renders inside [PaystackWebViewModal.tsx](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/components/PaystackWebViewModal.tsx), with explicit `"Open in Browser"` fallback gated by `prepareExternalBrowserPaymentHandoff`.
   - Verification converges through four coordinated triggers (`onCallbackDetected` on `aypizza://payment-callback`, `AppState` foreground return with `APPSTATE_VERIFY_COOLDOWN_MS`, deep-link listener in `App.tsx:626-710` for cold start, and tiered background DB + Paystack polling `4s -> 10s` via `getNextSettlementPollDelayMs`) into `paymentService.verifyPayment(...)` and `handlePaymentSuccess(...)`.
4. **Confirmed Handoff (`App.tsx:520-598`):**
   - `handlePaymentSuccess` re-confirms `isPaidOrderStatus` via `orderService.getOrderReceipt(result.orderId, activeReceiptToken)` before clearing `pendingPaymentContext`, clearing the cart, closing Cart/Checkout, and opening `OrderTrackingModal` once per `orderId`.

---

## 5. Cart Screen, Empty State & Half & Half Integrity

- **Half & Half Storage & Display Protection (Verified Intact):**
  - `cart-store.ts` `normalizeCartItem()` (`L196-312`) runs across `loadFromStorage`, `addItem`, and `updateItem`, using `isHalfCustomizationEntry()` and `sanitizeCustomizations()` to prevent Phase 1 M1 offline double-charging across `HALF_AND_HALF_OPTION_ID` (`55555555-5555-5555-5555-555555555505`) and `'half-and-half-surcharge'`.
  - `CartView.tsx:343-348` already filters both `HALF_AND_HALF_OPTION_ID` and `'half-and-half'` out of raw extra-topping bullets. **Keep intact.**
  - Visual upgrade ready: `HalfHalfSplitPreview` (`variant="thumb"`, `64×64`) is already built in [HalfHalfSplitPreview.tsx](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/components/common/HalfHalfSplitPreview.tsx) for Cart items when `item.halfSecondaryFlavor` is set.
- **Single-CTA Empty Cart Rule (`empty-cart-duplicate-cta.test.ts`):**
  - `CartView.tsx:152` gates `navHeader` (`testID="cart-back-to-menu-btn"`) strictly inside `{hasItems && (...)}` so an empty cart has **only one** menu CTA (`testID="empty-cart-explore-btn"`) plus `testID="empty-cart-suggestions"`.
  - Restyling `CartView` header to `AYHeaderBar` / Stitch header must **NOT** render `cart-back-to-menu-btn` when `hasItems === false` (Decision 2).
- **Unavailable Items, Stale Banners & Price Notices (`CartView.tsx:167-213`):**
  - Preserve `staleBanner` (network offline), `priceChangeBanner` (`Accept Updated Prices`), `unavailable` blockers (`isStale` / discontinued `requiresCorrection`), `cart-readiness-card`, and `checkout-blocker-guidance`.

---

## 6. Delivery Landmarks, GPS Assist & Saved Addresses

Verified across [delivery-pricing-engine.ts](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/domains/delivery/delivery-pricing-engine.ts), [LandmarkPickerModal.tsx](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/components/LandmarkPickerModal.tsx), and [SavedAddressesModal.tsx](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/components/SavedAddressesModal.tsx):

- **19 Verified UNILAG & Lagos Mainland Landmarks (`PROVISIONAL_LANDMARKS`, `₦500`–`₦4,000`):** Synchronized at runtime from `public.delivery_landmarks` in both `CheckoutModal` (`L184`) and `SavedAddressesModal` (`L71`), falling back safely offline. Stitch has no landmark tariff table — AY Pizza's database-driven landmarks remain the sole source of truth.
- **5 Landmark Filter Zones (`LANDMARK_CATEGORIES`, `LandmarkPickerModal.tsx:26-32`):** Required by `phase5-5-checkout-and-payment.test.ts:165-174`. Must stay intact (UI styling only may be harmonized to Stitch `#FFF7E6`/`#FFFBF2`/`#3E2723`/`#B91C1C`/`#D3C3C0`).
- **Optional Non-Blocking GPS Assist:** Both `CheckoutModal.tsx:212-250` (`btn-gps-assist`) and `LandmarkPickerModal.tsx:68-102` guard async GPS calls with request-ID cancellation tokens (`gpsRequestIdRef` / `activeRequestId`) and fall back cleanly to manual selection without blocking checkout.
- **King Jaja Pickup (`₦0`):** Sets `deliveryFee = 0` (`pickup` tariff strictly `₦0`, `~15 mins`, stand address `"Opposite King Jaja Hall, University of Lagos, Akoka, Lagos"`).
- **Saved Addresses Dual Persistence:** Authenticated users load/save via RLS `customer_addresses`; guests load/save via AsyncStorage `@aypizza_guest_addresses` (`GUEST_ADDRESSES_STORAGE_KEY`). Do not add Checkout's full Saved Address CRUD inside Stitch's inline card; keep launching `SavedAddressesModal`.

---

## 7. Authoritative Checkout, Discrepancy Handling & Idempotency Contracts

Verified in [CheckoutModal.tsx](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/components/CheckoutModal.tsx#L324-L485), [order-service.ts](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/domains/order/order-service.ts), and [20261107000001_phase6_0_operational_backend_safeguards.sql](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/supabase/migrations/20261107000001_phase6_0_operational_backend_safeguards.sql#L710-L1052):

1. **Duplicate Order Prevention (`createdOrderParams` + `idempotency_key`):**
   - When returning from Stage 3 (`btn-back-to-review` / `btn-back-to-details`) and re-tapping Checkout CTA, `handleCreateOrderAndProceedToPayment()` reuses `createdOrderParams` and skips duplicate RPC order creation (`L332-338`).
   - Backend `create_order_authoritative` enforces non-empty `p_idempotency_key` (`L756-779`), operational store open check (`check_store_operational_status`), live product/size/customization availability, dynamic server-side Half & Half pricing (`₦1,000` Regular/Standard, `₦1,500` Large/Queen/King), and integer kobo calculation (`ROUND(v_total * 100)::BIGINT`).
2. **Authoritative Price Discrepancy Flow:**
   - Client estimate mismatch triggers `AuthoritativePriceDiscrepancyError`, rendering `testID="discrepancy-card"` while hiding `testID="btn-proceed-to-payment"`.
   - Customer must explicitly choose `btn-accept-price-update` (`handleAcceptPriceDiscrepancy`) or `btn-reject-price-update` (`handleRejectPriceDiscrepancy`).
   - All existing strings, IDs, itemized deltas (`clientDeliveryFee -> serverDeliveryFee`, `clientSubtotal -> serverSubtotal`), and behaviors must remain intact.
3. **Existing `CheckoutModal.tsx` Stage 2 Item Display Bugs Discovered During Audit (Fix in Phase 4):**
   - **Bug P4-Pre-1 (`Low` — Missing Dessert Flavors in Stage 2):** At [CheckoutModal.tsx:1323-1371](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/components/CheckoutModal.tsx#L1323-L1371), `cartState.items.map(...)` renders `sizeName`, `halfSecondaryFlavor`, `customizations`, and `specialInstructions`, **but never renders `item.flavors`** (whereas `CartView.tsx:336-340` renders `Flavors: ...`). Milkshake/Ice Cream customers lose flavor confirmation in Stage 2!
   - **Bug P4-Pre-2 (`Low` — Half & Half UUID Filter Gap & Split Thumbnail):** `CheckoutModal.tsx:1355` filters `!c.optionId.startsWith('half-')` without filtering `c.optionId === HALF_AND_HALF_OPTION_ID` (`55555555-...-05`), and renders a single square `Image` instead of `HalfHalfSplitPreview` (`thumb`) for Half & Half pizzas. Both should be aligned cleanly in Phase 4!
4. **Checkout Copy / Input Clarification:**
   - Stitch names `"Order Note"`, whereas AY Pizza distinguishes **item-level** `specialInstructions` (`CustomizerModal`) from **order-level delivery instructions** (`input-delivery-notes` when `isDelivery`). Keep `deliveryNotes` labeled clearly so pickup customers aren't misled into thinking `"Pickup Instructions"` exist server-side.

---

## 8. Paystack Initialization, WebView, Deep-Link Recovery & `paystack-verify` Integrity

Verified across [paystack-init/index.ts](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/supabase/functions/paystack-init/index.ts), [paystack-verify/index.ts](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/supabase/functions/paystack-verify/index.ts), [paystack-provider.ts](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/domains/payment/paystack-provider.ts), [PaystackWebViewModal.tsx](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/components/PaystackWebViewModal.tsx), and [paystack-deep-link.ts](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/domains/payment/paystack-deep-link.ts):

1. **`paystack-init` Contract (Do Not Modify):**
   - Accepts strictly `{ orderId, receiptToken }`, acquires reservation lock via `begin_or_reuse_payment_attempt`, reuses active `< 15 min` attempts, reconciles ambiguous attempts, initializes Paystack with server `total_in_kobo`, `currency: 'NGN'`, and `callback_url: 'aypizza://payment-callback'`.
   - **Channel pre-selection gap:** `paystack-init` does **not** pass a Paystack `channels` array. Therefore, `CheckoutModal` Stage 3 may display **Card, Bank Transfer, and USSD as informational badges** (matching Stitch's copy), **never as interactive exclusive radio buttons** that promise restricting Paystack before opening WebView.
2. **`paystack-verify` Authorization & Edge Gateway Rule (Do Not Modify / Do Not Break):**
   - Verified in [supabase/functions/paystack-verify/index.ts](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/supabase/functions/paystack-verify/index.ts#L77-L209):
     - Authorizes caller if bearer JWT matches `order.customer_id` / `staff` / `admin` **OR** if unauthenticated guest supplies raw `receiptToken` matching `sha256(receiptToken) === order.receipt_token_hash` (returning HTTP `403` otherwise).
     - Calls Paystack REST `/transaction/verify/:reference`, returns HTTP `200` (`{ success: false, status }`) for `pending`/`ongoing`/`abandoned`/`failed` so `FunctionsClient` distinguishes Paystack non-settlement from gateway errors (`phase5-3-2`), validates `reference`, `currency === 'NGN'`, `metadata.order_id === orderId`, and integer kobo amount, then runs `settle_order_payment` RPC.
   - **Infrastructure observation (`v6` guest verification context):** No `supabase/config.toml` exists in the repository; therefore, Supabase's API Gateway JWT toggle is managed at deploy time (e.g., `--no-verify-jwt`, matching the deployed `paystack-verify` v6 fix that lets anonymous guest callers reach function-level `receiptToken` verification). **Phase 4 must NOT edit or redeploy Edge Functions**, and `paystackProvider.verifyPayment` must continue sending `reference`, `orderId`, and `receiptToken`.
3. **In-App WebView & External Browser Fallback Safety:**
   - `PaystackWebViewModal` validates `https://checkout.paystack.com/` strictly (`isValidInitialPaystackUrl`), intercepts `aypizza://payment-callback` and `tel:` USSD dialer links safely, blocks `http:` / `javascript:` / `file:` / `data:`, and treats `window.close` strictly as a server verification trigger — never payment success.
   - `"Open in Browser"` requires `prepareExternalBrowserPaymentHandoff()` (`AsyncStorage` correlation only; `receiptToken` stays strictly in hardware-backed `SecureStore`).
4. **Staging QA Simulation Guard:**
   - Keep `{!Config.isProduction && (...)}` gating `btn-simulate-payment-success` cleanly, and never expose mock/offline bypasses in `Config.isProduction`.

---

## 9. Confirmation Hero, Tracking & Receipt PDF Contracts

- **Direct Settlement -> Tracking Handoff (`App.tsx:576-592`):** `handlePaymentSuccess` validates `isPaidOrderStatus` via `orderService.getOrderReceipt`, clears `pendingPaymentContext` & cart, closes Cart + Checkout, saves guest receipt token, and opens `OrderTrackingModal` (`setSelectedOrderForTracking`). **Zero** `ay_pizza_order_confirmation.html` shortcut links may be wired without backend proof of payment.
- **Pickup/Delivery Handover PIN & Cancellation:** Verified in [OrderTrackingModal.tsx](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/components/OrderTrackingModal.tsx#L307-L325,L689-L760): active paid orders show copyable `deliveryVerificationCode` (`delivery-verification-code-card`), swapping to `delivery-code-verified-badge` upon completion; self-cancellation (`canCustomerCancel`) is enabled **strictly while `order.status === 'CONFIRMED'`**.
- **Digital Receipt & PDF Export (`OrderReceiptModal.tsx` & `receipt-pdf-service.ts`):** `buildSanitizedReceiptText` and PDF generation explicitly exclude `receiptToken`. Keep untouched in Phase 4 (visually upgraded in Post-Purchase Phase).

---

## 10. 360dp Responsiveness, Font Scaling, Accessibility & Design Tokens

1. **Approved Hybrid Typography & Theme Tokens (`src/theme/tokens.ts`):**
   - Backgrounds & Cards: `Palette.canvasCream` (`#FFF7E6`), `Palette.cardWarmIvory` (`#FFFBF2`), `Palette.surfaceContainer` (`#F8F0DF`), `Palette.hairlineWarm` (`#D3C3C0`).
   - Brand & Active Accents: `Palette.chocolateBrown` (`#3E2723`) for active Delivery/Pickup option cards (`#F59E0B` gold badge, `#FFF7E6` ink) and dark hero headers; `Palette.primaryRed` (`#B91C1C`) for primary CTAs (`Proceed to Checkout`, `Proceed to Payment`, `Pay with Paystack`, `Check Payment Status`), price highlights, and `labelSm` eyebrows; `Palette.primaryRedSoft` (`#FFEDEA`) for error/failed/validation containers; `Palette.amberSoft` (`#FFEEDE`) / `Palette.successBannerBg` (`#FEF3C7`) for pending/external-authorisation/price notices.
   - Editorial Headings: Use `Typography.display` / `Typography.headlineMd` (`PlayfairDisplay-SemiBold`) **without** `fontWeight` so Android never applies synthetic faux-bolding.
   - Currency: Use native system typography + `fontVariant: ['tabular-nums']` (`FontFamilies.tabularVariant`) for all `₦` prices (guarantees Naira glyph `₦` support without missing-glyph boxes on Android).
2. **Touch Target & Android Font Scaling (`1.2x`–`1.3x` on `360dp`, Lessons from P2-M1/P2-M2):**
   - **Never shrink to Stitch's `28×28` (`Cart.html`) steppers or `36×36` header icons!** Keep stepper & icon controls `>= 44×44dp` (e.g. `36×36` + `hitSlop: 8` or explicit `minWidth: 44, minHeight: 44`), all text inputs `minHeight: 44`, and all primary CTAs / segment tabs `minHeight: 48–52`.
   - Use **anti-collision wrapping rows** (`flex: 1, minWidth: 0` on item info; `flexShrink: 0` on right price; `flexWrap: 'wrap'` on `Edit` / `Remove` / `Qty` row and summary label/value rows) so `1.2x`–`1.3x` Android font scaling never clips `"Proceed to Checkout"`, item prices, or `"I Have Paid — Check Payment Status"`.
   - Bind `useSafeAreaInsets().bottom` (`Math.max(insets.bottom, 12..16)`) dynamically on `CartView`'s persistent footer, `CheckoutModal`'s sheet container/scroll padding, and `PaystackWebViewModal`'s top/bottom container insets (`KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}`).

---

## 11. Validation Baseline & Brittle Test Inventory

### 11.1 Read-Only Validation Re-Run (Current Session)
| Check | Command | Observed Result |
|---|---|---|
| **Focused Cart, Checkout, Paystack & Reconciliation Suites** | `npx jest src/__tests__/cart-store.test.ts src/__tests__/empty-cart-duplicate-cta.test.ts src/__tests__/phase1-4-cart-and-checkout-redesign.test.ts src/__tests__/phase5-1-cart-modernization-and-ergonomics.test.ts src/__tests__/phase5-2-streamlined-checkout.test.ts src/__tests__/phase5-3-payment-handoff-and-recovery.test.ts src/__tests__/phase5-3-2-payment-verification-response-semantics.test.ts src/__tests__/phase5-4-3-step4-visual-harmonisation.test.ts src/__tests__/phase5-7-checkout-price-reconciliation.test.ts src/__tests__/phase4-1-2-paystack-webview-checkout.test.ts src/__tests__/phase4-2-6-paystack-deep-link-recovery.test.ts src/__tests__/paystack-verify-authorization.test.ts src/__tests__/phase6-0-6-real-paystack-and-staging-simulation.test.ts` | **PASS** — **`13 passed, 13 total` suites**, **`247 passed, 247 total` tests**, `0` failures, `0` skipped (`11.974 s`) |
| **TypeScript Typecheck** | `npx tsc --noEmit` | **PASS** — Exit `0`, `0` errors |
| **Expo ESLint** | `npx expo lint` | **PASS** — Exit `0`, **`0` errors**, `73` pre-existing warnings |

### 11.2 High-Friction Source-String & Structure Tests to Preserve or Coordinate Carefully
Because 8 Phase 4-adjacent suites use `fs.readFileSync(...)` and React element `testID` tree scans, unplanned renames or emoji removals will fail CI even when behavior works:

1. **`empty-cart-duplicate-cta.test.ts` (Behavioral + Structure Contract — DO NOT WEAKEN):**
   - Expects `cart-back-to-menu-btn` and `empty-cart-explore-btn` **never** to appear together; `navHeader` gated on `hasItems`; `cart-empty-state`, `empty-cart-suggestions`, `cart-items-card`, `cart-fulfillment-card`, `cart-cost-card`, `cart-persistent-footer`, `cart-checkout-cta`, `cart-fulfillment-delivery-btn`, `cart-fulfillment-pickup-btn` preserved.
   - Also expects `navHeader` inside `ScrollView` (`element.props.children[0]` in `L161`, `L236` — note: moving `cart-back-to-menu-btn` above `ScrollView` would break `scrollChildren` lookup unless either kept as designed OR that traversal test is coherently updated!).
2. **`phase5-1-cart-modernization-and-ergonomics.test.ts`:**
   - Asserts exact order strings (`'1. Your Order'` < `'2. Fulfilment Method'` < `'3. Cost Breakdown'`), exact style names (`styles.itemHeaderRow`, `itemNameBlock`, `itemPriceColumn`, `itemPriceTotal`, `itemPriceUnit`, `styles.sizePill`), exact emojis (`'🍕 Half & Half:'`, `'🍨 Flavors:'`, `'🛵 Campus Delivery'`, `'🏬 King Jaja Pickup'`, `'🏬 Free Pickup at AY Pizza Stand'`, `'⚠️ Please select a UNILAG delivery landmark'`, `'✅ Ready for Checkout'`, `'⚠️ Checkout Requirements'`), and `'Order totals are verified server-side at checkout'`.
3. **`phase1-4-cart-and-checkout-redesign.test.ts`:**
   - Asserts `Palette.canvasCream`, `Palette.primaryRed`, `Palette.brandCharcoal`, `Palette.cardWhite`, `minHeight: 48` on `segmentBtn` / `acceptPriceBtn`, `minHeight: 52` on `checkoutBtn`, `minHeight: 44` on `textInput` / `rejectPriceBtn`, `hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}` on Edit/Remove, `testID="checkout-progress-indicator"`, `step-tab-1..3`, `'1. Fulfilment'`, `'2. Review'`, `'3. Payment'`, `btn-accept-price-update`, `btn-reject-price-update`.
4. **`phase5-2-streamlined-checkout.test.ts` & `phase5-5-checkout-and-payment.test.ts`:**
   - Both check exact `testID`s (`checkout-stage-1`, `checkout-stage-2`, `checkout-stage-3`, `input-customer-name`, `input-customer-phone`, `input-customer-email`, `checkout-select-delivery`, `checkout-select-pickup`, `btn-saved-addresses`, `btn-choose-landmark`, `input-delivery-address`, `input-delivery-notes`, `btn-proceed-to-payment`, `btn-back-to-review`, `btn-back-to-details`, `btn-paystack-launch`, `btn-check-payment-status`, `btn-simulate-payment-success`, `btn-simulate-payment-cancel`), exact headings (`1. Contact Information`, `2. Fulfilment Method`, `3. Order Items`, `4. Cost Breakdown`), `LANDMARK_CATEGORIES` (5 items) & `LandmarkPickerModal` strings, and exact button/banner copy (`'✓ Pre-filled from profile'`, `'Guest Checkout'`, `'QA: Settle Staging Payment ⚙️'`, `'Cancel / Close ✕'`, `'setCheckoutStep(2)'`).
5. **`phase5-3-payment-handoff-and-recovery.test.ts` & `phase5-4-3-step4-visual-harmonisation.test.ts`:**
   - `phase5-3` asserts `'⏳ Payment Processing with Bank'`, `'⚠️ Payment Incomplete or Cancelled'`, `'🌐 Payment Launched in Browser'`, `'Verifying transaction with Paystack & bank...'`, `'I Have Paid — Check Payment Status 🔄'`, and `PaystackPaymentModal` existence.
   - `phase5-4-3` asserts `savedAddresses.length > 0`, `\`Saved (${savedAddresses.length}) 📍\``, `backgroundColor: Colors.surfaceCream`, `>= 4` `selectionColor={Colors.primaryRed}`, and `hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}` + `minHeight: 44` on Cart/Checkout/LandmarkPicker.

**Rule for Phase 4:** Preserve functional `testID`s, hierarchy, validation alerts, and touch targets in-place; if emojis/copy are intentionally replaced by `<AYIcon>` or Stitch copy per owner approval, update **only** those superseded substring/emoji assertions in the Phase 4 test pass without relaxing a single pricing, Half & Half, security, or `>= 44dp` bound.

---

## 12. Recommended Phase 4 Implementation Sequence

Execute strictly in-place without adding external packages or altering the native fingerprint:

1. **Step 1 — `CartView.tsx` Visual & Thumbnail Upgrade:**
   - Restyle cards/backgrounds/borders to `Palette.cardWarmIvory` (`#FFFBF2`), `Palette.surfaceContainer` (`#F8F0DF`), `Palette.hairlineWarm` (`#D3C3C0`), `Typography.display` / `Typography.headlineMd` headings, and `FontFamilies.tabularVariant` prices.
   - Integrate [HalfHalfSplitPreview.tsx](file:///c:/Users/Ososanwo%20Idris/Documents/AY%20PIZZA%20MOBILE/src/components/common/HalfHalfSplitPreview.tsx) (`variant="thumb"`) for Half & Half cart items; style Delivery vs Pickup segment cards to Stitch active `#3E2723` / `#F59E0B` (`#FFF7E6` text); replace raw inline icons cleanly where approved (`AYIcon`, retaining `44dp+` hit areas & wrapping rows for `1.3x` font scale); keep `navHeader` (`cart-back-to-menu-btn` when `hasItems`), single empty-cart CTA, `Edit`/`Remove`/`Clear All`, `PriceChangeNotice`, and `useSafeAreaInsets().bottom`.
2. **Step 2 — `LandmarkPickerModal.tsx` Surface Harmonization:**
   - Harmonize `#FFFBF2`/`#F8F0DF`/`#D3C3C0` surfaces, `Typography.headlineMd` title, `#3E2723` / `#F59E0B` selected landmark row styling, and `AYIcon` / `AYStatusBanner` feedback while preserving all 19 landmarks, 5 `LANDMARK_CATEGORIES`, GPS assist cancellation logic, and `>= 44dp` touch targets.
3. **Step 3 — `CheckoutModal.tsx` Stages 1–2 (Review, Contact & Reconciliation):**
   - Harmonize sheet background, `AYIcon`, `Typography.headlineMd` section headers, `#FFFBF2`/`#D3C3C0` cards, `#FFEDEA`/`#FEF3C7` `discrepancy-card` banner, and `#3E2723` active Delivery/Pickup selectors.
   - Fix **P4-Pre-1 & P4-Pre-2**: display `item.flavors` cleanly for Milkshakes/Ice Cream Cups, use `HalfHalfSplitPreview` (`thumb`) in Stage 2 item review, and filter `HALF_AND_HALF_OPTION_ID` alongside `'half-'` prefixes.
   - Keep `checkout-stage-1` + `checkout-stage-2` single-sheet flow, editable pre-filled inputs (`customerName`, `customerPhone`, `customerEmail`), `createdOrderParams` reuse, and all validation alerts intact.
4. **Step 4 — `CheckoutModal.tsx` Stage 3 & `PaystackWebViewModal.tsx` Polish:**
   - Apply Stitch `ay_pizza_payment_method.html` visual grammar across Stage 3: informational `Card` / `Bank Transfer` / `USSD` badges (`AYIcon`), **External Authorisation Required** notice card, Loading / Pending (`#FFEEDE` / `#FEF3C7`) / Failed (`#FFEDEA`) / Cancelled (`#FFFBF2`) recovery panels, sticky `#B91C1C` `Pay with Paystack` + `"I Have Paid — Check Payment Status"` CTAs (`>= 48dp`), non-production QA simulation box, and `PaystackWebViewModal` palette alignment (`#3E2723` / `#FFF7E6` / `#D3C3C0`) without touching URL whitelisting, `paystack-init`, `paystack-verify`, or deep-link recovery.
5. **Step 5 — Coordinated Test Updates + Phase 4 Verification:**
   - Keep `empty-cart-duplicate-cta.test.ts` and all security/pricing/Paystack suites passing; add mounted `CheckoutModal` + `CartView` Stage 1–3 tests (including Milkshake `flavors` in Stage 2, Half & Half `thumb` + single surcharge parity, `discrepancy-card` accept/reject, and Paystack pending/failed/cancelled state banners); verify full Jest + `tsc` + `expo lint` + unchanged fingerprint.

---

## 13. Decisions Required From Project Owner Before Phase 4 Implementation

Please confirm these **5 scoped decisions** before authoring code:

1. **Decision 1 — Preserve Unified Single-Sheet Checkout vs Split Screens:**
   - Confirm keeping `CheckoutModal.tsx`'s streamlined single-sheet flow (`Contact + Fulfilment + Order Review -> Payment`) alongside Cart's fulfilment card, rather than breaking `CheckoutModal` into Stitch's 3–4 separate routes (preserves `phase5-2` tests and avoids extra checkout friction on `360dp` Android).
2. **Decision 2 — `CartView` Header & Emoji-to-`AYIcon` Policy:**
   - Confirm upgrading `CartView`/`CheckoutModal`/`LandmarkPickerModal` decorative emojis (`🛍️`, `📍`, `🛵`, `🏬`, `⚙️`, `🗑️`, `💳`, `🔄`, `✕`) to crisp `<AYIcon>` SVGs with Stitch headers **while keeping** `cart-back-to-menu-btn` hidden on empty cart, OR keeping legacy emoji strings untouched where brittle `fs.readFileSync` tests check them (`phase5-1`, `phase5-2`, `phase5-3`, `phase5-4-3`, `phase5-5`). Coordinated test string updates are required if emojis are replaced.
3. **Decision 3 — Informational-Only Paystack Channel Display (`Card`, `Bank Transfer`, `USSD`):**
   - Confirm rendering Card, Bank Transfer, and USSD as **informational supported channel pills** inside `CheckoutModal` Stage 3 rather than interactive channel radios (because `paystack-init` does not pass Paystack `channels` pre-selection and Paystack UI handles channel switching natively).
4. **Decision 4 — Handling `ay_pizza_order_confirmation.html`:**
   - Confirm whether `ay_pizza_order_confirmation.html`'s dark `#3E2723` `"Your Order is in the Kitchen"` Hero card should **(A — Recommended)** be applied to `OrderTrackingModal`'s `CONFIRMED` Hero state in the Post-Purchase phase while keeping `App.tsx`'s direct `handlePaymentSuccess -> OrderTrackingModal` transition intact, or **(B)** insert a brief verified post-settlement summary state before opening Tracking.
5. **Decision 5 — `CartView` Fulfilment Duplication Cleanup (`Optional`):**
   - Confirm keeping `2. Fulfilment Method` + inline Landmark/Address inputs inside both `CartView` (so blocker guidance activates checkout) and `CheckoutModal` (quick edit/GPS assist) as currently tested across `phase5-1` and `phase5-2`, rather than removing Fulfilment from Cart.
