/**
 * AY Pizza Operations — Delivery Courier (Rider) Service
 *
 * Dedicated domain service for delivery riders in the Operations app (`ng.aypizza.ops`).
 *
 * Enforces strict backend authorization contracts:
 * 1. Reads deliveries exclusively via the dedicated `get_rider_deliveries` RPC.
 *    - Never performs unrestricted direct SELECT queries against the `orders` table.
 *    - Respects backend privacy filtering (omitting financial totals and staff notes).
 * 2. Transitions order states strictly via the atomic `transition_order_status` RPC.
 *    - Permitted rider workflow: READY_FOR_PICKUP -> IN_TRANSIT -> DELIVERED.
 *    - Never performs direct UPDATE queries against the `orders` table.
 */

import { supabase } from '../../config/supabase';

export type RiderDeliveryStatus = 'READY_FOR_PICKUP' | 'IN_TRANSIT' | 'DELIVERED';

export interface RiderDeliveryItemCustomization {
  id: string;
  optionName: string;
}

export interface RiderDeliveryItem {
  id: string;
  productName: string;
  sizeName: string | null;
  quantity: number;
  halfSecondaryFlavor: string | null;
  flavors: string[] | null;
  specialInstructions: string | null;
  customizations: RiderDeliveryItemCustomization[];
}

export interface RiderDelivery {
  id: string;
  orderNumber: string;
  status: RiderDeliveryStatus;
  fulfillmentType: 'delivery';
  landmarkName: string | null;
  deliveryAddress: string | null;
  deliveryNotes: string | null;
  guestName: string | null;
  guestPhone: string | null;
  assignedRiderId: string;
  createdAt: string;
  acceptedAt: string | null;
  preparedAt: string | null;
  readyAt: string | null;
  inTransitAt: string | null;
  completedAt: string | null;
  items: RiderDeliveryItem[];
}

export interface GetRiderDeliveriesResult {
  success: boolean;
  riderId?: string;
  count: number;
  deliveries: RiderDelivery[];
  code?: string;
  message?: string;
}

export interface TransitionRiderDeliveryResult {
  success: boolean;
  orderId?: string;
  previousStatus?: string;
  newStatus?: string;
  version?: number;
  code?: string;
  message?: string;
}

export interface VerifyDeliveryCodeResult {
  success: boolean;
  orderId?: string;
  orderNumber?: string;
  previousStatus?: string;
  newStatus?: string;
  version?: number;
  verifiedAt?: string;
  remainingAttempts?: number;
  lockedUntil?: string | null;
  alreadyDelivered?: boolean;
  code?: string;
  message?: string;
}

export const PERMITTED_RIDER_STATUSES: readonly RiderDeliveryStatus[] = [
  'READY_FOR_PICKUP',
  'IN_TRANSIT',
  'DELIVERED',
] as const;

/**
 * Fetches deliveries assigned specifically to the current authenticated rider.
 * Calls the `get_rider_deliveries` RPC. Never queries public.orders directly.
 */
export async function fetchRiderDeliveries(
  statuses: RiderDeliveryStatus[] = ['READY_FOR_PICKUP', 'IN_TRANSIT', 'DELIVERED']
): Promise<GetRiderDeliveriesResult> {
  try {
    const { data, error } = await (supabase.rpc as any)('get_rider_deliveries', {
      p_statuses: statuses,
    });

    if (error) {
      // If RPC is missing in remote database, provide a clear operational message
      const isMissingRpc =
        error.code === 'PGRST202' ||
        error.message?.includes('could not find the function') ||
        error.message?.includes('function public.get_rider_deliveries');

      return {
        success: false,
        count: 0,
        deliveries: [],
        code: isMissingRpc ? 'MIGRATION_PENDING' : error.code || 'RPC_ERROR',
        message: isMissingRpc
          ? 'Rider delivery service is awaiting backend migration deployment (Phase 2.1).'
          : error.message || 'Failed to load assigned deliveries from server.',
      };
    }

    if (!data || data.success === false) {
      return {
        success: false,
        count: 0,
        deliveries: [],
        code: data?.code || 'FETCH_FAILED',
        message: data?.message || 'Access denied or unable to retrieve deliveries.',
      };
    }

    const rawDeliveries = Array.isArray(data.deliveries) ? data.deliveries : [];
    const deliveries: RiderDelivery[] = rawDeliveries.map((d: any) => ({
      id: d.id,
      orderNumber: d.orderNumber || d.order_number || '',
      status: d.status as RiderDeliveryStatus,
      fulfillmentType: 'delivery',
      landmarkName: d.landmarkName || d.landmark_name || null,
      deliveryAddress: d.deliveryAddress || d.delivery_address || null,
      deliveryNotes: d.deliveryNotes || d.delivery_notes || null,
      guestName: d.guestName || d.guest_name || null,
      guestPhone: d.guestPhone || d.guest_phone || null,
      assignedRiderId: d.assignedRiderId || d.assigned_rider_id || '',
      createdAt: d.createdAt || d.created_at || '',
      acceptedAt: d.acceptedAt || d.accepted_at || null,
      preparedAt: d.preparedAt || d.prepared_at || null,
      readyAt: d.readyAt || d.ready_at || null,
      inTransitAt: d.inTransitAt || d.in_transit_at || null,
      completedAt: d.completedAt || d.completed_at || null,
      items: Array.isArray(d.items)
        ? d.items.map((i: any) => ({
            id: i.id,
            productName: i.productName || i.product_name || 'Item',
            sizeName: i.sizeName || i.size_name || null,
            quantity: Number(i.quantity) || 1,
            halfSecondaryFlavor: i.halfSecondaryFlavor || i.half_secondary_flavor || null,
            flavors: i.flavors || null,
            specialInstructions: i.specialInstructions || i.special_instructions || null,
            customizations: Array.isArray(i.customizations)
              ? i.customizations.map((c: any) => ({
                  id: c.id,
                  optionName: c.optionName || c.option_name || '',
                }))
              : [],
          }))
        : [],
    }));

    return {
      success: true,
      riderId: data.riderId,
      count: deliveries.length,
      deliveries,
    };
  } catch (err: any) {
    return {
      success: false,
      count: 0,
      deliveries: [],
      code: 'NETWORK_ERROR',
      message: err?.message || 'Network connection error while fetching deliveries.',
    };
  }
}

/**
 * Transitions an assigned delivery order from READY_FOR_PICKUP to IN_TRANSIT.
 * Called when rider collects the order from the store kitchen counter.
 */
export async function startRiderDelivery(
  orderId: string,
  expectedCurrentStatus: RiderDeliveryStatus = 'READY_FOR_PICKUP'
): Promise<TransitionRiderDeliveryResult> {
  return transitionRiderOrderStatus({
    orderId,
    targetStatus: 'IN_TRANSIT',
    expectedCurrentStatus,
  });
}

/**
 * Validates the customer's 4-digit delivery verification code (or legacy 6-digit active code)
 * server-side via the atomic `verify_delivery_code` RPC and transitions the delivery order
 * from IN_TRANSIT to DELIVERED.
 */
export async function verifyDeliveryCode(
  orderId: string,
  code: string,
  expectedCurrentStatus: RiderDeliveryStatus = 'IN_TRANSIT'
): Promise<VerifyDeliveryCodeResult> {
  if (!orderId || orderId.trim() === '') {
    return {
      success: false,
      code: 'INVALID_ORDER_ID',
      message: 'Valid delivery order ID is required.',
    };
  }

  const sanitizedCode = (code || '').replace(/\s+/g, '');
  if (!/^(\d{4}|\d{6})$/.test(sanitizedCode)) {
    return {
      success: false,
      code: 'INVALID_CODE_FORMAT',
      message: "Enter the customer's 4-digit numeric delivery code (or 6-digit legacy code).",
    };
  }

  try {
    const { data, error } = await (supabase.rpc as any)('verify_delivery_code', {
      p_order_id: orderId,
      p_code: sanitizedCode,
      p_expected_current_status: expectedCurrentStatus,
    });

    if (error) {
      const isMissingRpc =
        error.code === 'PGRST202' ||
        error.message?.includes('could not find the function') ||
        error.message?.includes('function public.verify_delivery_code');

      return {
        success: false,
        code: isMissingRpc ? 'MIGRATION_PENDING' : error.code || 'RPC_ERROR',
        message: isMissingRpc
          ? 'Delivery code verification requires deploying the latest backend migration.'
          : error.message || 'Failed to validate delivery verification code.',
      };
    }

    if (!data || data.success === false) {
      return {
        success: false,
        code: data?.code || 'VERIFICATION_FAILED',
        message: data?.message || 'Delivery code verification failed.',
        remainingAttempts:
          typeof data?.remaining_attempts === 'number' ? data.remaining_attempts : undefined,
        lockedUntil: data?.locked_until ?? null,
        alreadyDelivered: Boolean(data?.already_delivered),
      };
    }

    return {
      success: true,
      orderId: data.order_id ?? data.orderId ?? orderId,
      orderNumber: data.order_number ?? data.orderNumber,
      previousStatus: data.previous_status ?? data.previousStatus ?? 'IN_TRANSIT',
      newStatus: data.new_status ?? data.newStatus ?? 'DELIVERED',
      version: data.version,
      verifiedAt: data.verified_at ?? data.verifiedAt,
    };
  } catch (err: any) {
    return {
      success: false,
      code: 'NETWORK_ERROR',
      message: `Delivery was not marked complete (${err?.message || 'network error'}). Please check your connection and retry.`,
    };
  }
}

/**
 * Legacy helper invoking `transition_order_status` directly.
 * Note: For delivery orders, PostgreSQL rejects rider DELIVERED transitions without prior code verification.
 */
export async function completeRiderDelivery(
  orderId: string,
  expectedCurrentStatus: RiderDeliveryStatus = 'IN_TRANSIT'
): Promise<TransitionRiderDeliveryResult> {
  return transitionRiderOrderStatus({
    orderId,
    targetStatus: 'DELIVERED',
    expectedCurrentStatus,
  });
}

/**
 * Internal helper executing the server-side `transition_order_status` RPC.
 */
async function transitionRiderOrderStatus(params: {
  orderId: string;
  targetStatus: RiderDeliveryStatus;
  expectedCurrentStatus?: RiderDeliveryStatus;
}): Promise<TransitionRiderDeliveryResult> {
  const { orderId, targetStatus, expectedCurrentStatus } = params;

  // Client-side validation: Rider state machine is strictly READY_FOR_PICKUP -> IN_TRANSIT -> DELIVERED
  if (targetStatus !== 'IN_TRANSIT' && targetStatus !== 'DELIVERED') {
    return {
      success: false,
      code: 'INVALID_RIDER_ACTION',
      message: 'Riders can only mark deliveries as IN_TRANSIT or DELIVERED.',
    };
  }

  try {
    const { data, error } = await (supabase.rpc as any)('transition_order_status', {
      p_order_id: orderId,
      p_target_status: targetStatus,
      p_reason: null,
      p_notes: null,
      p_expected_current_status: expectedCurrentStatus || null,
    });

    if (error) {
      return {
        success: false,
        code: error.code || 'RPC_ERROR',
        message: error.message || 'Failed to update delivery status on server.',
      };
    }

    if (!data || data.success === false) {
      return {
        success: false,
        code: data?.code || 'TRANSITION_FAILED',
        message: data?.message || 'Server rejected the delivery status update.',
      };
    }

    return {
      success: true,
      orderId: data.order_id ?? data.orderId,
      previousStatus: data.previous_status ?? data.old_status ?? data.previousStatus,
      newStatus: data.new_status ?? data.newStatus ?? targetStatus,
      version: data.version,
    };
  } catch (err: any) {
    return {
      success: false,
      code: 'NETWORK_ERROR',
      message: err?.message || 'Network error while updating delivery status.',
    };
  }
}

