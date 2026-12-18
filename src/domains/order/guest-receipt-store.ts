/**
 * AY Pizza — Guest Receipt Credential SecureStore Repository
 *
 * Implements hardware-backed, encrypted credential persistence for guest customer
 * order receipt tokens using Expo SecureStore (iOS Keychain / Android Keystore).
 *
 * Retention & Recovery Policy:
 * 1. Scenario A (App Restart / State Reset): Token was received by client and is
 *    restored securely from hardware-backed SecureStore.
 * 2. Scenario B (Lost Initial Response): Network dropped before client received token.
 *    SecureStore cannot recover a token it never received. Local recovery is impossible;
 *    server-side phone-number OTP recovery is required.
 * 3. Delivered & Cancelled Orders: Credentials MUST be retained so the customer can
 *    inspect order history, cancellation reasons, and refund status. Credentials
 *    are NEVER prematurely deleted upon cancellation.
 * 4. Cleanup: Credentials are pruned only when explicitly dismissed by the user or
 *    when the device exceeds maximum history capacity (FIFO max 20).
 * 5. Master Index Concurrency: All reads and writes to the master index are serialized
 *    via an internal async mutex to eliminate race conditions between concurrent saves/deletes.
 */

import * as SecureStore from 'expo-secure-store';

export type ReceiptOwnershipScope = 'guest' | 'authenticated';

export interface ReceiptOwnershipMetadata {
  ownershipScope: ReceiptOwnershipScope;
  ownerCustomerId: string | null;
}

export type ReceiptSessionContext =
  | { mode: 'guest'; customerId: null }
  | { mode: 'authenticated'; customerId: string };

export interface GuestReceiptRecord {
  orderId: string;
  orderNumber: string;
  receiptToken: string;
  savedAt: string;
  ownershipScope?: ReceiptOwnershipScope;
  ownerCustomerId?: string | null;
}

const INDEX_STORAGE_KEY = 'ay_pizza_guest_receipts_idx_v1';
const RECEIPT_KEY_PREFIX = 'ay_rcpt_';

/**
 * Builds a strictly typed ReceiptSessionContext from an optional customer ID.
 */
export function buildReceiptSessionContext(userId?: string | null): ReceiptSessionContext {
  if (typeof userId === 'string' && userId.trim().length > 0) {
    return { mode: 'authenticated', customerId: userId.trim() };
  }
  return { mode: 'guest', customerId: null };
}

/**
 * Validates that a ReceiptOwnershipMetadata object satisfies strict ownership invariants.
 * Returns normalized metadata or null if invalid/ambiguous (fail closed).
 */
export function validateReceiptOwnership(
  ownership?: Partial<ReceiptOwnershipMetadata> | null
): ReceiptOwnershipMetadata | null {
  if (!ownership || typeof ownership !== 'object') {
    return null;
  }

  if (ownership.ownershipScope === 'guest') {
    if (ownership.ownerCustomerId !== null) {
      return null;
    }
    return { ownershipScope: 'guest', ownerCustomerId: null };
  }

  if (ownership.ownershipScope === 'authenticated') {
    if (typeof ownership.ownerCustomerId !== 'string' || ownership.ownerCustomerId.trim().length === 0) {
      return null;
    }
    return {
      ownershipScope: 'authenticated',
      ownerCustomerId: ownership.ownerCustomerId.trim(),
    };
  }

  return null;
}

/**
 * Centralized, pure synchronous session-isolation check for a single receipt record.
 * Fails closed for legacy records (missing ownershipScope) and malformed combinations.
 */
export function isReceiptVisibleForSession(
  record: GuestReceiptRecord | null | undefined,
  session: ReceiptSessionContext
): boolean {
  if (!record || typeof record !== 'object') {
    return false;
  }

  const validOwnership = validateReceiptOwnership({
    ownershipScope: record.ownershipScope,
    ownerCustomerId: record.ownerCustomerId,
  });
  if (!validOwnership) {
    // Legacy or malformed record: fail closed
    return false;
  }

  if (session.mode === 'guest') {
    return validOwnership.ownershipScope === 'guest' && validOwnership.ownerCustomerId === null;
  }

  // Authenticated session: keep guest and authenticated receipt collections separate.
  // Authenticated receipts are visible strictly to the matching ownerCustomerId.
  if (validOwnership.ownershipScope === 'authenticated') {
    return validOwnership.ownerCustomerId === session.customerId;
  }

  return false;
}

/**
 * Synchronous filter helper so UI state never renders stale cross-session receipts.
 */
export function filterReceiptsForSession(
  records: GuestReceiptRecord[],
  session: ReceiptSessionContext
): GuestReceiptRecord[] {
  if (!Array.isArray(records)) {
    return [];
  }
  return records.filter((rec) => isReceiptVisibleForSession(rec, session));
}

/**
 * Sanitizes keys to meet SecureStore alphanumeric, '.', '-', '_' requirements.
 */
function getSecureStoreKey(orderId: string): string {
  const sanitized = orderId.replace(/[^a-zA-Z0-9._-]/g, '_');
  return `${RECEIPT_KEY_PREFIX}${sanitized}`;
}

export class GuestReceiptStore {
  // Internal async mutex to serialize all master index read-modify-write operations
  private static indexLock: Promise<any> = Promise.resolve();

  private static async withIndexLock<T>(fn: () => Promise<T>): Promise<T> {
    const previousLock = this.indexLock;
    let releaseLock: () => void;
    this.indexLock = new Promise<void>((resolve) => {
      releaseLock = resolve;
    });

    try {
      await previousLock;
      return await fn();
    } finally {
      releaseLock!();
    }
  }

  /**
   * Securely saves a receipt token in hardware-backed SecureStore with explicit ownership metadata.
   * Serializes index update using an async mutex to prevent concurrent write loss.
   * If ownership is provided, validates strict invariants and fails closed on invalid input.
   * Rejects overwriting an existing record that has a conflicting verified owner.
   */
  static async saveReceipt(
    orderId: string,
    orderNumber: string,
    receiptToken: string,
    ownership?: ReceiptOwnershipMetadata
  ): Promise<boolean> {
    if (!orderId || !receiptToken) {
      return false;
    }

    let validatedOwnership: ReceiptOwnershipMetadata | null = null;
    if (ownership !== undefined) {
      validatedOwnership = validateReceiptOwnership(ownership);
      if (!validatedOwnership) {
        // Fail closed: invalid or ambiguous ownership metadata must not be persisted
        return false;
      }
    }

    try {
      const trimmedOrderId = orderId.trim();
      const itemKey = getSecureStoreKey(trimmedOrderId);

      // Guard against overwriting an existing record with conflicting ownership
      if (validatedOwnership) {
        const existingRaw = await SecureStore.getItemAsync(itemKey);
        if (existingRaw) {
          try {
            const existing = JSON.parse(existingRaw) as GuestReceiptRecord;
            const existingOwnership = validateReceiptOwnership({
              ownershipScope: existing.ownershipScope,
              ownerCustomerId: existing.ownerCustomerId,
            });
            if (
              existingOwnership &&
              (existingOwnership.ownershipScope !== validatedOwnership.ownershipScope ||
                existingOwnership.ownerCustomerId !== validatedOwnership.ownerCustomerId)
            ) {
              return false;
            }
          } catch {
            // Corrupted existing record; allow overwrite with validated record
          }
        }
      }

      const record: GuestReceiptRecord = {
        orderId: trimmedOrderId,
        orderNumber: (orderNumber || '').trim(),
        receiptToken: receiptToken.trim(),
        savedAt: new Date().toISOString(),
        ...(validatedOwnership
          ? {
              ownershipScope: validatedOwnership.ownershipScope,
              ownerCustomerId: validatedOwnership.ownerCustomerId,
            }
          : {}),
      };

      await SecureStore.setItemAsync(itemKey, JSON.stringify(record));

      // Serialize index update via mutex
      await this.withIndexLock(async () => {
        const currentIdx = await this.getOrderIndex();
        if (!currentIdx.includes(trimmedOrderId)) {
          currentIdx.unshift(trimmedOrderId);
          // Retain max 20 recent orders on device (FIFO)
          const trimmedIdx = currentIdx.slice(0, 20);
          await SecureStore.setItemAsync(INDEX_STORAGE_KEY, JSON.stringify(trimmedIdx));
        }
      });

      return true;
    } catch {
      // Intentionally do not log receiptToken or sensitive parameters
      return false;
    }
  }

  /**
   * Retrieves a stored receipt token for a specific order.
   */
  static async getReceipt(orderId: string): Promise<GuestReceiptRecord | null> {
    if (!orderId) {
      return null;
    }

    try {
      const itemKey = getSecureStoreKey(orderId);
      const raw = await SecureStore.getItemAsync(itemKey);
      if (!raw) {
        return null;
      }
      return JSON.parse(raw) as GuestReceiptRecord;
    } catch {
      return null;
    }
  }

  /**
   * Restores all active guest receipts stored on the device.
   */
  static async getAllReceipts(): Promise<GuestReceiptRecord[]> {
    try {
      const index = await this.getOrderIndex();
      const records: GuestReceiptRecord[] = [];

      for (const orderId of index) {
        const itemKey = getSecureStoreKey(orderId);
        const raw = await SecureStore.getItemAsync(itemKey);
        if (raw) {
          try {
            const parsed = JSON.parse(raw) as GuestReceiptRecord;
            records.push(parsed);
          } catch {
            // Ignore corrupted individual entry
          }
        }
      }

      return records;
    } catch {
      return [];
    }
  }

  /**
   * Centralized session-scoped reader: returns only receipts visible to the given session.
   * Legacy and malformed records fail closed without being deleted or reassigned.
   */
  static async getVisibleReceiptsForSession(
    sessionOrUserId?: ReceiptSessionContext | string | null
  ): Promise<GuestReceiptRecord[]> {
    const session =
      sessionOrUserId && typeof sessionOrUserId === 'object'
        ? sessionOrUserId
        : buildReceiptSessionContext(sessionOrUserId);
    const all = await this.getAllReceipts();
    return filterReceiptsForSession(all, session);
  }

  /**
   * Centralized session-scoped single-receipt lookup.
   * Fails closed if the record is legacy/malformed or belongs to a different session/customer.
   */
  static async getReceiptForSession(
    orderId: string,
    sessionOrUserId?: ReceiptSessionContext | string | null
  ): Promise<GuestReceiptRecord | null> {
    const session =
      sessionOrUserId && typeof sessionOrUserId === 'object'
        ? sessionOrUserId
        : buildReceiptSessionContext(sessionOrUserId);
    const record = await this.getReceipt(orderId);
    if (!isReceiptVisibleForSession(record, session)) {
      return null;
    }
    return record;
  }

  /**
   * Removes a specific guest order receipt credential from SecureStore upon explicit user dismissal.
   * Note: Cancelled and delivered orders are NOT auto-deleted so the customer maintains receipt visibility.
   */
  static async removeReceipt(orderId: string): Promise<boolean> {
    if (!orderId) {
      return false;
    }

    try {
      const itemKey = getSecureStoreKey(orderId);
      await SecureStore.deleteItemAsync(itemKey);

      await this.withIndexLock(async () => {
        const currentIdx = await this.getOrderIndex();
        const updatedIdx = currentIdx.filter((id) => id !== orderId);
        await SecureStore.setItemAsync(INDEX_STORAGE_KEY, JSON.stringify(updatedIdx));
      });

      return true;
    } catch {
      return false;
    }
  }

  /**
   * Safely clears ONLY receipts belonging to the specified authenticated customer ID.
   * Preserves guest-owned receipts, other customers' receipts, and legacy/malformed records.
   * Serialized via the index mutex so unrelated index entries are never lost.
   */
  static async clearReceiptsForCustomer(customerId: string): Promise<boolean> {
    if (typeof customerId !== 'string' || customerId.trim().length === 0) {
      return false;
    }

    const targetCustomerId = customerId.trim();

    try {
      return await this.withIndexLock(async () => {
        const index = await this.getOrderIndex();
        const retainedOrderIds: string[] = [];
        let removedAny = false;

        for (const orderId of index) {
          const itemKey = getSecureStoreKey(orderId);
          const raw = await SecureStore.getItemAsync(itemKey);
          if (!raw) {
            retainedOrderIds.push(orderId);
            continue;
          }

          let shouldDelete = false;
          try {
            const parsed = JSON.parse(raw) as GuestReceiptRecord;
            const validOwnership = validateReceiptOwnership({
              ownershipScope: parsed.ownershipScope,
              ownerCustomerId: parsed.ownerCustomerId,
            });
            if (
              validOwnership &&
              validOwnership.ownershipScope === 'authenticated' &&
              validOwnership.ownerCustomerId === targetCustomerId
            ) {
              shouldDelete = true;
            }
          } catch {
            // Preserve unreadable/malformed record rather than deleting blindly
            shouldDelete = false;
          }

          if (shouldDelete) {
            await SecureStore.deleteItemAsync(itemKey);
            removedAny = true;
          } else {
            retainedOrderIds.push(orderId);
          }
        }

        if (removedAny) {
          if (retainedOrderIds.length === 0) {
            await SecureStore.deleteItemAsync(INDEX_STORAGE_KEY);
          } else {
            await SecureStore.setItemAsync(INDEX_STORAGE_KEY, JSON.stringify(retainedOrderIds));
          }
        }

        return true;
      });
    } catch {
      return false;
    }
  }

  /**
   * Safely clears all guest receipts from device SecureStore upon user request.
   */
  static async clearAllReceipts(): Promise<boolean> {
    try {
      return await this.withIndexLock(async () => {
        const index = await this.getOrderIndex();
        for (const orderId of index) {
          const itemKey = getSecureStoreKey(orderId);
          await SecureStore.deleteItemAsync(itemKey);
        }
        await SecureStore.deleteItemAsync(INDEX_STORAGE_KEY);
        return true;
      });
    } catch {
      return false;
    }
  }

  /**
   * Internal helper to fetch the list of active order IDs from SecureStore.
   */
  private static async getOrderIndex(): Promise<string[]> {
    try {
      const raw = await SecureStore.getItemAsync(INDEX_STORAGE_KEY);
      if (!raw) {
        return [];
      }
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
}
