/**
 * Paystack External Browser Deep-Link Recovery & Deduplication
 *
 * Parses and validates `aypizza://payment-callback` deep links returned from external
 * iOS Safari / Android browser Paystack checkouts, manages non-authoritative pending
 * checkout correlation context for cold-start recovery, and routes callbacks strictly
 * through existing server-authoritative Paystack verification.
 *
 * Security Invariants:
 * 1. Callback URL query parameters (`status`, `paid`, `amount`, etc.) are NEVER trusted
 *    to mark an order paid. Only server-side Paystack verification / order receipt lookup confirms payment.
 * 2. Receipt tokens are NEVER stored in AsyncStorage pending context; cold-start recovery
 *    reads `receiptToken` strictly from hardware-backed `GuestReceiptStore` (SecureStore).
 * 3. Repeated, initial+event overlapping, WebView-completed, and AppState-overlapping
 *    callbacks are deduplicated safely without duplicate verification or cart clearing.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../../config/supabase';
import { paymentService } from './payment-service';
import { orderService } from '../order/order-service';
import { isPaidOrderStatus } from '../order/order-status';
import {
  GuestReceiptStore,
  ReceiptOwnershipScope,
  validateReceiptOwnership,
} from '../order/guest-receipt-store';

export const PAYSTACK_CALLBACK_HOST = 'payment-callback';
export const PENDING_PAYSTACK_CONTEXT_KEY = 'ay_pizza_pending_paystack_ctx_v1';
export const PENDING_PAYSTACK_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export type PaystackCallbackParseResult =
  | {
      matched: true;
      normalizedUrl: string;
      dedupeKey: string;
      reference: string | null;
    }
  | {
      matched: false;
      reason: 'EMPTY' | 'INVALID_SCHEME' | 'UNRELATED_ROUTE' | 'MALFORMED_URL';
    };

export interface PendingPaystackContext {
  orderId: string;
  orderNumber: string;
  reference: string;
  savedAt: number;
  ownershipScope: ReceiptOwnershipScope;
  ownerCustomerId: string | null;
}

export interface ExternalPaystackRecoveryOutcome {
  handled: boolean;
  reason?:
    | 'UNMATCHED_URL'
    | 'DUPLICATE_CALLBACK'
    | 'ALREADY_COMPLETED'
    | 'DELEGATED_TO_ACTIVE_CHECKOUT'
    | 'NO_PENDING_CONTEXT'
    | 'SESSION_UNAVAILABLE'
    | 'OWNERSHIP_MISMATCH'
    | 'REFERENCE_MISMATCH'
    | 'MISSING_RECEIPT_TOKEN'
    | 'VERIFIED_PAID'
    | 'PENDING_SETTLEMENT'
    | 'FAILED_OR_CANCELLED'
    | 'AMBIGUOUS_OR_NETWORK_ERROR';
  orderId?: string;
  orderNumber?: string;
  reference?: string;
  receiptToken?: string;
  message?: string;
}

/**
 * Checks whether a validated PendingPaystackContext belongs strictly to the active session.
 */
export function doesPendingContextMatchSession(
  pending: PendingPaystackContext | null | undefined,
  activeUserId: string | null
): boolean {
  if (!pending) return false;
  const valid = validateReceiptOwnership({
    ownershipScope: pending.ownershipScope,
    ownerCustomerId: pending.ownerCustomerId,
  });
  if (!valid) return false;

  if (valid.ownershipScope === 'guest') {
    return activeUserId === null;
  }
  return typeof activeUserId === 'string' && activeUserId.trim() === valid.ownerCustomerId;
}

function sanitizeReference(rawRef: string | null | undefined): string | null {
  if (!rawRef || typeof rawRef !== 'string') return null;
  const trimmed = rawRef.trim();
  if (!trimmed || trimmed.length > 128) return null;
  if (!/^[a-zA-Z0-9._-]+$/.test(trimmed)) return null;
  return trimmed;
}

/**
 * Strictly validates incoming deep links against `aypizza://payment-callback`.
 * Rejects empty URLs, wrong schemes, unrelated routes (e.g. reset-password), and malformed URIs.
 * Ignores untrusted status/paid query flags.
 */
export function parsePaystackCallbackUrl(rawUrl?: string | null): PaystackCallbackParseResult {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { matched: false, reason: 'EMPTY' };
  }

  const trimmed = rawUrl.trim();
  if (!trimmed || /\s/.test(trimmed)) {
    return { matched: false, reason: 'MALFORMED_URL' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { matched: false, reason: 'MALFORMED_URL' };
  }

  if (parsed.protocol.toLowerCase() !== 'aypizza:') {
    return { matched: false, reason: 'INVALID_SCHEME' };
  }

  const normalizedHost = (parsed.hostname || '').toLowerCase();
  const normalizedPath = (parsed.pathname || '').replace(/^\/+|\/+$/g, '').toLowerCase();

  // Accept `aypizza://payment-callback` (or `aypizza:///payment-callback`) with optional `/`
  const isCallbackRoute =
    (normalizedHost === PAYSTACK_CALLBACK_HOST && (normalizedPath === '' || normalizedPath === '/')) ||
    (normalizedHost === '' && normalizedPath === PAYSTACK_CALLBACK_HOST);

  if (!isCallbackRoute) {
    return { matched: false, reason: 'UNRELATED_ROUTE' };
  }

  const reference =
    sanitizeReference(parsed.searchParams.get('reference')) ??
    sanitizeReference(parsed.searchParams.get('trxref'));

  const dedupeKey = reference
    ? `aypizza://payment-callback?ref=${reference}`
    : `aypizza://payment-callback`;

  return {
    matched: true,
    normalizedUrl: trimmed,
    dedupeKey,
    reference,
  };
}

/**
 * Saves lightweight correlation metadata (never storing `receiptToken` in AsyncStorage)
 * so cold-start return from external Safari can invoke authoritative server verification.
 * Surfaces storage failures explicitly so callers never assume recovery is safe when it failed.
 */
export async function savePendingPaymentContext(ctx: {
  orderId: string;
  orderNumber: string;
  reference: string;
  ownershipScope?: ReceiptOwnershipScope;
  ownerCustomerId?: string | null;
}): Promise<{ success: boolean; error?: string }> {
  const orderId = ctx.orderId?.trim();
  const reference = ctx.reference?.trim();
  if (!orderId || !reference) {
    return {
      success: false,
      error: 'Missing order ID or payment reference required for recovery context.',
    };
  }
  const validOwnership = validateReceiptOwnership({
    ownershipScope: ctx.ownershipScope,
    ownerCustomerId: ctx.ownerCustomerId,
  });
  if (!validOwnership) {
    return {
      success: false,
      error: 'Missing or invalid checkout ownership metadata for payment recovery context.',
    };
  }
  try {
    const payload: PendingPaystackContext = {
      orderId,
      orderNumber: (ctx.orderNumber || '').trim(),
      reference,
      savedAt: Date.now(),
      ownershipScope: validOwnership.ownershipScope,
      ownerCustomerId: validOwnership.ownerCustomerId,
    };
    await AsyncStorage.setItem(PENDING_PAYSTACK_CONTEXT_KEY, JSON.stringify(payload));
    return { success: true };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Failed to save pending payment recovery context to device storage.',
    };
  }
}

/**
 * Gates external browser handoff on successful recovery-context persistence so
 * external Safari/Chrome payments cannot become unrecoverable across cold starts.
 */
export async function prepareExternalBrowserPaymentHandoff(ctx: {
  orderId?: string | null;
  orderNumber?: string | null;
  reference?: string | null;
  ownershipScope?: ReceiptOwnershipScope;
  ownerCustomerId?: string | null;
}): Promise<{ allowed: boolean; error?: string }> {
  if (!ctx.orderId?.trim() || !ctx.reference?.trim()) {
    return {
      allowed: false,
      error:
        'Missing active order or payment reference needed to recover your payment after leaving the app.',
    };
  }

  const validOwnership = validateReceiptOwnership({
    ownershipScope: ctx.ownershipScope,
    ownerCustomerId: ctx.ownerCustomerId,
  });
  if (!validOwnership) {
    return {
      allowed: false,
      error:
        'Could not verify checkout ownership before opening external browser. Please complete payment inside the in-app Paystack view.',
    };
  }

  const saveRes = await savePendingPaymentContext({
    orderId: ctx.orderId,
    orderNumber: ctx.orderNumber || '',
    reference: ctx.reference,
    ownershipScope: validOwnership.ownershipScope,
    ownerCustomerId: validOwnership.ownerCustomerId,
  });

  if (!saveRes.success) {
    return {
      allowed: false,
      error:
        saveRes.error ||
        'Could not save payment recovery context before opening external browser.',
    };
  }

  return { allowed: true };
}

export async function getPendingPaymentContext(): Promise<PendingPaystackContext | null> {
  try {
    const raw = await AsyncStorage.getItem(PENDING_PAYSTACK_CONTEXT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingPaystackContext>;
    if (!parsed.orderId || !parsed.reference || typeof parsed.savedAt !== 'number') {
      return null;
    }
    if (Date.now() - parsed.savedAt > PENDING_PAYSTACK_TTL_MS) {
      await AsyncStorage.removeItem(PENDING_PAYSTACK_CONTEXT_KEY).catch(() => {});
      return null;
    }
    const validOwnership = validateReceiptOwnership({
      ownershipScope: parsed.ownershipScope,
      ownerCustomerId: parsed.ownerCustomerId,
    });
    if (!validOwnership) {
      // Legacy or malformed pending context: fail closed without deleting
      return null;
    }
    return {
      orderId: parsed.orderId,
      orderNumber: parsed.orderNumber || '',
      reference: parsed.reference,
      savedAt: parsed.savedAt,
      ownershipScope: validOwnership.ownershipScope,
      ownerCustomerId: validOwnership.ownerCustomerId,
    };
  } catch {
    return null;
  }
}

export async function clearPendingPaymentContext(): Promise<void> {
  try {
    await AsyncStorage.removeItem(PENDING_PAYSTACK_CONTEXT_KEY);
  } catch {
    // Ignore storage cleanup errors
  }
}

export interface PaystackCallbackDeduplicator {
  tryAcquire: (dedupeKey: string) => boolean;
  release: () => void;
  forget?: (dedupeKey: string) => void;
  markTerminal?: (dedupeKey: string) => void;
  reset: () => void;
}

export interface ActiveCheckoutPaymentContext {
  visible: boolean;
  checkoutStep: number;
  orderId: string | null;
  paymentReference: string | null;
}

const TRANSIENT_CALLBACK_COOLDOWN_MS = 2000;

/**
 * Matches an active CheckoutModal strictly when it is visible at payment step (Stage 3)
 * and its active payment reference aligns with the incoming callback reference.
 */
export function doesActiveCheckoutMatchCallback(
  activeCheckout: ActiveCheckoutPaymentContext | null | undefined,
  callbackReference: string | null
): boolean {
  if (!activeCheckout || !activeCheckout.visible) return false;
  if (activeCheckout.checkoutStep !== 3) return false;
  if (!activeCheckout.orderId || !activeCheckout.paymentReference) return false;
  if (callbackReference && callbackReference !== activeCheckout.paymentReference) {
    return false;
  }
  return true;
}

/**
 * Prevents duplicate callback processing across initialURL + listener overlap,
 * terminal paid callbacks, and concurrent cold-start verification while allowing
 * retries after transient/inconclusive outcomes.
 */
export function createPaystackCallbackDeduplicator(): PaystackCallbackDeduplicator {
  const terminalKeys = new Set<string>();
  const recentKeys = new Map<string, number>();
  let inFlight = false;

  return {
    tryAcquire(dedupeKey: string): boolean {
      if (inFlight || terminalKeys.has(dedupeKey)) {
        return false;
      }
      const lastAttemptAt = recentKeys.get(dedupeKey);
      if (lastAttemptAt !== undefined && Date.now() - lastAttemptAt < TRANSIENT_CALLBACK_COOLDOWN_MS) {
        return false;
      }
      inFlight = true;
      recentKeys.set(dedupeKey, Date.now());
      return true;
    },
    release(): void {
      inFlight = false;
    },
    forget(dedupeKey: string): void {
      recentKeys.delete(dedupeKey);
    },
    markTerminal(dedupeKey: string): void {
      terminalKeys.add(dedupeKey);
    },
    reset(): void {
      terminalKeys.clear();
      recentKeys.clear();
      inFlight = false;
    },
  };
}

/**
 * Processes an external `aypizza://payment-callback` deep link without ever treating
 * URL parameters as proof of payment.
 */
export async function handleExternalPaystackCallbackUrl(params: {
  rawUrl: string | null | undefined;
  deduplicator: PaystackCallbackDeduplicator;
  isActiveCheckoutHandling: (reference: string | null) => boolean;
  isOrderAlreadyCompleted: (orderId: string) => boolean;
  onActiveCheckoutSignal: (signal: { nonce: number; reference: string | null }) => void;
  onPaymentConfirmed: (result: {
    orderId: string;
    orderNumber: string;
    paymentReference: string;
    receiptToken?: string;
    ownershipScope?: ReceiptOwnershipScope;
    ownerCustomerId?: string | null;
  }) => Promise<boolean>;
}): Promise<ExternalPaystackRecoveryOutcome> {
  const parsed = parsePaystackCallbackUrl(params.rawUrl);
  if (!parsed.matched) {
    return { handled: false, reason: 'UNMATCHED_URL' };
  }

  if (!params.deduplicator.tryAcquire(parsed.dedupeKey)) {
    return { handled: false, reason: 'DUPLICATE_CALLBACK' };
  }

  try {
    // 1. If CheckoutModal / active payment sheet is mounted for this session, delegate to it cleanly
    if (params.isActiveCheckoutHandling(parsed.reference)) {
      params.onActiveCheckoutSignal({
        nonce: Date.now() + Math.random(),
        reference: parsed.reference,
      });
      return {
        handled: true,
        reason: 'DELEGATED_TO_ACTIVE_CHECKOUT',
        reference: parsed.reference ?? undefined,
      };
    }

    // 2. Cold-start / unmounted-modal recovery via stored pending payment reference + SecureStore token
    const pending = await getPendingPaymentContext();
    if (!pending) {
      params.deduplicator.forget?.(parsed.dedupeKey);
      return { handled: false, reason: 'NO_PENDING_CONTEXT' };
    }

    // 2a. Resolve current session and verify pending context belongs to the active session
    let activeUserId: string | null = null;
    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) {
        params.deduplicator.forget?.(parsed.dedupeKey);
        return {
          handled: false,
          reason: 'SESSION_UNAVAILABLE',
          orderId: pending.orderId,
        };
      }
      activeUserId = sessionData?.session?.user?.id ?? null;
    } catch {
      params.deduplicator.forget?.(parsed.dedupeKey);
      return {
        handled: false,
        reason: 'SESSION_UNAVAILABLE',
        orderId: pending.orderId,
      };
    }

    if (!doesPendingContextMatchSession(pending, activeUserId)) {
      // Mismatched session: fail closed without clearing pending context or marking terminal
      params.deduplicator.forget?.(parsed.dedupeKey);
      return {
        handled: false,
        reason: 'OWNERSHIP_MISMATCH',
        orderId: pending.orderId,
      };
    }

    if (params.isOrderAlreadyCompleted(pending.orderId)) {
      params.deduplicator.markTerminal?.(parsed.dedupeKey);
      await clearPendingPaymentContext();
      return {
        handled: false,
        reason: 'ALREADY_COMPLETED',
        orderId: pending.orderId,
      };
    }

    if (parsed.reference && parsed.reference !== pending.reference) {
      params.deduplicator.forget?.(parsed.dedupeKey);
      return {
        handled: false,
        reason: 'REFERENCE_MISMATCH',
        orderId: pending.orderId,
        reference: parsed.reference,
      };
    }

    const storedReceipt = await GuestReceiptStore.getReceiptForSession(pending.orderId, activeUserId);
    const receiptToken = storedReceipt?.receiptToken || '';
    if (!receiptToken) {
      params.deduplicator.forget?.(parsed.dedupeKey);
      return {
        handled: false,
        reason: 'MISSING_RECEIPT_TOKEN',
        orderId: pending.orderId,
      };
    }

    // 3. Invoke authoritative server-side Paystack verification (never trust deep-link params!)
    const effectiveReference = pending.reference;
    let verifyResult: Awaited<ReturnType<typeof paymentService.verifyPayment>> | null = null;
    try {
      verifyResult = await paymentService.verifyPayment(
        effectiveReference,
        pending.orderId,
        receiptToken
      );
    } catch {
      verifyResult = null;
    }

    if (verifyResult?.success) {
      const finalized = await params.onPaymentConfirmed({
        orderId: pending.orderId,
        orderNumber: pending.orderNumber || storedReceipt?.orderNumber || '',
        paymentReference: verifyResult.paymentReference || effectiveReference,
        receiptToken,
        ownershipScope: pending.ownershipScope,
        ownerCustomerId: pending.ownerCustomerId,
      });

      if (finalized) {
        params.deduplicator.markTerminal?.(parsed.dedupeKey);
        await clearPendingPaymentContext();
        return {
          handled: true,
          reason: 'VERIFIED_PAID',
          orderId: pending.orderId,
          orderNumber: pending.orderNumber,
          reference: verifyResult.paymentReference || effectiveReference,
          receiptToken,
        };
      }
      params.deduplicator.forget?.(parsed.dedupeKey);
      return {
        handled: true,
        reason: 'PENDING_SETTLEMENT',
        orderId: pending.orderId,
        orderNumber: pending.orderNumber,
        reference: effectiveReference,
        message: 'Payment confirmation is finalizing with the server. Please check Orders shortly.',
      };
    }

    // 4. Secondary authoritative database receipt check in case webhook already settled while offline
    try {
      const orderRes = await orderService.getOrderReceipt(pending.orderId, receiptToken);
      if (orderRes.success && orderRes.order && isPaidOrderStatus(orderRes.order.status)) {
        const finalized = await params.onPaymentConfirmed({
          orderId: pending.orderId,
          orderNumber: orderRes.order.orderNumber || pending.orderNumber,
          paymentReference: orderRes.order.paymentReference || effectiveReference,
          receiptToken,
          ownershipScope: pending.ownershipScope,
          ownerCustomerId: pending.ownerCustomerId,
        });
        if (finalized) {
          params.deduplicator.markTerminal?.(parsed.dedupeKey);
          await clearPendingPaymentContext();
          return {
            handled: true,
            reason: 'VERIFIED_PAID',
            orderId: pending.orderId,
            orderNumber: orderRes.order.orderNumber || pending.orderNumber,
            reference: orderRes.order.paymentReference || effectiveReference,
            receiptToken,
          };
        }
      }
    } catch {
      // Non-fatal fallback error
    }

    if (verifyResult?.outcome === 'PENDING') {
      params.deduplicator.forget?.(parsed.dedupeKey);
      return {
        handled: true,
        reason: 'PENDING_SETTLEMENT',
        orderId: pending.orderId,
        orderNumber: pending.orderNumber,
        reference: effectiveReference,
        message:
          verifyResult.error ||
          'Payment is pending confirmation with Paystack. Please check your Orders tab shortly.',
      };
    }

    if (verifyResult?.outcome === 'FAILED') {
      params.deduplicator.forget?.(parsed.dedupeKey);
      return {
        handled: true,
        reason: 'FAILED_OR_CANCELLED',
        orderId: pending.orderId,
        orderNumber: pending.orderNumber,
        reference: effectiveReference,
        message:
          verifyResult.error ||
          'Payment was not completed or was cancelled. Your order has not been marked as paid.',
      };
    }

    params.deduplicator.forget?.(parsed.dedupeKey);
    return {
      handled: true,
      reason: 'AMBIGUOUS_OR_NETWORK_ERROR',
      orderId: pending.orderId,
      orderNumber: pending.orderNumber,
      reference: effectiveReference,
      message:
        verifyResult?.error ||
        'Could not verify payment right now due to network interruption. Check Orders shortly.',
    };
  } finally {
    params.deduplicator.release();
  }
}
