/**
 * Payment Settlement Monitoring Policy & Helpers
 *
 * Tiered polling & throttled foreground verification constants for Checkout Stage 3.
 *
 * Rationale:
 * - First 2 minutes (4s interval): Fast heartbeat detects card/3DS and instant NIP webhook
 *   settlements immediately without hammering Paystack's verification API.
 * - Minutes 2–10 (10s interval): Reduced-frequency DB heartbeat accommodates delayed NIP bank
 *   transfers and asynchronous USSD settlement for up to 10 minutes total.
 * - Foreground resume (`AppState === 'active'`) silent verification (9s cooldown + in-flight
 *   guard): Immediately checks Paystack when returning from a bank app, Phone dialer (USSD),
 *   or SMS OTP app without dismissing the active WebView if payment is still pending.
 * - Periodic silent Paystack verification fallback (20s minimum cadence while Paystack checkout
 *   is active): Catches Paystack-side settlement if webhook delivery is delayed or absent.
 */

export const FAST_POLL_INTERVAL_MS = 4_000;
export const FAST_POLL_MAX_ELAPSED_MS = 2 * 60 * 1_000; // 2 minutes
export const SLOW_POLL_INTERVAL_MS = 10_000;
export const TOTAL_MONITORING_WINDOW_MS = 10 * 60 * 1_000; // 10 minutes

export const APPSTATE_VERIFY_COOLDOWN_MS = 9_000; // 9 seconds cooldown
export const SILENT_VERIFY_HEARTBEAT_INTERVAL_MS = 20_000; // 20 seconds secondary fallback

/**
 * Returns the next poll delay in milliseconds for tiered settlement monitoring,
 * or `null` once the bounded 10-minute monitoring window has elapsed.
 */
export function getNextSettlementPollDelayMs(elapsedMs: number): number | null {
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0) {
    return FAST_POLL_INTERVAL_MS;
  }
  if (elapsedMs >= TOTAL_MONITORING_WINDOW_MS) {
    return null;
  }
  if (elapsedMs < FAST_POLL_MAX_ELAPSED_MS) {
    return FAST_POLL_INTERVAL_MS;
  }
  return SLOW_POLL_INTERVAL_MS;
}

/**
 * Determines whether a silent authoritative Paystack verify request can execute right now,
 * enforcing single in-flight concurrency and minimum cooldown spacing.
 */
export function canRunThrottledVerification(params: {
  inFlight: boolean;
  lastAttemptAtMs: number;
  nowMs?: number;
  cooldownMs?: number;
}): boolean {
  if (params.inFlight) return false;
  const now = params.nowMs ?? Date.now();
  const cooldown = params.cooldownMs ?? APPSTATE_VERIFY_COOLDOWN_MS;
  return now - params.lastAttemptAtMs >= cooldown;
}
