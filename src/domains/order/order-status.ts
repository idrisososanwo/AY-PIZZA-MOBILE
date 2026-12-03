/**
 * Centralized Order Status & Settlement Eligibility Helpers
 *
 * Single source of truth for determining whether an order has a verified,
 * server-settled payment and is eligible for customer tracking.
 */

import { OrderStatus } from '../../types/order';

/**
 * Post-settlement order statuses proven by backend `settle_order_payment`
 * and the `transition_order_status` state machine.
 *
 * Explicitly excludes unpaid/terminal-negative states:
 * DRAFT, PENDING_PAYMENT, CANCELLED, REFUNDED.
 */
export const PAID_ACTIVE_ORDER_STATUSES: readonly OrderStatus[] = [
  'PAID',
  'CONFIRMED',
  'ACCEPTED',
  'PREPARING',
  'READY_FOR_PICKUP',
  'IN_TRANSIT',
  'DELIVERED',
] as const;

const PAID_STATUS_SET = new Set<string>(PAID_ACTIVE_ORDER_STATUSES);

/**
 * Returns true if the supplied status proves the order has been authoritatively
 * settled and is eligible for customer order tracking.
 */
export function isPaidOrderStatus(status?: string | null): status is OrderStatus {
  if (!status || typeof status !== 'string') return false;
  return PAID_STATUS_SET.has(status.trim());
}
