/**
 * AY Pizza — Local Data Inventory & Account Deletion Cleanup (Phase 4.2.8)
 *
 * Lifecycle policies enforced across Customer and Operations variants:
 * 1. Ordinary Logout (`signOutUser`):
 *    - Deactivates device push token and signs out Customer Supabase session.
 *    - PRESERVES GuestReceiptStore (SecureStore), cart items, and guest addresses.
 * 2. Account Deletion (`requestAccountDeletionWithCleanup` / `clearCustomerLocalDataOnAccountDeletion`):
 *    - Strictly scoped to the Customer app (`!isOperationsApp()`).
 *    - Persists non-sensitive retry progress (`ACCOUNT_DELETION_PROGRESS_KEY`) after server
 *      request acceptance so partial-cleanup retries never submit duplicate audit rows and still
 *      work even if authentication was already cleared.
 *    - Requires explicit user confirmation for destructive removal of local guest receipts and
 *      verifies/guards unresolved Paystack payment context before discarding it.
 *    - Executes non-auth local cleanup BEFORE Supabase sign-out (`supabase.auth.signOut()` runs LAST).
 *    - NEVER modifies or deletes Operations auth storage (`OPS_AUTH_STORAGE_KEY`).
 *    - Surfaces cleanup or server deletion errors so the UI never reports false success.
 * 3. App Launch & Ordinary Reinstall:
 *    - NEVER automatically wipes legitimate GuestReceiptStore credentials on startup or reinstall.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { isOperationsApp, OPS_AUTH_STORAGE_KEY } from '../../config/app-variant';
import { supabase } from '../../config/supabase';
import { cartStore, CART_STORAGE_KEY } from '../cart/cart-store';
import { customerService } from '../customer/customer-service';
import {
  GUEST_DEVICE_ID_KEY,
  notificationService,
  PERMISSION_EXPLAINED_KEY,
  STORED_PUSH_TOKEN_KEY,
} from '../notifications/notification-service';
import { GuestReceiptStore } from '../order/guest-receipt-store';
import { orderService } from '../order/order-service';
import { isPaidOrderStatus } from '../order/order-status';
import {
  clearPendingPaymentContext,
  doesPendingContextMatchSession,
  getPendingPaymentContext,
  PENDING_PAYSTACK_CONTEXT_KEY,
  type PendingPaystackContext,
} from '../payment/paystack-deep-link';
import { paymentService } from '../payment/payment-service';

export const GUEST_ADDRESSES_STORAGE_KEY = '@aypizza_guest_addresses';
export const ACCOUNT_DELETION_PROGRESS_KEY = 'ay_pizza_account_deletion_progress_v1';

/**
 * Authoritative inventory of client-side persistence keys used by AY Pizza.
 */
export const AY_PIZZA_STORAGE_INVENTORY = {
  asyncStorage: {
    customerAuthPattern: 'sb-<project-ref>-auth-token',
    opsAuthKey: OPS_AUTH_STORAGE_KEY,
    cartKey: CART_STORAGE_KEY,
    guestAddressesKey: GUEST_ADDRESSES_STORAGE_KEY,
    pendingPaystackContextKey: PENDING_PAYSTACK_CONTEXT_KEY,
    pushTokenKey: STORED_PUSH_TOKEN_KEY,
    accountDeletionProgressKey: ACCOUNT_DELETION_PROGRESS_KEY,
    permissionExplainedKey: PERMISSION_EXPLAINED_KEY,
    guestDeviceIdKey: GUEST_DEVICE_ID_KEY,
  },
  secureStore: {
    guestReceiptIndexKey: 'ay_pizza_guest_receipts_idx_v1',
    guestReceiptItemPrefix: 'ay_rcpt_',
  },
} as const;

export interface AccountDeletionCompletedSteps {
  cartCleared: boolean;
  pendingPaymentCleared: boolean;
  guestAddressesCleared: boolean;
  guestReceiptsCleared: boolean;
  pushTokenCleared: boolean;
  authSessionCleared: boolean;
}

/**
 * Non-sensitive progress checkpoint persisted across cleanup retries (P428-1).
 * Contains NO passwords, auth tokens, receipt tokens, or payment secrets.
 */
export interface AccountDeletionProgressState {
  userId: string;
  deletionRequestAccepted: boolean;
  requestedAt: string;
  completedSteps: AccountDeletionCompletedSteps;
}

export interface LocalDataCleanupResult {
  success: boolean;
  authSessionCleared: boolean;
  cartCleared: boolean;
  guestReceiptsCleared: boolean;
  pendingPaymentCleared: boolean;
  guestAddressesCleared: boolean;
  pushTokenCleared: boolean;
  checkpointPersisted: boolean;
  failedSteps: string[];
  error?: string;
}

export interface LocalDataCleanupImpact {
  guestReceiptCount: number;
  cartItemCount: number;
  hasSavedGuestAddresses: boolean;
  pendingPaymentContext: PendingPaystackContext | null;
}

export interface PendingPaymentPrecheckResult {
  hasPendingPayment: boolean;
  resolved: boolean;
  status: 'NONE' | 'RESOLVED_PAID' | 'RESOLVED_FAILED' | 'UNRESOLVED';
  pendingPaymentContext?: PendingPaystackContext | null;
  message?: string;
}

export interface AccountDeletionWithCleanupOptions {
  confirmDestructiveCleanup?: boolean;
  allowDiscardUnresolvedPayment?: boolean;
}

export interface AccountDeletionWithCleanupResult {
  success: boolean;
  deletionSubmitted: boolean;
  cleanupCompleted: boolean;
  checkpointPersisted: boolean;
  retriedFromSavedProgress?: boolean;
  requiresExplicitConfirmation?: boolean;
  requiresUnresolvedPaymentDecision?: boolean;
  pendingPaymentContext?: PendingPaystackContext | null;
  cleanup?: LocalDataCleanupResult;
  error?: string;
}

function emptyCompletedSteps(): AccountDeletionCompletedSteps {
  return {
    cartCleared: false,
    pendingPaymentCleared: false,
    guestAddressesCleared: false,
    guestReceiptsCleared: false,
    pushTokenCleared: false,
    authSessionCleared: false,
  };
}

export async function getAccountDeletionProgress(): Promise<AccountDeletionProgressState | null> {
  try {
    const raw = await AsyncStorage.getItem(ACCOUNT_DELETION_PROGRESS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AccountDeletionProgressState>;
    if (!parsed.userId || typeof parsed.deletionRequestAccepted !== 'boolean') {
      return null;
    }
    return {
      userId: parsed.userId,
      deletionRequestAccepted: parsed.deletionRequestAccepted,
      requestedAt: parsed.requestedAt || new Date().toISOString(),
      completedSteps: {
        ...emptyCompletedSteps(),
        ...(parsed.completedSteps || {}),
      },
    };
  } catch {
    return null;
  }
}

async function saveAccountDeletionProgress(
  state: AccountDeletionProgressState
): Promise<{ success: boolean; error?: string }> {
  try {
    // Store only userId, acceptance boolean, timestamp, and step flags (no tokens/secrets/PII)
    const sanitized: AccountDeletionProgressState = {
      userId: state.userId,
      deletionRequestAccepted: Boolean(state.deletionRequestAccepted),
      requestedAt: state.requestedAt,
      completedSteps: {
        cartCleared: Boolean(state.completedSteps.cartCleared),
        pendingPaymentCleared: Boolean(state.completedSteps.pendingPaymentCleared),
        guestAddressesCleared: Boolean(state.completedSteps.guestAddressesCleared),
        guestReceiptsCleared: Boolean(state.completedSteps.guestReceiptsCleared),
        pushTokenCleared: Boolean(state.completedSteps.pushTokenCleared),
        authSessionCleared: Boolean(state.completedSteps.authSessionCleared),
      },
    };
    await AsyncStorage.setItem(ACCOUNT_DELETION_PROGRESS_KEY, JSON.stringify(sanitized));
    return { success: true };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Failed to persist deletion recovery checkpoint.',
    };
  }
}

export async function clearAccountDeletionProgress(): Promise<void> {
  try {
    await AsyncStorage.removeItem(ACCOUNT_DELETION_PROGRESS_KEY);
  } catch {
    // Non-fatal checkpoint cleanup error
  }
}

async function resolveCleanupCustomerId(explicitUserId?: string | null): Promise<string | null> {
  if (typeof explicitUserId === 'string' && explicitUserId.trim().length > 0) {
    return explicitUserId.trim();
  }
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error) return null;
    const sessionUserId = data?.session?.user?.id;
    return typeof sessionUserId === 'string' && sessionUserId.trim().length > 0
      ? sessionUserId.trim()
      : null;
  } catch {
    return null;
  }
}

/**
 * Inspects local Customer data that will be immediately erased on account deletion (P428-3).
 * Scoped strictly to the deleting customer's authenticated receipts and pending payment context.
 */
export async function inspectCustomerLocalDataImpact(
  userId?: string | null
): Promise<LocalDataCleanupImpact> {
  const targetUserId = await resolveCleanupCustomerId(userId);
  const [receipts, pendingPaymentContext, savedAddressesRaw] = await Promise.all([
    targetUserId
      ? GuestReceiptStore.getVisibleReceiptsForSession(targetUserId).catch(() => [])
      : Promise.resolve([]),
    targetUserId
      ? getPendingPaymentContext()
          .then((pending) =>
            pending && doesPendingContextMatchSession(pending, targetUserId) ? pending : null
          )
          .catch(() => null)
      : Promise.resolve(null),
    AsyncStorage.getItem(GUEST_ADDRESSES_STORAGE_KEY).catch(() => null),
  ]);

  let hasSavedGuestAddresses = false;
  if (savedAddressesRaw) {
    try {
      const parsed = JSON.parse(savedAddressesRaw);
      hasSavedGuestAddresses = Array.isArray(parsed) ? parsed.length > 0 : Boolean(parsed);
    } catch {
      hasSavedGuestAddresses = Boolean(savedAddressesRaw);
    }
  }

  return {
    guestReceiptCount: receipts.length,
    cartItemCount: cartStore.getState().itemCount,
    hasSavedGuestAddresses,
    pendingPaymentContext,
  };
}

/**
 * Verifies any pending external Paystack transaction owned by the deleting customer
 * before destructive local cleanup (P428-3).
 * Never inspects, verifies, or clears another customer's or a guest's pending payment.
 */
export async function verifyPendingPaymentBeforeAccountDeletion(
  userId?: string | null
): Promise<PendingPaymentPrecheckResult> {
  const targetUserId = await resolveCleanupCustomerId(userId);
  if (!targetUserId) {
    return { hasPendingPayment: false, resolved: true, status: 'NONE', pendingPaymentContext: null };
  }

  const pending = await getPendingPaymentContext();
  if (!pending || !doesPendingContextMatchSession(pending, targetUserId)) {
    return { hasPendingPayment: false, resolved: true, status: 'NONE', pendingPaymentContext: null };
  }

  const storedReceipt = await GuestReceiptStore.getReceiptForSession(
    pending.orderId,
    targetUserId
  ).catch(() => null);
  const receiptToken = storedReceipt?.receiptToken || '';
  if (!receiptToken) {
    return {
      hasPendingPayment: true,
      resolved: false,
      status: 'UNRESOLVED',
      pendingPaymentContext: pending,
      message: `Pending payment for Order #${pending.orderNumber || pending.orderId} could not be verified automatically.`,
    };
  }

  try {
    const orderRes = await orderService.getOrderReceipt(pending.orderId, receiptToken);
    if (orderRes.success && orderRes.order && isPaidOrderStatus(orderRes.order.status)) {
      await clearPendingPaymentContext();
      return {
        hasPendingPayment: true,
        resolved: true,
        status: 'RESOLVED_PAID',
        pendingPaymentContext: pending,
        message: `Order #${pending.orderNumber || pending.orderId} is already confirmed paid on the server.`,
      };
    }

    const verifyRes = await paymentService.verifyPayment(
      pending.reference,
      pending.orderId,
      receiptToken
    );

    if (verifyRes.success) {
      await clearPendingPaymentContext();
      return {
        hasPendingPayment: true,
        resolved: true,
        status: 'RESOLVED_PAID',
        pendingPaymentContext: pending,
        message: `Order #${pending.orderNumber || pending.orderId} was verified as paid.`,
      };
    }

    if (verifyRes.outcome === 'FAILED') {
      await clearPendingPaymentContext();
      return {
        hasPendingPayment: true,
        resolved: true,
        status: 'RESOLVED_FAILED',
        pendingPaymentContext: pending,
        message: `Pending payment for Order #${pending.orderNumber || pending.orderId} did not complete.`,
      };
    }
  } catch {
    // Network interruption -> keep unresolved so caller requires explicit confirmation
  }

  return {
    hasPendingPayment: true,
    resolved: false,
    status: 'UNRESOLVED',
    pendingPaymentContext: pending,
    message: `Payment for Order #${pending.orderNumber || pending.orderId} (ref ${pending.reference}) is still pending/unresolved.`,
  };
}

/**
 * Clears all Customer-scoped local state and persistent storage upon explicit account deletion.
 * Performs non-auth local cleanup first and executes Supabase sign-out LAST (P428-1).
 * Guarded against execution in the Operations app variant so OPS_AUTH_STORAGE_KEY is untouched.
 */
export async function clearCustomerLocalDataOnAccountDeletion(options?: {
  progress?: AccountDeletionProgressState | null;
  userId?: string | null;
}): Promise<LocalDataCleanupResult> {
  if (isOperationsApp()) {
    return {
      success: false,
      authSessionCleared: false,
      cartCleared: false,
      guestReceiptsCleared: false,
      pendingPaymentCleared: false,
      guestAddressesCleared: false,
      pushTokenCleared: false,
      checkpointPersisted: false,
      failedSteps: ['variantGuard'],
      error: 'Customer account cleanup is restricted to the Customer app.',
    };
  }

  const failedSteps: string[] = [];
  const activeProgress: AccountDeletionProgressState | null = options?.progress
    ? {
        ...options.progress,
        completedSteps: { ...options.progress.completedSteps },
      }
    : null;

  // Always re-run ALL mutable non-auth destructive cleanups on retries so newly recreated data
  // (e.g. cart items, addresses, receipts, pending payments added after an earlier failure) is never skipped.

  const targetUserId = await resolveCleanupCustomerId(
    options?.progress?.userId ?? options?.userId ?? null
  );

  // 1. Clear in-memory and AsyncStorage cart state
  let cartCleared = false;
  try {
    const cartRes = await cartStore.clearAllLocalData();
    if (cartRes.success) {
      cartCleared = true;
    } else {
      failedSteps.push(`cart:${cartRes.error || 'cart cleanup failed'}`);
    }
  } catch (err: any) {
    failedSteps.push(`cart:${err?.message || 'cart cleanup threw'}`);
  }

  // 2. Clear pending external Paystack correlation metadata ONLY if owned by the deleting customer
  let pendingPaymentCleared = false;
  try {
    const pending = await getPendingPaymentContext();
    if (!pending) {
      pendingPaymentCleared = true;
    } else if (targetUserId && doesPendingContextMatchSession(pending, targetUserId)) {
      await AsyncStorage.removeItem(PENDING_PAYSTACK_CONTEXT_KEY);
      pendingPaymentCleared = true;
    } else {
      // Pending context belongs to a different customer or guest: preserve it untouched
      pendingPaymentCleared = true;
    }
  } catch (err: any) {
    failedSteps.push(`pendingPayment:${err?.message || 'AsyncStorage removal failed'}`);
  }

  // 3. Clear locally cached guest delivery addresses
  let guestAddressesCleared = false;
  try {
    await AsyncStorage.removeItem(GUEST_ADDRESSES_STORAGE_KEY);
    guestAddressesCleared = true;
  } catch (err: any) {
    failedSteps.push(`guestAddresses:${err?.message || 'AsyncStorage removal failed'}`);
  }

  // 4. Clear ONLY the deleting customer's SecureStore receipt credentials (preserve guest & other customers)
  let guestReceiptsCleared = false;
  if (!targetUserId) {
    failedSteps.push('guestReceipts:Missing customer ID for scoped receipt cleanup');
  } else {
    try {
      const cleared = await GuestReceiptStore.clearReceiptsForCustomer(targetUserId);
      if (cleared) {
        guestReceiptsCleared = true;
      } else {
        failedSteps.push('guestReceipts:SecureStore cleanup failed');
      }
    } catch (err: any) {
      failedSteps.push(`guestReceipts:${err?.message || 'SecureStore cleanup threw'}`);
    }
  }

  // 4b. Best-effort pruning of expired (>1h) cached receipt PDFs (never blocks deletion)
  try {
    const { pruneCachedReceiptPdfs } = await import('../receipt/receipt-pdf-service');
    await pruneCachedReceiptPdfs();
  } catch {
    // Non-fatal PDF cache pruning error
  }

  // 5. Deactivate push token (server RPC best-effort) and remove local cached push token
  let pushTokenCleared = false;
  try {
    await notificationService.deactivateCurrentToken('Account Deleted');
  } catch {
    // Network failure on RPC should not prevent removing local cached token
  }
  try {
    await AsyncStorage.removeItem(STORED_PUSH_TOKEN_KEY);
    pushTokenCleared = true;
  } catch (err: any) {
    failedSteps.push(`pushToken:${err?.message || 'AsyncStorage removal failed'}`);
  }

  // Persist updated checkpoint synchronously; failure is observable and never suppressed
  let checkpointPersisted = true;
  if (activeProgress) {
    activeProgress.completedSteps = {
      ...activeProgress.completedSteps,
      cartCleared,
      pendingPaymentCleared,
      guestAddressesCleared,
      guestReceiptsCleared,
      pushTokenCleared,
    };
    const checkpointSave = await saveAccountDeletionProgress(activeProgress);
    if (!checkpointSave.success) {
      checkpointPersisted = false;
      failedSteps.push(`checkpoint:${checkpointSave.error || 'checkpoint persistence failed'}`);
    }
  }

  // 6. Sign out Customer Supabase auth session LAST, and only after required non-auth cleanup & checkpoint succeed
  let authSessionCleared = false;
  const nonAuthCleanupComplete =
    cartCleared &&
    pendingPaymentCleared &&
    guestAddressesCleared &&
    guestReceiptsCleared &&
    pushTokenCleared &&
    checkpointPersisted &&
    failedSteps.length === 0;

  if (nonAuthCleanupComplete) {
    try {
      const signOutRes = await supabase.auth.signOut();
      if (signOutRes?.error) {
        failedSteps.push(`authSession:${signOutRes.error.message || 'signOut failed'}`);
      } else {
        authSessionCleared = true;
      }
    } catch (err: any) {
      failedSteps.push(`authSession:${err?.message || 'signOut threw'}`);
    }
  }

  const success = nonAuthCleanupComplete && authSessionCleared && failedSteps.length === 0;

  if (activeProgress) {
    if (success) {
      await clearAccountDeletionProgress();
    } else {
      activeProgress.completedSteps.authSessionCleared = authSessionCleared;
      const retryCheckpointSave = await saveAccountDeletionProgress(activeProgress);
      if (!retryCheckpointSave.success) {
        checkpointPersisted = false;
        const msg = `checkpoint:${retryCheckpointSave.error || 'checkpoint persistence failed'}`;
        if (!failedSteps.some((step) => step.startsWith('checkpoint:'))) {
          failedSteps.push(msg);
        }
      }
    }
  }

  return {
    success,
    authSessionCleared,
    cartCleared,
    guestReceiptsCleared,
    pendingPaymentCleared,
    guestAddressesCleared,
    pushTokenCleared,
    checkpointPersisted,
    failedSteps,
    error: success
      ? undefined
      : `Could not complete local device cleanup (${failedSteps.join(', ')}).`,
  };
}

/**
 * Submits the compliance account deletion request (unless already accepted on an earlier partial attempt)
 * and, once accepted, safely wipes Customer local device data after explicit destructive confirmation.
 */
export async function requestAccountDeletionWithCleanup(
  userId: string,
  reason?: string,
  options?: AccountDeletionWithCleanupOptions
): Promise<AccountDeletionWithCleanupResult> {
  if (!userId) {
    return {
      success: false,
      deletionSubmitted: false,
      cleanupCompleted: false,
      checkpointPersisted: false,
      error: 'User ID is required.',
    };
  }

  if (isOperationsApp()) {
    return {
      success: false,
      deletionSubmitted: false,
      cleanupCompleted: false,
      checkpointPersisted: false,
      error: 'Customer account deletion is restricted to the Customer app.',
    };
  }

  const existingProgress = await getAccountDeletionProgress();
  if (existingProgress && existingProgress.deletionRequestAccepted !== true) {
    // Clean up any stale unconfirmed pre-acceptance marker without ever treating it as accepted
    await clearAccountDeletionProgress();
  }
  const alreadyAccepted =
    existingProgress?.userId === userId && existingProgress.deletionRequestAccepted === true;

  if (!alreadyAccepted && options?.confirmDestructiveCleanup !== true) {
    return {
      success: false,
      deletionSubmitted: false,
      cleanupCompleted: false,
      checkpointPersisted: false,
      requiresExplicitConfirmation: true,
      error:
        'Please confirm that you want to erase local device data, guest receipts, and pending payment recovery information.',
    };
  }

  if (!alreadyAccepted && !options?.allowDiscardUnresolvedPayment) {
    const paymentPrecheck = await verifyPendingPaymentBeforeAccountDeletion(userId);
    if (paymentPrecheck.hasPendingPayment && !paymentPrecheck.resolved) {
      return {
        success: false,
        deletionSubmitted: false,
        cleanupCompleted: false,
        checkpointPersisted: false,
        requiresUnresolvedPaymentDecision: true,
        pendingPaymentContext: paymentPrecheck.pendingPaymentContext || null,
        error:
          paymentPrecheck.message ||
          'You have an unresolved payment on this device. Verify payment status or explicitly confirm discarding recovery before continuing.',
      };
    }
  }

  let progressState: AccountDeletionProgressState;
  if (alreadyAccepted && existingProgress) {
    progressState = existingProgress;
  } else {
    // Pre-acceptance writability check so we never submit a server deletion request without retry protection
    const preflightSave = await saveAccountDeletionProgress({
      userId,
      deletionRequestAccepted: false,
      requestedAt: new Date().toISOString(),
      completedSteps: emptyCompletedSteps(),
    });
    if (!preflightSave.success) {
      return {
        success: false,
        deletionSubmitted: false,
        cleanupCompleted: false,
        checkpointPersisted: false,
        error: `Cannot persist deletion recovery checkpoint before submission (${preflightSave.error || 'storage error'}). Account deletion was not submitted.`,
      };
    }

    const deletionRes = await customerService.requestAccountDeletion(userId, reason);
    if (!deletionRes.success) {
      await clearAccountDeletionProgress();
      return {
        success: false,
        deletionSubmitted: false,
        cleanupCompleted: false,
        checkpointPersisted: false,
        error: deletionRes.error || 'Failed to submit deletion request.',
      };
    }

    progressState = {
      userId,
      deletionRequestAccepted: true,
      requestedAt: new Date().toISOString(),
      completedSteps: emptyCompletedSteps(),
    };
    const postAcceptSave = await saveAccountDeletionProgress(progressState);
    if (!postAcceptSave.success) {
      // Remove stale pre-acceptance (deletionRequestAccepted: false) marker; do NOT proceed without saved retry protection
      await clearAccountDeletionProgress();
      return {
        success: false,
        deletionSubmitted: true,
        cleanupCompleted: false,
        checkpointPersisted: false,
        error: `Your deletion request was accepted, but persisting the local retry checkpoint failed (${postAcceptSave.error || 'storage error'}). Local cleanup was halted to protect retry consistency.`,
      };
    }
  }

  const cleanup = await clearCustomerLocalDataOnAccountDeletion({ progress: progressState, userId });
  if (!cleanup.success) {
    return {
      success: false,
      deletionSubmitted: true,
      cleanupCompleted: false,
      checkpointPersisted: cleanup.checkpointPersisted,
      retriedFromSavedProgress: alreadyAccepted,
      cleanup,
      error:
        cleanup.error ||
        'Account deletion request was accepted, but local device cleanup could not be completed. Tap Retry Cleanup without re-submitting.',
    };
  }

  return {
    success: true,
    deletionSubmitted: true,
    cleanupCompleted: true,
    checkpointPersisted: true,
    retriedFromSavedProgress: alreadyAccepted,
    cleanup,
  };
}
