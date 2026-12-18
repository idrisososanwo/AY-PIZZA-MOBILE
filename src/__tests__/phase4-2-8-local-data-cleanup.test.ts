/**
 * Phase 4.2.8 — Secure Local Data & Account Deletion Cleanup Test Suite
 *
 * Verifies:
 * 1. Storage inventory & Customer vs Operations isolation.
 * 2. Ordinary logout (`signOutUser`) preserves legitimate GuestReceiptStore receipts & cart items.
 * 3. Account deletion (`requestAccountDeletionWithCleanup`) requires explicit destructive confirmation,
 *    checks/guards unresolved Paystack payment context (P428-3), submits server deletion request,
 *    wipes local Customer data, and executes `supabase.auth.signOut()` LAST (P428-1).
 * 4. Partial-cleanup retry resumes via persisted non-sensitive progress without duplicate
 *    `audit_logs` inserts and works even after authentication has been cleared (P428-1).
 * 5. Accurate deletion UI communication distinguishing immediate local erasure from queued
 *    server-side deletion (P428-2 & P428-3).
 * 6. Launch/reinstall never auto-destroys existing GuestReceiptStore credentials.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import * as appVariant from '../config/app-variant';
import { supabase } from '../config/supabase';
import {
  ACCOUNT_DELETION_PROGRESS_KEY,
  AY_PIZZA_STORAGE_INVENTORY,
  clearCustomerLocalDataOnAccountDeletion,
  getAccountDeletionProgress,
  GUEST_ADDRESSES_STORAGE_KEY,
  inspectCustomerLocalDataImpact,
  requestAccountDeletionWithCleanup,
  signOutUser,
} from '../domains/auth/auth-service';
import { cartStore, CART_STORAGE_KEY } from '../domains/cart/cart-store';
import { customerService } from '../domains/customer/customer-service';
import { STORED_PUSH_TOKEN_KEY } from '../domains/notifications/notification-service';
import { GuestReceiptStore } from '../domains/order/guest-receipt-store';
import { orderService } from '../domains/order/order-service';
import { paymentService } from '../domains/payment/payment-service';
import {
  getPendingPaymentContext,
  PENDING_PAYSTACK_CONTEXT_KEY,
  savePendingPaymentContext,
} from '../domains/payment/paystack-deep-link';

jest.mock('../config/supabase', () => ({
  supabase: {
    auth: {
      signOut: jest.fn(async () => ({ error: null })),
      getSession: jest.fn(async () => ({ data: { session: null }, error: null })),
      onAuthStateChange: jest.fn(() => ({
        data: { subscription: { unsubscribe: jest.fn() } },
      })),
    },
    from: jest.fn(),
    rpc: jest.fn(async () => ({ data: null, error: null })),
  },
}));

async function seedAllCustomerLocalData(options?: { includePendingPayment?: boolean; userId?: string }) {
  const ownerCustomerId = options?.userId || 'usr-del-1';
  await cartStore.clearAllLocalData();
  await cartStore.addItem({
    id: 'cart-item-1',
    itemHash: 'hash-item-1',
    productId: 'prod-1',
    productName: 'BBQ Chicken Pizza',
    categorySlug: 'pizza',
    imageUrl: null,
    basePrice: 9500,
    customizations: [],
    quantity: 1,
    unitPrice: 9500,
    lineTotal: 9500,
  });
  await cartStore.setDeliveryDetails('New Hall, UNILAG', 'Call on arrival');

  await GuestReceiptStore.saveReceipt('ord-guest-1', 'AYP-1001', 'rcpt-secret-1', {
    ownershipScope: 'authenticated',
    ownerCustomerId,
  });
  await GuestReceiptStore.saveReceipt('ord-guest-2', 'AYP-1002', 'rcpt-secret-2', {
    ownershipScope: 'authenticated',
    ownerCustomerId,
  });

  if (options?.includePendingPayment) {
    await GuestReceiptStore.saveReceipt('ord-pending-1', 'AYP-1003', 'rcpt-pending-secret', {
      ownershipScope: 'authenticated',
      ownerCustomerId,
    });
    await savePendingPaymentContext({
      orderId: 'ord-pending-1',
      orderNumber: 'AYP-1003',
      reference: 'PAY-REF-001',
      ownershipScope: 'authenticated',
      ownerCustomerId,
    });
  }

  await AsyncStorage.setItem(
    GUEST_ADDRESSES_STORAGE_KEY,
    JSON.stringify([{ id: 'addr-1', detailed_address: 'Moremi Hall' }])
  );
  await AsyncStorage.setItem(STORED_PUSH_TOKEN_KEY, 'ExponentPushToken[customer-token-1]');
  await AsyncStorage.setItem(
    appVariant.OPS_AUTH_STORAGE_KEY,
    JSON.stringify({ access_token: 'ops-secret' })
  );
}

describe('Phase 4.2.8 — Secure Local Data & Account Deletion Cleanup', () => {
  beforeEach(async () => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
    await AsyncStorage.clear();
    (SecureStore as unknown as { __resetMock?: () => void }).__resetMock?.();
    await cartStore.clearAllLocalData();
    (supabase.auth.signOut as jest.Mock).mockResolvedValue({ error: null });
    (supabase.rpc as jest.Mock).mockResolvedValue({ data: null, error: null });
  });

  it('exposes the complete Customer, Operations, and SecureStore storage inventory', () => {
    expect(AY_PIZZA_STORAGE_INVENTORY.asyncStorage.opsAuthKey).toBe('sb-ay-pizza-ops-auth-token');
    expect(AY_PIZZA_STORAGE_INVENTORY.asyncStorage.cartKey).toBe(CART_STORAGE_KEY);
    expect(AY_PIZZA_STORAGE_INVENTORY.asyncStorage.guestAddressesKey).toBe(GUEST_ADDRESSES_STORAGE_KEY);
    expect(AY_PIZZA_STORAGE_INVENTORY.asyncStorage.pendingPaystackContextKey).toBe(
      PENDING_PAYSTACK_CONTEXT_KEY
    );
    expect(AY_PIZZA_STORAGE_INVENTORY.asyncStorage.pushTokenKey).toBe(STORED_PUSH_TOKEN_KEY);
    expect(AY_PIZZA_STORAGE_INVENTORY.asyncStorage.accountDeletionProgressKey).toBe(
      ACCOUNT_DELETION_PROGRESS_KEY
    );
    expect(AY_PIZZA_STORAGE_INVENTORY.secureStore.guestReceiptIndexKey).toBe(
      'ay_pizza_guest_receipts_idx_v1'
    );
  });

  it('preserves GuestReceiptStore, cart, saved addresses, and pending payment across ordinary signOutUser', async () => {
    await seedAllCustomerLocalData({ includePendingPayment: true });

    await signOutUser();

    expect(supabase.auth.signOut).toHaveBeenCalledTimes(1);
    expect(await AsyncStorage.getItem(STORED_PUSH_TOKEN_KEY)).toBeNull();

    const receipts = await GuestReceiptStore.getAllReceipts();
    expect(receipts.length).toBe(3);
    expect(cartStore.getState().items).toHaveLength(1);
    expect(await AsyncStorage.getItem(CART_STORAGE_KEY)).not.toBeNull();
    expect(await AsyncStorage.getItem(GUEST_ADDRESSES_STORAGE_KEY)).not.toBeNull();
    expect(await AsyncStorage.getItem(PENDING_PAYSTACK_CONTEXT_KEY)).not.toBeNull();
  });

  it('requires explicit destructive confirmation before submitting deletion or clearing receipts (P428-3)', async () => {
    await seedAllCustomerLocalData();
    const deletionSpy = jest.spyOn(customerService, 'requestAccountDeletion');

    const res = await requestAccountDeletionWithCleanup('usr-no-confirm', 'Other reason');

    expect(res.success).toBe(false);
    expect(res.requiresExplicitConfirmation).toBe(true);
    expect(res.deletionSubmitted).toBe(false);
    expect(deletionSpy).not.toHaveBeenCalled();
    expect(await GuestReceiptStore.getAllReceipts()).toHaveLength(2);
    expect(cartStore.getState().items).toHaveLength(1);
  });

  it('guards unresolved pending payment before discarding context unless resolved or explicitly confirmed (P428-3)', async () => {
    await seedAllCustomerLocalData({ includePendingPayment: true, userId: 'usr-pending-pay' });
    jest.spyOn(orderService, 'getOrderReceipt').mockResolvedValueOnce({
      success: true,
      order: { id: 'ord-pending-1', status: 'PENDING_PAYMENT' },
    } as any);
    jest.spyOn(paymentService, 'verifyPayment').mockResolvedValueOnce({
      success: false,
      outcome: 'PENDING',
      error: 'Awaiting Paystack bank confirmation',
    } as any);
    const deletionSpy = jest.spyOn(customerService, 'requestAccountDeletion');

    // Without explicit discard decision, unresolved payment pauses deletion cleanly without wiping anything
    const blocked = await requestAccountDeletionWithCleanup('usr-pending-pay', 'Clean', {
      confirmDestructiveCleanup: true,
    });

    expect(blocked.success).toBe(false);
    expect(blocked.requiresUnresolvedPaymentDecision).toBe(true);
    expect(blocked.pendingPaymentContext?.orderId).toBe('ord-pending-1');
    expect(blocked.deletionSubmitted).toBe(false);
    expect(deletionSpy).not.toHaveBeenCalled();
    expect(await getPendingPaymentContext()).not.toBeNull();
    expect(await GuestReceiptStore.getAllReceipts()).toHaveLength(3);

    // Explicitly confirming discarding unresolved recovery allows proceeding safely
    (supabase.rpc as jest.Mock).mockResolvedValueOnce({
      data: {
        success: true,
        already_requested: false,
        code: 'DELETION_REQUEST_QUEUED',
        request_id: 'del-req-pending-1',
      },
      error: null,
    });
    const confirmed = await requestAccountDeletionWithCleanup('usr-pending-pay', 'Clean', {
      confirmDestructiveCleanup: true,
      allowDiscardUnresolvedPayment: true,
    });

    expect(confirmed.success).toBe(true);
    expect(await getPendingPaymentContext()).toBeNull();
    expect(await GuestReceiptStore.getAllReceipts()).toEqual([]);
  });

  it('clears session LAST after local cleanup succeeds and leaves Operations storage untouched (P428-1)', async () => {
    await seedAllCustomerLocalData();
    (supabase.rpc as jest.Mock).mockResolvedValueOnce({
      data: {
        success: true,
        already_requested: false,
        code: 'DELETION_REQUEST_QUEUED',
        request_id: 'del-req-order-1',
      },
      error: null,
    });

    const callOrder: string[] = [];
    const origClearCart = cartStore.clearAllLocalData.bind(cartStore);
    jest.spyOn(cartStore, 'clearAllLocalData').mockImplementation(async () => {
      callOrder.push('cart');
      return origClearCart();
    });
    const origClearReceipts = GuestReceiptStore.clearReceiptsForCustomer.bind(GuestReceiptStore);
    jest.spyOn(GuestReceiptStore, 'clearReceiptsForCustomer').mockImplementation(async (cid: string) => {
      callOrder.push('receipts');
      return origClearReceipts(cid);
    });
    (supabase.auth.signOut as jest.Mock).mockImplementationOnce(async () => {
      callOrder.push('signOut');
      return { error: null };
    });

    const result = await requestAccountDeletionWithCleanup('usr-del-1', 'Privacy request', {
      confirmDestructiveCleanup: true,
    });

    expect(result.success).toBe(true);
    expect(result.deletionSubmitted).toBe(true);
    expect(result.cleanupCompleted).toBe(true);

    // Sign-out occurred STRICTLY LAST after non-auth cleanup steps
    expect(callOrder.indexOf('cart')).toBeGreaterThanOrEqual(0);
    expect(callOrder.indexOf('receipts')).toBeGreaterThan(callOrder.indexOf('cart'));
    expect(callOrder.indexOf('signOut')).toBeGreaterThan(callOrder.indexOf('receipts'));

    expect(cartStore.getState().items).toEqual([]);
    expect(await AsyncStorage.getItem(CART_STORAGE_KEY)).toBeNull();
    expect(await GuestReceiptStore.getAllReceipts()).toEqual([]);
    expect(await AsyncStorage.getItem(PENDING_PAYSTACK_CONTEXT_KEY)).toBeNull();
    expect(await AsyncStorage.getItem(GUEST_ADDRESSES_STORAGE_KEY)).toBeNull();
    expect(await AsyncStorage.getItem(STORED_PUSH_TOKEN_KEY)).toBeNull();
    expect(await getAccountDeletionProgress()).toBeNull();

    // Operations session token strictly untouched
    expect(await AsyncStorage.getItem(appVariant.OPS_AUTH_STORAGE_KEY)).toBe(
      JSON.stringify({ access_token: 'ops-secret' })
    );
  });

  it('retries after local cleanup failure without duplicate audit_logs insertion and signs out only on success (P428-1)', async () => {
    await seedAllCustomerLocalData({ userId: 'usr-retry-1' });
    const deletionSpy = jest
      .spyOn(customerService, 'requestAccountDeletion')
      .mockResolvedValue({ success: true });
    jest.spyOn(GuestReceiptStore, 'clearReceiptsForCustomer').mockResolvedValueOnce(false);

    // Attempt 1: Server accepted request, SecureStore cleanup failed before signOut
    const attempt1 = await requestAccountDeletionWithCleanup('usr-retry-1', 'Privacy', {
      confirmDestructiveCleanup: true,
    });

    expect(attempt1.success).toBe(false);
    expect(attempt1.deletionSubmitted).toBe(true);
    expect(attempt1.cleanupCompleted).toBe(false);
    expect(attempt1.cleanup?.guestReceiptsCleared).toBe(false);
    expect(attempt1.cleanup?.authSessionCleared).toBe(false);
    // Supabase signOut did NOT run because required local cleanup failed
    expect(supabase.auth.signOut).not.toHaveBeenCalled();

    // Verify non-sensitive progress saved without credentials/tokens/secrets
    const rawProgress = await AsyncStorage.getItem(ACCOUNT_DELETION_PROGRESS_KEY);
    expect(rawProgress).not.toBeNull();
    expect(rawProgress).not.toContain('rcpt-secret-1');
    expect(rawProgress).not.toContain('ops-secret');

    // Attempt 2: Retry succeeds -> skips duplicate audit_logs insert, completes SecureStore wipe & signs out
    const attempt2 = await requestAccountDeletionWithCleanup('usr-retry-1', 'Privacy', {
      confirmDestructiveCleanup: true,
    });

    expect(attempt2.success).toBe(true);
    expect(attempt2.retriedFromSavedProgress).toBe(true);
    expect(attempt2.cleanupCompleted).toBe(true);
    expect(deletionSpy).toHaveBeenCalledTimes(1); // Zero duplicate audit_logs insertion!
    expect(supabase.auth.signOut).toHaveBeenCalledTimes(1);
    expect(await GuestReceiptStore.getAllReceipts()).toEqual([]);
    expect(await getAccountDeletionProgress()).toBeNull();
  });

  it('retries safely even after authentication has already been cleared on signOut failure/retry (P428-1)', async () => {
    await seedAllCustomerLocalData();
    const deletionSpy = jest
      .spyOn(customerService, 'requestAccountDeletion')
      .mockResolvedValue({ success: true });
    (supabase.auth.signOut as jest.Mock).mockResolvedValueOnce({
      error: { message: 'Temporary auth error' },
    });

    const first = await requestAccountDeletionWithCleanup('usr-signout-retry', 'Done', {
      confirmDestructiveCleanup: true,
    });
    expect(first.success).toBe(false);
    expect(first.deletionSubmitted).toBe(true);
    expect(first.cleanup?.cartCleared).toBe(true);
    expect(first.cleanup?.guestReceiptsCleared).toBe(true);
    expect(first.cleanup?.authSessionCleared).toBe(false);

    // Retry while signed-out/unauthenticated still completes without hitting audit_logs RLS again
    (supabase.auth.signOut as jest.Mock).mockResolvedValueOnce({ error: null });
    const retry = await requestAccountDeletionWithCleanup('usr-signout-retry', 'Done', {
      confirmDestructiveCleanup: true,
    });
    expect(retry.success).toBe(true);
    expect(retry.retriedFromSavedProgress).toBe(true);
    expect(deletionSpy).toHaveBeenCalledTimes(1);
  });

  it('re-runs destructive cleanup on retry so newly recreated cart items, addresses, and payment context are erased (P428-retry)', async () => {
    await seedAllCustomerLocalData({ userId: 'usr-recreate' });
    const deletionSpy = jest
      .spyOn(customerService, 'requestAccountDeletion')
      .mockResolvedValue({ success: true });
    jest.spyOn(GuestReceiptStore, 'clearReceiptsForCustomer').mockResolvedValueOnce(false);

    // Attempt 1: cart clears, SecureStore fails -> user stays signed in with checkpoint saved
    const first = await requestAccountDeletionWithCleanup('usr-recreate', 'Leave', {
      confirmDestructiveCleanup: true,
    });
    expect(first.success).toBe(false);
    expect(first.deletionSubmitted).toBe(true);
    expect(first.checkpointPersisted).toBe(true);
    expect(first.cleanup?.cartCleared).toBe(true);
    expect(first.cleanup?.guestReceiptsCleared).toBe(false);
    expect(supabase.auth.signOut).not.toHaveBeenCalled();

    // User continues using the app and recreates cart, guest address, and pending payment context
    await cartStore.addItem({
      id: 'new-item-after-fail',
      itemHash: 'hash-new-item',
      productId: 'prod-2',
      productName: 'Newly Added Pepperoni Pizza',
      categorySlug: 'pizza',
      imageUrl: null,
      basePrice: 11000,
      customizations: [],
      quantity: 2,
      unitPrice: 11000,
      lineTotal: 22000,
    });
    await AsyncStorage.setItem(
      GUEST_ADDRESSES_STORAGE_KEY,
      JSON.stringify([{ id: 'addr-recreated', detailed_address: 'Jaja Hall' }])
    );
    await savePendingPaymentContext({
      orderId: 'ord-recreated-1',
      orderNumber: 'AYP-NEW',
      reference: 'PAY-NEW-REF',
      ownershipScope: 'authenticated',
      ownerCustomerId: 'usr-recreate',
    });

    // Attempt 2: Retry MUST NOT skip newly recreated cart, address, or payment context!
    const retry = await requestAccountDeletionWithCleanup('usr-recreate', 'Leave', {
      confirmDestructiveCleanup: true,
      allowDiscardUnresolvedPayment: true,
    });

    expect(retry.success).toBe(true);
    expect(retry.retriedFromSavedProgress).toBe(true);
    expect(deletionSpy).toHaveBeenCalledTimes(1);
    expect(cartStore.getState().items).toEqual([]);
    expect(await AsyncStorage.getItem(CART_STORAGE_KEY)).toBeNull();
    expect(await AsyncStorage.getItem(GUEST_ADDRESSES_STORAGE_KEY)).toBeNull();
    expect(await AsyncStorage.getItem(PENDING_PAYSTACK_CONTEXT_KEY)).toBeNull();
    expect(await GuestReceiptStore.getAllReceipts()).toEqual([]);
    expect(supabase.auth.signOut).toHaveBeenCalledTimes(1);
  });

  it('makes checkpoint persistence failures observable BEFORE and AFTER deletion acceptance without claiming success (P428-checkpoint)', async () => {
    await seedAllCustomerLocalData();
    const deletionSpy = jest
      .spyOn(customerService, 'requestAccountDeletion')
      .mockResolvedValue({ success: true });

    // Case A: Pre-acceptance checkpoint write fails -> abort BEFORE calling server deletion
    jest
      .spyOn(AsyncStorage, 'setItem')
      .mockRejectedValueOnce(new Error('Storage full pre-accept'));

    const preFail = await requestAccountDeletionWithCleanup('usr-ckpt-fail', 'Privacy', {
      confirmDestructiveCleanup: true,
    });
    expect(preFail.success).toBe(false);
    expect(preFail.deletionSubmitted).toBe(false);
    expect(preFail.checkpointPersisted).toBe(false);
    expect(preFail.error).toContain('Storage full pre-accept');
    expect(deletionSpy).not.toHaveBeenCalled();
    expect(await GuestReceiptStore.getAllReceipts()).toHaveLength(2);

    // Case B: Preflight succeeds, server deletion succeeds, post-acceptance checkpoint write fails -> observable halt
    jest
      .spyOn(AsyncStorage, 'setItem')
      .mockResolvedValueOnce(undefined as any) // preflight deletionRequestAccepted: false succeeds
      .mockRejectedValueOnce(new Error('Storage failed post-accept')); // accepted: true checkpoint fails

    const postFail = await requestAccountDeletionWithCleanup('usr-ckpt-fail', 'Privacy', {
      confirmDestructiveCleanup: true,
    });
    expect(postFail.success).toBe(false);
    expect(postFail.deletionSubmitted).toBe(true);
    expect(postFail.cleanupCompleted).toBe(false);
    expect(postFail.checkpointPersisted).toBe(false);
    expect(postFail.error).toContain('Storage failed post-accept');
    expect(deletionSpy).toHaveBeenCalledTimes(1);
    expect(supabase.auth.signOut).not.toHaveBeenCalled();
    // FA-05: No stale deletionRequestAccepted: false residual marker survives failed post-accept write
    expect(await AsyncStorage.getItem(ACCOUNT_DELETION_PROGRESS_KEY)).toBeNull();
    expect(await getAccountDeletionProgress()).toBeNull();
  });

  it('handles stale pre-acceptance markers without skipping submission and fails safely on mid-cleanup checkpoint write error (FA-05)', async () => {
    await seedAllCustomerLocalData();
    const deletionSpy = jest
      .spyOn(customerService, 'requestAccountDeletion')
      .mockResolvedValue({ success: true });

    // Seed stale pre-acceptance (deletionRequestAccepted: false) marker left from an interrupted earlier run
    await AsyncStorage.setItem(
      ACCOUNT_DELETION_PROGRESS_KEY,
      JSON.stringify({
        userId: 'usr-mid-ckpt',
        deletionRequestAccepted: false,
        requestedAt: '2026-12-03T10:00:00.000Z',
        completedSteps: {
          cartCleared: false,
          pendingPaymentCleared: false,
          guestAddressesCleared: false,
          guestReceiptsCleared: false,
          pushTokenCleared: false,
          authSessionCleared: false,
        },
      })
    );

    // 1. Preflight succeeds (#1), 2. Post-acceptance succeeds (#2), 3. Mid-cleanup checkpoint update (#3) fails!
    jest
      .spyOn(AsyncStorage, 'setItem')
      .mockResolvedValueOnce(undefined as any)
      .mockResolvedValueOnce(undefined as any)
      .mockRejectedValueOnce(new Error('Disk read-only mid-cleanup'));

    const midFail = await requestAccountDeletionWithCleanup('usr-mid-ckpt', 'Privacy', {
      confirmDestructiveCleanup: true,
    });

    // Must NOT treat stale accepted:false marker as accepted -> server request still ran once
    expect(deletionSpy).toHaveBeenCalledTimes(1);
    expect(midFail.success).toBe(false);
    expect(midFail.deletionSubmitted).toBe(true);
    expect(midFail.cleanupCompleted).toBe(false);
    expect(midFail.checkpointPersisted).toBe(false);
    expect(midFail.cleanup?.failedSteps.some((s) => s.includes('checkpoint:Disk read-only mid-cleanup'))).toBe(true);
    // Must NOT sign out prematurely when mid-cleanup checkpoint fails
    expect(supabase.auth.signOut).not.toHaveBeenCalled();

    // Confirmed acceptance checkpoint (#2) IS still intact, so retry succeeds cleanly without duplicate audit_logs row
    const retry = await requestAccountDeletionWithCleanup('usr-mid-ckpt', 'Privacy', {
      confirmDestructiveCleanup: true,
    });
    expect(retry.success).toBe(true);
    expect(retry.retriedFromSavedProgress).toBe(true);
    expect(deletionSpy).toHaveBeenCalledTimes(1);
    expect(supabase.auth.signOut).toHaveBeenCalledTimes(1);
    expect(await AsyncStorage.getItem(ACCOUNT_DELETION_PROGRESS_KEY)).toBeNull();
  });

  it('does NOT report deletion success or wipe local data when server deletion RPC fails', async () => {
    await seedAllCustomerLocalData();
    (supabase.rpc as jest.Mock).mockResolvedValueOnce({
      data: null,
      error: { message: 'new row violates row-level security policy' },
    });

    const result = await requestAccountDeletionWithCleanup('usr-del-fail', 'Test failure', {
      confirmDestructiveCleanup: true,
    });

    expect(result.success).toBe(false);
    expect(result.deletionSubmitted).toBe(false);
    expect(result.cleanupCompleted).toBe(false);
    expect(supabase.auth.signOut).not.toHaveBeenCalled();
    expect(await GuestReceiptStore.getAllReceipts()).toHaveLength(2);
    expect(cartStore.getState().items).toHaveLength(1);
  });

  it('still clears local push token cache even when server push deactivation RPC is offline', async () => {
    await seedAllCustomerLocalData();
    jest.spyOn(customerService, 'requestAccountDeletion').mockResolvedValueOnce({ success: true });
    (supabase.rpc as jest.Mock).mockRejectedValueOnce(new Error('Network offline'));

    const result = await requestAccountDeletionWithCleanup('usr-offline-rpc', 'Offline test', {
      confirmDestructiveCleanup: true,
    });

    expect(result.success).toBe(true);
    expect(result.cleanupCompleted).toBe(true);
    expect(result.cleanup?.pushTokenCleared).toBe(true);
    expect(await AsyncStorage.getItem(STORED_PUSH_TOKEN_KEY)).toBeNull();
  });

  it('isolates Operations app mode by refusing customer local cleanup when running as Operations variant', async () => {
    await seedAllCustomerLocalData();
    jest.spyOn(appVariant, 'isOperationsApp').mockReturnValue(true);

    const cleanupRes = await clearCustomerLocalDataOnAccountDeletion();
    const deletionRes = await requestAccountDeletionWithCleanup('usr-123', undefined, {
      confirmDestructiveCleanup: true,
    });

    expect(cleanupRes.success).toBe(false);
    expect(cleanupRes.failedSteps).toContain('variantGuard');
    expect(deletionRes.success).toBe(false);
    expect(await AsyncStorage.getItem(appVariant.OPS_AUTH_STORAGE_KEY)).toBe(
      JSON.stringify({ access_token: 'ops-secret' })
    );
    expect(await GuestReceiptStore.getAllReceipts()).toHaveLength(2);
  });

  it('accurately inspects local cleanup impact & storage counts before deletion (P428-3)', async () => {
    (supabase.auth.getSession as jest.Mock).mockResolvedValue({
      data: { session: { user: { id: 'usr-del-1' } } },
      error: null,
    });
    await seedAllCustomerLocalData({ includePendingPayment: true, userId: 'usr-del-1' });
    const impact = await inspectCustomerLocalDataImpact('usr-del-1');
    expect(impact.guestReceiptCount).toBe(3);
    expect(impact.cartItemCount).toBe(1);
    expect(impact.hasSavedGuestAddresses).toBe(true);
    expect(impact.pendingPaymentContext?.orderId).toBe('ord-pending-1');
  });

  it('never automatically destroys GuestReceiptStore credentials on app start or reinstall reads', async () => {
    await GuestReceiptStore.saveReceipt('ord-reinstall-1', 'AYP-2001', 'tok-reinstall-1');

    const firstRead = await GuestReceiptStore.getAllReceipts();
    const singleRead = await GuestReceiptStore.getReceipt('ord-reinstall-1');
    const secondRead = await GuestReceiptStore.getAllReceipts();

    expect(firstRead).toHaveLength(1);
    expect(singleRead?.receiptToken).toBe('tok-reinstall-1');
    expect(secondRead).toHaveLength(1);
  });
});
