/**
 * Kitchen Display System (KDS) & Staff Order Management Interface
 * AY Pizza, Opposite King Jaja Hall, UNILAG, Lagos, Nigeria.
 * Responsive for kitchen tablet, counter monitor, and mobile staff view.
 */

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Modal,
  TextInput,
  Alert,
  Platform,
  Vibration,
} from 'react-native';
import { Colors } from '../constants/colors';
import { Palette, Spacing, Radius } from '../theme/tokens';
import { OrderStatus } from '../types/order';
import { UserRole } from '../types/auth';
import { KdsOrder, KdsLane } from '../domains/kds/kds-types';
import {
  kdsService,
  KdsConnectionState,
  VerifyPickupCodeResult,
} from '../domains/kds/kds-service';
import { hasPermission } from '../domains/auth/auth-service';
import { maskPhoneNumber } from '../utils/privacy';
import { PickupVerificationModal } from './ops/PickupVerificationModal';

// UUID format validator (36-character hexadecimal standard)
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidUuid(id: string): boolean {
  return UUID_REGEX.test(id.trim());
}

interface Props {
  currentRole?: UserRole;
  onClose?: () => void;
}

export function KitchenDisplaySystem({ currentRole = 'kitchen', onClose }: Props) {
  const [orders, setOrders] = useState<KdsOrder[]>([]);
  const [connectionState, setConnectionState] = useState<KdsConnectionState>('DISCONNECTED');
  const [isLoading, setIsLoading] = useState(true);
  const [activeLane, setActiveLane] = useState<KdsLane>('incoming');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(() => Date.now());

  // Rejection modal state
  const [rejectionModalVisible, setRejectionModalVisible] = useState(false);
  const [orderToReject, setOrderToReject] = useState<KdsOrder | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [rejectionError, setRejectionError] = useState<string | null>(null);

  // Staff notes modal state
  const [notesModalVisible, setNotesModalVisible] = useState(false);
  const [orderForNotes, setOrderForNotes] = useState<KdsOrder | null>(null);
  const [staffNotesText, setStaffNotesText] = useState('');

  // Dispatch / rider assignment modal state
  const [dispatchModalVisible, setDispatchModalVisible] = useState(false);
  const [orderForDispatch, setOrderForDispatch] = useState<KdsOrder | null>(null);
  const [riderIdInput, setRiderIdInput] = useState('');
  const [dispatchNotes, setDispatchNotes] = useState('');
  const [dispatchError, setDispatchError] = useState<string | null>(null);
  const [isAssigningRider, setIsAssigningRider] = useState(false);

  // Counter pickup verification modal state (appended after index 19 to preserve hook order)
  const [orderForPickupVerification, setOrderForPickupVerification] = useState<KdsOrder | null>(null);

  // Audio chime generator using Web Audio API (when running in web/browser)
  const playChime = useCallback(() => {
    if (!soundEnabled) return;
    try {
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        const AudioContext = (window as any).AudioContext || (window as any).webkitAudioContext;
        if (AudioContext) {
          const ctx = new AudioContext();
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
          osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.15); // A5
          gain.gain.setValueAtTime(0.3, ctx.currentTime);
          gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.4);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start();
          osc.stop(ctx.currentTime + 0.45);
        }
      } else {
        // Native tablet / mobile alert fallback
        Vibration.vibrate([0, 200, 80, 200]);
      }
    } catch {
      // Audio/vibration policy fallback
    }
  }, [soundEnabled]);

  // Initial load and Realtime setup
  useEffect(() => {
    let isMounted = true;

    async function initKds() {
      setIsLoading(true);
      await kdsService.fetchActiveOrders([
        'CONFIRMED',
        'ACCEPTED',
        'PREPARING',
        'READY_FOR_PICKUP',
        'IN_TRANSIT',
        'DELIVERED',
        'CANCELLED',
      ]);
      if (isMounted) setIsLoading(false);
    }

    initKds();

    // Subscribe to order store updates
    const unsubOrders = kdsService.subscribe((list) => {
      if (isMounted) setOrders(list);
    });

    // Subscribe to connection state
    const unsubConnection = kdsService.subscribeConnection((state) => {
      if (isMounted) setConnectionState(state);
    });

    // Subscribe to Realtime events with audio chime
    const unsubRealtime = kdsService.subscribeToRealtime((newOrder) => {
      if (isMounted) {
        playChime();
      }
    });

    // Timer tick to update elapsed times every 30 seconds
    const interval = setInterval(() => {
      if (isMounted) setCurrentTime(Date.now());
    }, 30000);

    return () => {
      isMounted = false;
      unsubOrders();
      unsubConnection();
      unsubRealtime();
      kdsService.disconnect();
      clearInterval(interval);
    };
  }, [playChime]);

  const activeRole: UserRole = currentRole;

  // Group orders into KDS lanes
  const laneOrders = useMemo(() => {
    const incoming: KdsOrder[] = [];
    const accepted: KdsOrder[] = [];
    const preparing: KdsOrder[] = [];
    const ready: KdsOrder[] = [];
    const transit: KdsOrder[] = [];
    const completed: KdsOrder[] = [];
    const cancelled: KdsOrder[] = [];

    for (const order of orders) {
      switch (order.status) {
        case 'CONFIRMED':
          incoming.push(order);
          break;
        case 'ACCEPTED':
          accepted.push(order);
          break;
        case 'PREPARING':
          preparing.push(order);
          break;
        case 'READY_FOR_PICKUP':
          ready.push(order);
          break;
        case 'IN_TRANSIT':
          transit.push(order);
          break;
        case 'DELIVERED':
          completed.push(order);
          break;
        case 'CANCELLED':
          cancelled.push(order);
          break;
      }
    }

    // Sort by created_at ascending (oldest orders first for priority)
    const sorter = (a: KdsOrder, b: KdsOrder) =>
      new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();

    incoming.sort(sorter);
    accepted.sort(sorter);
    preparing.sort(sorter);
    ready.sort(sorter);
    transit.sort(sorter);

    // Completed & Cancelled show most recent first
    const recentSorter = (a: KdsOrder, b: KdsOrder) =>
      new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    completed.sort(recentSorter);
    cancelled.sort(recentSorter);

    return { incoming, accepted, preparing, ready, transit, completed, cancelled };
  }, [orders]);

  // Calculate elapsed time formatted and urgency
  const getElapsedInfo = (createdAtIso: string) => {
    const elapsedMinutes = Math.floor(
      (currentTime - new Date(createdAtIso).getTime()) / 60000
    );

    let badgeColor: string = Colors.status.paid; // Normal green
    let urgencyLabel = 'On Track';

    if (elapsedMinutes >= 25) {
      badgeColor = Colors.status.cancelled; // Urgent red
      urgencyLabel = 'URGENT';
    } else if (elapsedMinutes >= 15) {
      badgeColor = Colors.status.preparing; // Warning orange
      urgencyLabel = 'Delayed';
    }

    return {
      text: elapsedMinutes < 1 ? 'Just now' : `${elapsedMinutes}m ago`,
      badgeColor,
      urgencyLabel,
      elapsedMinutes,
    };
  };

  // Staff Transition Handler
  const handleTransition = async (
    order: KdsOrder,
    targetStatus: OrderStatus,
    reason?: string,
    notes?: string
  ) => {
    setActionLoadingId(order.id);
    try {
      const res = await kdsService.transitionOrderStatus({
        orderId: order.id,
        targetStatus,
        reason,
        notes,
        expectedCurrentStatus: order.status,
      });

      if (!res.success) {
        Alert.alert('Action Failed', res.message || 'Could not update order.');
      }
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Network error occurred.');
    } finally {
      setActionLoadingId(null);
    }
  };

  // Rejection modal handlers
  const handleOpenRejection = (order: KdsOrder) => {
    if (!hasPermission(activeRole, 'REJECT_ORDER')) return;
    setOrderToReject(order);
    setRejectionReason('');
    setRejectionError(null);
    setRejectionModalVisible(true);
  };

  const handleConfirmRejection = async () => {
    if (!orderToReject) return;
    if (!hasPermission(activeRole, 'REJECT_ORDER')) {
      Alert.alert('Permission Denied', 'Your staff role is not authorized to reject orders.');
      return;
    }

    await handleTransition(orderToReject, 'CANCELLED', rejectionReason.trim());
    setRejectionModalVisible(false);
    setOrderToReject(null);
  };

  // Staff notes modal handlers
  const handleOpenNotes = (order: KdsOrder) => {
    setOrderForNotes(order);
    setStaffNotesText(order.staffNotes || '');
    setNotesModalVisible(true);
  };

  const handleSaveNotes = async () => {
    if (!orderForNotes) return;
    await handleTransition(
      orderForNotes,
      orderForNotes.status,
      undefined,
      staffNotesText.trim()
    );
    setNotesModalVisible(false);
    setOrderForNotes(null);
  };

  const handleOpenPickupVerification = (order: KdsOrder) => {
    if (!hasPermission(activeRole, 'COMPLETE_ORDER_HANDOVER')) {
      Alert.alert('Permission Denied', 'Only counter or management staff can verify pickup collection.');
      return;
    }
    if (order.fulfillmentType !== 'pickup') {
      return;
    }
    setOrderForPickupVerification(order);
  };

  const handlePickupVerified = (order: KdsOrder, _result: VerifyPickupCodeResult) => {
    setOrderForPickupVerification(null);
    Alert.alert('Collection Verified', `Order #${order.orderNumber} has been marked collected.`);
  };

  // Courier dispatch handlers
  const handleOpenDispatch = (order: KdsOrder) => {
    if (!hasPermission(activeRole, 'COMPLETE_ORDER_HANDOVER')) {
      Alert.alert('Permission Denied', 'Your staff role is not authorized to dispatch orders.');
      return;
    }
    setOrderForDispatch(order);
    setRiderIdInput(order.assignedRiderId || '');
    setDispatchNotes('');
    setDispatchError(null);
    setDispatchModalVisible(true);
  };

  const handleConfirmDispatch = async () => {
    if (!orderForDispatch) return;
    if (!hasPermission(activeRole, 'COMPLETE_ORDER_HANDOVER')) {
      Alert.alert('Permission Denied', 'Your staff role is not authorized to dispatch orders.');
      return;
    }

    const trimmedInput = riderIdInput.trim();
    const currentAssigned = orderForDispatch.assignedRiderId;
    let orderToDispatch = orderForDispatch;

    // Check if order already has an assigned rider and input matches or is empty (safe retry)
    const isUsingExistingAssignment = Boolean(
      currentAssigned && (!trimmedInput || trimmedInput === currentAssigned)
    );

    if (!isUsingExistingAssignment) {
      if (!trimmedInput) {
        setDispatchError('A valid Courier UUID is required to dispatch delivery orders.');
        return;
      }

      if (!isValidUuid(trimmedInput)) {
        setDispatchError('Invalid UUID format. Please enter a valid 36-character Courier UUID.');
        return;
      }

      // Valid UUID syntax, now call authoritative backend assignment RPC
      setIsAssigningRider(true);
      setDispatchError(null);
      try {
        const assignRes = await kdsService.assignOrderRider({
          orderId: orderForDispatch.id,
          riderId: trimmedInput,
          notes: dispatchNotes.trim() || undefined,
        });

        if (!assignRes.success) {
          setDispatchError(assignRes.message || 'Failed to assign rider to order.');
          setIsAssigningRider(false);
          return;
        }

        // Successfully assigned! Update state so order reflects it
        orderToDispatch = {
          ...orderForDispatch,
          assignedRiderId: trimmedInput,
        };
        setOrderForDispatch(orderToDispatch);
      } catch (err: any) {
        setDispatchError(err?.message || 'Error communicating with rider assignment service.');
        setIsAssigningRider(false);
        return;
      }
      setIsAssigningRider(false);
    }

    // Attempt transition to IN_TRANSIT only after rider assignment is confirmed
    setDispatchModalVisible(false);
    await handleTransition(
      orderToDispatch,
      'IN_TRANSIT',
      undefined,
      dispatchNotes.trim() || undefined
    );
    setOrderForDispatch(null);
  };

  const currentLaneOrders = laneOrders[activeLane] || [];

  return (
    <View style={styles.container}>
      {/* Compact KDS Header Bar */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text style={styles.headerTitle}>AY PIZZA KDS</Text>
          <View style={styles.roleBadgeContainer}>
            <Text style={styles.roleBadgeText}>ROLE: {currentRole.toUpperCase()}</Text>
          </View>
        </View>

        <View style={styles.headerRight}>
          {/* Connection Status Pill */}
          <View
            style={[
              styles.connectionPill,
              connectionState === 'CONNECTED'
                ? styles.pillConnected
                : styles.pillReconnecting,
            ]}
          >
            <View
              style={[
                styles.dot,
                {
                  backgroundColor:
                    connectionState === 'CONNECTED'
                      ? Palette.statusSuccess
                      : Palette.goldenOrange,
                },
              ]}
            />
            <Text style={styles.connectionText}>
              {connectionState === 'CONNECTED' ? 'LIVE' : 'SYNCING'}
            </Text>
          </View>

          {/* Sound Toggle */}
          <TouchableOpacity
            style={[styles.headerIconButton, soundEnabled && styles.headerIconButtonActive]}
            onPress={() => setSoundEnabled(!soundEnabled)}
            accessibilityRole="button"
            accessibilityLabel={soundEnabled ? 'Mute sound alerts' : 'Enable sound alerts'}
            hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
          >
            <Text style={styles.headerIconText}>{soundEnabled ? '🔔' : '🔕'}</Text>
          </TouchableOpacity>

          {/* Refresh / Sync Button */}
          <TouchableOpacity
            style={styles.headerIconButton}
            onPress={() =>
              kdsService.fetchActiveOrders([
                'CONFIRMED',
                'ACCEPTED',
                'PREPARING',
                'READY_FOR_PICKUP',
                'IN_TRANSIT',
                'DELIVERED',
                'CANCELLED',
              ])
            }
            accessibilityRole="button"
            accessibilityLabel="Refresh kitchen orders"
            hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
          >
            <Text style={styles.headerIconText}>↻</Text>
          </TouchableOpacity>

          {/* Close Button */}
          {onClose && (
            <TouchableOpacity
              style={styles.closeIconButton}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close kitchen display and sign out"
              hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
            >
              <Text style={styles.closeIconText}>✕</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Responsive Horizontal Lanes Navigation Bar */}
      <View style={styles.laneBar}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.laneScrollContent}
        >
          {([
            { key: 'incoming' as KdsLane, step: 1, label: 'Incoming', count: laneOrders.incoming.length, alertBadge: laneOrders.incoming.length > 0 },
            { key: 'accepted' as KdsLane, step: 2, label: 'Accepted', count: laneOrders.accepted.length },
            { key: 'preparing' as KdsLane, step: 3, label: 'In Oven', count: laneOrders.preparing.length },
            { key: 'ready' as KdsLane, step: 4, label: 'Ready / Dispatch', count: laneOrders.ready.length },
            { key: 'transit' as KdsLane, step: 5, label: 'In Transit', count: laneOrders.transit.length },
            { key: 'completed' as KdsLane, step: 6, label: 'Handed Over', count: laneOrders.completed.length },
            { key: 'cancelled' as KdsLane, step: 7, label: 'Cancelled', count: laneOrders.cancelled.length },
          ]).map((lane) => {
            const isActive = activeLane === lane.key;
            return (
              <TouchableOpacity
                key={lane.key}
                style={[
                  styles.laneTab,
                  isActive && styles.laneTabActive,
                ]}
                onPress={() => setActiveLane(lane.key)}
                accessibilityRole="tab"
                accessibilityState={{ selected: isActive }}
                accessibilityLabel={`${lane.step}. ${lane.label}, ${lane.count} orders`}
              >
                <Text
                  style={[
                    styles.laneTabText,
                    isActive && styles.laneTabTextActive,
                  ]}
                  numberOfLines={1}
                >
                  {`${lane.step}. ${lane.label}`}
                </Text>
                <View
                  style={[
                    styles.laneCountBadge,
                    isActive && styles.laneCountBadgeActive,
                    lane.alertBadge && styles.laneCountBadgeAlert,
                  ]}
                >
                  <Text
                    style={[
                      styles.laneCountText,
                      isActive && styles.laneCountTextActive,
                      lane.alertBadge && styles.laneCountTextAlert,
                    ]}
                  >
                    {lane.count}
                  </Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Main Lane Content */}
      {isLoading ? (
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={Colors.neon} />
          <Text style={styles.loadingText}>Connecting to AY Pizza Live Kitchen Queue...</Text>
        </View>
      ) : currentLaneOrders.length === 0 ? (
        <View style={styles.centerContainer}>
          <Text style={styles.emptyLaneTitle}>No orders in this lane</Text>
          <Text style={styles.emptyLaneSubtitle}>
            {activeLane === 'incoming'
              ? 'New confirmed orders from mobile customers will appear here in real time.'
              : 'All caught up! Orders move here as kitchen staff transitions them.'}
          </Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.ordersGrid}>
          {currentLaneOrders.map((order) => {
            const elapsed = getElapsedInfo(order.createdAt);
            const isActionLoading = actionLoadingId === order.id;
            const items = Array.isArray(order.items) ? order.items : [];

            return (
              <View key={order.id} style={styles.orderCard}>
                {/* 1. Order Header: Number & Elapsed Timer */}
                <View style={styles.cardHeader}>
                  <View style={styles.cardHeaderInfo}>
                    <Text style={styles.orderNumber} numberOfLines={1}>{order.orderNumber}</Text>
                  </View>

                  <View style={styles.timerContainer}>
                    <View
                      style={[
                        styles.timerBadge,
                        { borderColor: elapsed.badgeColor },
                      ]}
                    >
                      <Text style={[styles.timerText, { color: elapsed.badgeColor }]}>
                        ⏱ {elapsed.text}
                      </Text>
                    </View>
                    {elapsed.urgencyLabel === 'URGENT' && (
                      <Text style={styles.urgentLabel}>PRIORITY</Text>
                    )}
                  </View>
                </View>

                {/* 2. Subordinate Customer Identification Row */}
                <View style={styles.customerRow}>
                  <Text style={styles.customerName} numberOfLines={1} ellipsizeMode="tail">
                    👤 {order.guestName || 'Customer'}{' '}
                    {order.guestPhone ? `(${maskPhoneNumber(order.guestPhone)})` : ''}
                  </Text>
                </View>

                {/* 3. Actual Food Items (Primary Operational Info) */}
                <View style={styles.itemsSection}>
                  <Text style={styles.sectionHeader}>ITEMS ({items.length})</Text>
                  {items.length === 0 ? (
                    <View style={styles.emptyItemsWarningBox}>
                      <Text style={styles.emptyItemsWarningText}>
                        ⚠️ No food items recorded — contact Counter/Admin
                      </Text>
                    </View>
                  ) : (
                    items.map((item, idx) => (
                      <View key={item.id || idx} style={styles.itemRow}>
                        <View style={styles.itemQuantityBadge}>
                          <Text style={styles.itemQuantityText}>{item.quantity}x</Text>
                        </View>

                        <View style={styles.itemDetails}>
                          <Text style={styles.itemName}>
                            {item.productName}
                            {item.sizeName ? ` (${item.sizeName})` : ''}
                          </Text>

                          {/* Secondary Half & Half Flavor */}
                          {item.halfSecondaryFlavor ? (
                            <View style={styles.halfHalfBox}>
                              <Text style={styles.halfHalfText}>
                                🍕 Half: {item.halfSecondaryFlavor}
                              </Text>
                            </View>
                          ) : null}

                          {/* Customizations / Toppings */}
                          {item.customizations && item.customizations.length > 0 && (
                            <Text style={styles.customizationsText}>
                              + {item.customizations.map((c) => c.optionName).join(', ')}
                            </Text>
                          )}

                          {/* Special Instructions */}
                          {item.specialInstructions ? (
                            <Text style={styles.instructionsText}>
                              Note: &quot;{item.specialInstructions}&quot;
                            </Text>
                          ) : null}
                        </View>
                      </View>
                    ))
                  )}
                </View>

                {/* 4. Fulfillment and Payment Info */}
                <View style={styles.infoRow}>
                  <View
                    style={[
                      styles.fulfillmentBadge,
                      order.fulfillmentType === 'delivery'
                        ? styles.badgeDelivery
                        : styles.badgePickup,
                    ]}
                  >
                    <Text
                      style={[
                        styles.fulfillmentBadgeText,
                        order.fulfillmentType === 'pickup' && styles.badgePickupText,
                      ]}
                    >
                      {order.fulfillmentType === 'delivery'
                        ? '🛵 DELIVERY'
                        : '🏪 COUNTER PICKUP'}
                    </Text>
                  </View>

                  <View style={styles.paymentBadge}>
                    <Text style={styles.paymentBadgeText}>✓ PAID ₦{order.total.toLocaleString()}</Text>
                  </View>
                </View>

                {/* 5. Delivery Destination or Counter Pickup Box */}
                {order.fulfillmentType === 'delivery' ? (
                  <View style={styles.destinationBox}>
                    <Text style={styles.destinationTitle}>Deliver to:</Text>
                    <Text style={styles.destinationAddress}>
                      {order.landmarkName || 'UNILAG Campus'} — {order.deliveryAddress || ''}
                    </Text>
                    {order.deliveryNotes ? (
                      <Text style={styles.destinationNotes}>
                        Notes: {order.deliveryNotes}
                      </Text>
                    ) : null}
                  </View>
                ) : (
                  <View style={styles.pickupBox}>
                    <Text style={styles.pickupBoxTitle}>COUNTER PICKUP</Text>
                    <Text style={styles.pickupBoxText}>
                      Customer collects order at the AY Pizza counter.
                    </Text>
                  </View>
                )}

                {/* Staff Notes if any */}
                {order.staffNotes ? (
                  <View style={styles.notesBox}>
                    <Text style={styles.notesTitle}>Kitchen Notes:</Text>
                    <Text style={styles.notesContent}>{order.staffNotes}</Text>
                  </View>
                ) : null}

                {/* Rejection Reason if cancelled */}
                {order.rejectionReason ? (
                  <View style={styles.rejectionBox}>
                    <Text style={styles.rejectionTitle}>Cancellation Reason:</Text>
                    <Text style={styles.rejectionContent}>{order.rejectionReason}</Text>
                  </View>
                ) : null}

                {/* Refund Required Alert on Cancelled Paid Order */}
                {order.status === 'CANCELLED' && order.refundStatus === 'REFUND_REQUIRED' && (
                  <View style={styles.refundRequiredBox}>
                    <Text style={styles.refundRequiredTitle}>⚠️ REFUND REQUIRED (Manager Review)</Text>
                    <Text style={styles.refundRequiredContent}>
                      Customer was charged ₦{order.total.toLocaleString()} via Paystack. Admin/Manager must process refund via financial console.
                    </Text>
                  </View>
                )}

                {/* Staff Actions Bar */}
                <View style={styles.actionRow}>
                  {/* Action 1: Incoming (CONFIRMED) */}
                  {order.status === 'CONFIRMED' && (
                    <>
                      <TouchableOpacity
                        style={[
                          styles.actionButton,
                          styles.actionButtonAccept,
                          !hasPermission(activeRole, 'ACCEPT_ORDER') && styles.buttonDisabled,
                        ]}
                        disabled={isActionLoading || !hasPermission(activeRole, 'ACCEPT_ORDER')}
                        onPress={() => handleTransition(order, 'ACCEPTED')}
                      >
                        {isActionLoading ? (
                          <ActivityIndicator color={Colors.white} />
                        ) : (
                          <Text style={styles.actionButtonText}>✓ Accept Order</Text>
                        )}
                      </TouchableOpacity>

                      {hasPermission(activeRole, 'REJECT_ORDER') && (
                        <TouchableOpacity
                          style={[
                            styles.actionButton,
                            styles.actionButtonReject,
                          ]}
                          disabled={isActionLoading}
                          onPress={() => handleOpenRejection(order)}
                          accessibilityRole="button"
                          accessibilityLabel={`Reject order ${order.orderNumber}`}
                        >
                          <Text style={styles.actionButtonRejectText}>✕ Reject</Text>
                        </TouchableOpacity>
                      )}
                    </>
                  )}

                  {/* Action 2: Accepted (ACCEPTED) */}
                  {order.status === 'ACCEPTED' && (
                    <TouchableOpacity
                      style={[
                        styles.actionButton,
                        styles.actionButtonPreparing,
                        !hasPermission(activeRole, 'UPDATE_ORDER_PREPARATION_STATUS') &&
                          styles.buttonDisabled,
                      ]}
                      disabled={
                        isActionLoading ||
                        !hasPermission(activeRole, 'UPDATE_ORDER_PREPARATION_STATUS')
                      }
                      onPress={() => handleTransition(order, 'PREPARING')}
                    >
                      {isActionLoading ? (
                        <ActivityIndicator color={Colors.white} />
                      ) : (
                        <Text style={styles.actionButtonText}>🔥 Start In Oven</Text>
                      )}
                    </TouchableOpacity>
                  )}

                  {/* Action 3: In Oven (PREPARING) */}
                  {order.status === 'PREPARING' && (
                    <TouchableOpacity
                      style={[
                        styles.actionButton,
                        styles.actionButtonReady,
                        !hasPermission(activeRole, 'MARK_ORDER_READY') && styles.buttonDisabled,
                      ]}
                      disabled={
                        isActionLoading || !hasPermission(activeRole, 'MARK_ORDER_READY')
                      }
                      onPress={() => handleTransition(order, 'READY_FOR_PICKUP')}
                    >
                      {isActionLoading ? (
                        <ActivityIndicator color={Colors.night} />
                      ) : (
                        <Text style={styles.actionButtonReadyText}>
                          {order.fulfillmentType === 'delivery'
                            ? '📦 Boxed — Awaiting Dispatch'
                            : '📦 Ready for Counter Pickup'}
                        </Text>
                      )}
                    </TouchableOpacity>
                  )}

                  {/* Action 4: Ready for Pickup / Awaiting Dispatch (READY_FOR_PICKUP) */}
                  {order.status === 'READY_FOR_PICKUP' && (
                    order.fulfillmentType === 'pickup' ? (
                      hasPermission(activeRole, 'COMPLETE_ORDER_HANDOVER') ? (
                        <TouchableOpacity
                          style={[styles.actionButton, styles.actionButtonComplete]}
                          disabled={isActionLoading}
                          onPress={() => handleOpenPickupVerification(order)}
                          accessibilityRole="button"
                          accessibilityLabel={`Verify pickup code and hand over order ${order.orderNumber} to customer`}
                          testID={`pickup-handover-btn-${order.id}`}
                        >
                          {isActionLoading ? (
                            <ActivityIndicator color={Colors.white} />
                          ) : (
                            <Text style={styles.actionButtonText}>✓ Hand Over to Customer</Text>
                          )}
                        </TouchableOpacity>
                      ) : (
                        <View style={styles.readOnlyStatusPill}>
                          <Text style={styles.readOnlyStatusText}>
                            ⏳ Awaiting Counter Handover
                          </Text>
                        </View>
                      )
                    ) : (
                      hasPermission(activeRole, 'COMPLETE_ORDER_HANDOVER') ? (
                        <TouchableOpacity
                          style={[styles.actionButton, styles.actionButtonTransit]}
                          disabled={isActionLoading}
                          onPress={() => handleOpenDispatch(order)}
                          accessibilityRole="button"
                          accessibilityLabel={`Dispatch order ${order.orderNumber} with rider`}
                        >
                          {isActionLoading ? (
                            <ActivityIndicator color={Colors.white} />
                          ) : (
                            <Text style={styles.actionButtonText}>
                              {order.assignedRiderId ? '🛵 Dispatch with Assigned Rider' : '🛵 Dispatch with Rider'}
                            </Text>
                          )}
                        </TouchableOpacity>
                      ) : (
                        <View style={styles.readOnlyStatusPill}>
                          <Text style={styles.readOnlyStatusText}>
                            ⏳ Awaiting Courier / Counter Handover
                          </Text>
                        </View>
                      )
                    )
                  )}

                  {/* Action 5: Out for Delivery (IN_TRANSIT) */}
                  {order.status === 'IN_TRANSIT' && (
                    <TouchableOpacity
                      style={[
                        styles.actionButton,
                        styles.actionButtonComplete,
                        !hasPermission(activeRole, 'UPDATE_DELIVERY_STATUS') &&
                          styles.buttonDisabled,
                      ]}
                      disabled={
                        isActionLoading ||
                        !hasPermission(activeRole, 'UPDATE_DELIVERY_STATUS')
                      }
                      onPress={() => handleTransition(order, 'DELIVERED')}
                    >
                      {isActionLoading ? (
                        <ActivityIndicator color={Colors.white} />
                      ) : (
                        <Text style={styles.actionButtonText}>✓ Confirm Delivered to Customer</Text>
                      )}
                    </TouchableOpacity>
                  )}

                  {/* Staff Notes Button */}
                  <TouchableOpacity
                    style={styles.actionNotesButton}
                    onPress={() => handleOpenNotes(order)}
                  >
                    <Text style={styles.actionNotesText}>📝 Note</Text>
                  </TouchableOpacity>
                </View>
              </View>
            );
          })}
        </ScrollView>
      )}

      {/* Modal: Rejection Reason Dialog */}
      <Modal visible={rejectionModalVisible} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalDialog}>
            <Text style={styles.modalTitle}>Reject Order {orderToReject?.orderNumber}</Text>
            <Text style={styles.modalSubtitle}>
              Please select or enter the operational reason for rejecting this order:
            </Text>

            {/* Quick preset chips */}
            <View style={styles.presetChips}>
              {[
                'Out of Pizza Dough / Cheese',
                'Kitchen Overloaded (>45m backlogged)',
                'Ingredient Expired or Unavailable',
                'Store Closing / Generator Maintenance',
              ].map((preset) => (
                <TouchableOpacity
                  key={preset}
                  style={styles.presetChip}
                  onPress={() => setRejectionReason(preset)}
                >
                  <Text style={styles.presetChipText}>{preset}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <TextInput
              style={styles.reasonInput}
              placeholder="Or enter custom rejection reason..."
              placeholderTextColor={Colors.textMuted}
              multiline
              value={rejectionReason}
              onChangeText={(text) => {
                setRejectionReason(text);
                setRejectionError(null);
              }}
            />

            {rejectionError && <Text style={styles.errorText}>{rejectionError}</Text>}

            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={styles.cancelModalButton}
                onPress={() => setRejectionModalVisible(false)}
              >
                <Text style={styles.cancelModalText}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.confirmRejectButton}
                onPress={handleConfirmRejection}
              >
                <Text style={styles.confirmRejectText}>Confirm Rejection</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal: Staff Kitchen Notes */}
      <Modal visible={notesModalVisible} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalDialog}>
            <Text style={styles.modalTitle}>Staff Note: {orderForNotes?.orderNumber}</Text>
            <TextInput
              style={styles.reasonInput}
              placeholder="e.g. Extra garlic sauce requested at counter..."
              placeholderTextColor={Colors.textMuted}
              multiline
              value={staffNotesText}
              onChangeText={setStaffNotesText}
            />

            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={styles.cancelModalButton}
                onPress={() => setNotesModalVisible(false)}
              >
                <Text style={styles.cancelModalText}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.confirmSaveButton} onPress={handleSaveNotes}>
                <Text style={styles.confirmSaveText}>Save Note</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal: Dispatch Rider & Courier Handover */}
      <Modal visible={dispatchModalVisible} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalDialog}>
            <Text style={styles.modalTitle}>Dispatch Order {orderForDispatch?.orderNumber}</Text>
            <Text style={styles.modalSubtitle}>
              Assign courier and confirm order handover for transit:
            </Text>

            {orderForDispatch?.assignedRiderId ? (
              <View style={styles.assignedRiderBanner}>
                <Text style={styles.assignedRiderText}>
                  ✓ Assigned Courier: {orderForDispatch.assignedRiderId}
                </Text>
              </View>
            ) : (
              <View style={styles.riderNoticeBanner}>
                <Text style={styles.riderNoticeText}>
                  ℹ️ Required: Enter the assigned Courier UUID below before dispatching this delivery order.
                </Text>
              </View>
            )}

            <TextInput
              style={styles.reasonInput}
              placeholder="Courier / Rider UUID (required)..."
              placeholderTextColor="#A8A29E"
              value={riderIdInput}
              onChangeText={(text) => {
                setRiderIdInput(text);
                setDispatchError(null);
              }}
              autoCapitalize="none"
            />

            <TextInput
              style={[styles.reasonInput, { height: 60, marginTop: 8 }]}
              placeholder="Dispatch notes (e.g. Courier verified hot bag)..."
              placeholderTextColor={Colors.textMuted}
              multiline
              value={dispatchNotes}
              onChangeText={setDispatchNotes}
            />

            {dispatchError && <Text style={styles.errorText}>{dispatchError}</Text>}

            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={styles.cancelModalButton}
                onPress={() => setDispatchModalVisible(false)}
              >
                <Text style={styles.cancelModalText}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.confirmDispatchButton}
                onPress={handleConfirmDispatch}
                disabled={isAssigningRider}
              >
                {isAssigningRider ? (
                  <ActivityIndicator color={Colors.white} size="small" />
                ) : (
                  <Text style={styles.confirmDispatchText}>Confirm Handover & Dispatch</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal: Counter Pickup Code Verification */}
      <PickupVerificationModal
        key={orderForPickupVerification?.id || 'pickup-verify-closed'}
        visible={Boolean(orderForPickupVerification)}
        order={orderForPickupVerification}
        onClose={() => setOrderForPickupVerification(null)}
        onVerified={handlePickupVerified}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#160d07', // Dark kitchen background
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
    minHeight: 52,
    maxHeight: 56,
    backgroundColor: '#1C1917', // High-contrast espresso charcoal
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.08)',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    flexShrink: 1,
  },
  headerTitle: {
    fontSize: 15,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  roleBadgeContainer: {
    backgroundColor: 'rgba(245, 158, 11, 0.15)',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: Radius.xs,
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.4)',
  },
  roleBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: Palette.goldenOrange,
    letterSpacing: 0.5,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  connectionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: Radius.pill,
    gap: 5,
  },
  pillConnected: {
    backgroundColor: 'rgba(40, 122, 75, 0.2)',
    borderWidth: 1,
    borderColor: 'rgba(40, 122, 75, 0.4)',
  },
  pillReconnecting: {
    backgroundColor: 'rgba(245, 158, 11, 0.2)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.4)',
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  connectionText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.3,
  },
  headerIconButton: {
    minWidth: 36,
    minHeight: 36,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: Radius.sm,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerIconButtonActive: {
    backgroundColor: 'rgba(245, 158, 11, 0.2)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.4)',
  },
  headerIconText: {
    fontSize: 13,
    color: '#FFFFFF',
    fontWeight: '700',
  },
  closeIconButton: {
    minWidth: 36,
    minHeight: 36,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: Radius.sm,
    backgroundColor: 'rgba(185, 28, 28, 0.2)',
    borderWidth: 1,
    borderColor: 'rgba(185, 28, 28, 0.4)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeIconText: {
    fontSize: 13,
    color: '#F87171',
    fontWeight: '800',
  },
  laneBar: {
    backgroundColor: '#1C1917',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.08)',
  },
  laneScrollContent: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    gap: 8,
  },
  laneTab: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radius.sm,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderBottomWidth: 3,
    borderBottomColor: 'transparent',
    gap: 8,
  },
  laneTabActive: {
    backgroundColor: 'rgba(245, 158, 11, 0.12)',
    borderBottomColor: Palette.goldenOrange,
  },
  laneTabText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#A8A29E',
  },
  laneTabTextActive: {
    color: Palette.goldenOrange,
    fontWeight: '800',
  },
  laneCountBadge: {
    minWidth: 22,
    height: 20,
    paddingHorizontal: 6,
    borderRadius: Radius.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  laneCountBadgeActive: {
    backgroundColor: Palette.goldenOrange,
  },
  laneCountBadgeAlert: {
    backgroundColor: Palette.primaryRed,
  },
  laneCountText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#D6D3D1',
  },
  laneCountTextActive: {
    color: '#1C1917',
  },
  laneCountTextAlert: {
    color: '#FFFFFF',
  },
  incomingBadge: {
    position: 'absolute',
    top: 6,
    right: 12,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Colors.status.cancelled,
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 30,
  },
  loadingText: {
    marginTop: 14,
    fontSize: 14,
    color: '#E7E5E4',
  },
  emptyLaneTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#FFFFFF',
    marginBottom: 6,
  },
  emptyLaneSubtitle: {
    fontSize: 13,
    color: '#D6D3D1',
    textAlign: 'center',
    maxWidth: 400,
  },
  ordersGrid: {
    padding: 16,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 16,
  },
  orderCard: {
    backgroundColor: '#241E1C', // High-contrast espresso charcoal card surface
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    padding: 16,
    minWidth: 280,
    maxWidth: 420,
    flex: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 4,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 10,
    gap: 8,
  },
  cardHeaderInfo: {
    flex: 1,
    minWidth: 0,
    marginRight: 4,
  },
  orderNumber: {
    fontSize: 18,
    fontWeight: '900',
    color: Palette.goldenOrange,
    letterSpacing: 0.5,
  },
  customerRow: {
    marginBottom: 8,
  },
  customerName: {
    fontSize: 13,
    color: '#E7E5E4',
    fontWeight: '600',
    flexWrap: 'wrap',
  },
  timerContainer: {
    flexShrink: 0,
    alignItems: 'flex-end',
    justifyContent: 'flex-start',
  },
  timerBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    borderWidth: 1.5,
    backgroundColor: 'rgba(0,0,0,0.4)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  timerText: {
    fontSize: 12,
    fontWeight: '800',
  },
  urgentLabel: {
    fontSize: 10,
    fontWeight: '900',
    color: Colors.status.cancelled,
    marginTop: 2,
  },
  itemsSection: {
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.08)',
    paddingVertical: 10,
    marginBottom: 10,
  },
  sectionHeader: {
    fontSize: 11,
    fontWeight: '800',
    color: '#D6D3D1',
    letterSpacing: 0.8,
    marginBottom: 8,
  },
  emptyItemsWarningBox: {
    backgroundColor: 'rgba(245, 158, 11, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.35)',
    borderRadius: Radius.sm,
    padding: 10,
    marginBottom: 4,
  },
  emptyItemsWarningText: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.goldenOrange,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  fulfillmentBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: Radius.sm,
  },
  badgeDelivery: {
    backgroundColor: 'rgba(139, 92, 246, 0.25)',
  },
  badgePickup: {
    backgroundColor: 'rgba(245, 158, 11, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.40)',
  },
  badgePickupText: {
    fontSize: 12,
    fontWeight: '800',
    color: Palette.goldenOrange,
  },
  fulfillmentBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: Colors.white,
  },
  paymentBadge: {
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.35)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: Radius.sm,
  },
  paymentBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#34D399',
  },
  destinationBox: {
    backgroundColor: 'rgba(0,0,0,0.25)',
    padding: 8,
    borderRadius: Radius.sm,
    marginBottom: 12,
    borderLeftWidth: 3,
    borderLeftColor: '#8b5cf6',
  },
  destinationTitle: {
    fontSize: 10,
    fontWeight: '800',
    color: '#C4B5FD',
    textTransform: 'uppercase',
  },
  destinationAddress: {
    fontSize: 12,
    color: '#F5F5F4',
    fontWeight: '600',
    marginTop: 2,
  },
  destinationNotes: {
    fontSize: 11,
    color: '#D6D3D1',
    fontStyle: 'italic',
    marginTop: 2,
  },
  pickupBox: {
    backgroundColor: 'rgba(245, 158, 11, 0.08)',
    borderLeftWidth: 3,
    borderLeftColor: Palette.goldenOrange,
    padding: 8,
    borderRadius: Radius.sm,
    marginBottom: 12,
  },
  pickupBoxTitle: {
    fontSize: 10,
    fontWeight: '800',
    color: Palette.goldenOrange,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  pickupBoxText: {
    fontSize: 12,
    color: '#F5F5F4',
    fontWeight: '600',
    marginTop: 2,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 10,
    gap: 8,
  },
  itemQuantityBadge: {
    backgroundColor: Colors.lava,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 6,
  },
  itemQuantityText: {
    fontSize: 12,
    fontWeight: '900',
    color: Colors.white,
  },
  itemDetails: {
    flex: 1,
  },
  itemName: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.white,
  },
  halfHalfBox: {
    backgroundColor: 'rgba(251, 191, 36, 0.15)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    marginTop: 3,
    alignSelf: 'flex-start',
  },
  halfHalfText: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.neon,
  },
  customizationsText: {
    fontSize: 12,
    color: '#D6D3D1',
    marginTop: 2,
  },
  instructionsText: {
    fontSize: 11,
    color: '#fca5a5',
    fontStyle: 'italic',
    marginTop: 3,
  },
  notesBox: {
    backgroundColor: 'rgba(245, 158, 11, 0.12)',
    padding: 8,
    borderRadius: 8,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.25)',
  },
  notesTitle: {
    fontSize: 10,
    fontWeight: '800',
    color: Palette.goldenOrange,
  },
  notesContent: {
    fontSize: 12,
    color: '#F5F5F4',
    marginTop: 2,
  },
  rejectionBox: {
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
    padding: 8,
    borderRadius: 8,
    marginBottom: 12,
  },
  rejectionTitle: {
    fontSize: 10,
    fontWeight: '800',
    color: Colors.status.cancelled,
  },
  rejectionContent: {
    fontSize: 12,
    color: '#fca5a5',
    marginTop: 2,
  },
  refundRequiredBox: {
    backgroundColor: 'rgba(239, 68, 68, 0.25)',
    borderWidth: 1.5,
    borderColor: Colors.status.cancelled,
    padding: 10,
    borderRadius: 8,
    marginBottom: 12,
  },
  refundRequiredTitle: {
    fontSize: 11,
    fontWeight: '900',
    color: '#f87171',
    letterSpacing: 0.5,
  },
  refundRequiredContent: {
    fontSize: 11,
    color: Colors.white,
    marginTop: 3,
    fontWeight: '600',
  },
  refundSettledBox: {
    backgroundColor: 'rgba(16, 185, 129, 0.2)',
    padding: 8,
    borderRadius: 8,
    marginBottom: 12,
  },
  refundSettledText: {
    fontSize: 11,
    color: Colors.status.paid,
    fontWeight: '800',
  },
  actionRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  actionButton: {
    flex: 2,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionButtonAccept: {
    backgroundColor: Colors.status.paid,
  },
  actionButtonTransit: {
    backgroundColor: '#8b5cf6', // Purple dispatch
  },
  actionButtonReject: {
    flex: 1,
    backgroundColor: 'rgba(185, 28, 28, 0.15)',
    borderWidth: 1,
    borderColor: '#EF4444',
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
  },
  actionButtonPreparing: {
    backgroundColor: Colors.lava,
  },
  actionButtonReady: {
    backgroundColor: Colors.neon,
  },
  actionButtonComplete: {
    backgroundColor: '#059669',
  },
  actionButtonText: {
    fontSize: 13,
    fontWeight: '800',
    color: Colors.white,
  },
  actionButtonReadyText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#1C1917',
  },
  actionButtonRejectText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FCA5A5',
  },
  actionNotesButton: {
    paddingHorizontal: 10,
    paddingVertical: 12,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionNotesText: {
    fontSize: 12,
    color: '#F5F5F4',
    fontWeight: '700',
  },
  buttonDisabled: {
    opacity: 0.4,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalDialog: {
    width: '100%',
    maxWidth: 480,
    backgroundColor: '#1C1917',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
    padding: 20,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#FFFFFF',
    marginBottom: 4,
  },
  modalSubtitle: {
    fontSize: 12,
    color: '#D6D3D1',
    marginBottom: 14,
  },
  presetChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  presetChip: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
  },
  presetChipText: {
    fontSize: 11,
    color: '#F5F5F4',
  },
  reasonInput: {
    backgroundColor: '#160d07',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
    color: '#FFFFFF',
    padding: 12,
    minHeight: 80,
    textAlignVertical: 'top',
    fontSize: 13,
  },
  errorText: {
    color: '#F87171',
    fontSize: 12,
    fontWeight: '700',
    marginTop: 6,
  },
  modalButtons: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 12,
    marginTop: 16,
  },
  cancelModalButton: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  cancelModalText: {
    color: '#D6D3D1',
    fontWeight: '700',
    fontSize: 13,
  },
  confirmRejectButton: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: Colors.status.cancelled,
  },
  confirmRejectText: {
    color: Colors.white,
    fontWeight: '800',
    fontSize: 13,
  },
  confirmSaveButton: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: Colors.status.paid,
  },
  confirmSaveText: {
    color: Colors.white,
    fontWeight: '800',
    fontSize: 13,
  },
  readOnlyStatusPill: {
    flex: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: Radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  readOnlyStatusText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#A8A29E',
    textAlign: 'center',
  },
  assignedRiderBanner: {
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.35)',
    padding: 10,
    borderRadius: Radius.sm,
    marginBottom: 12,
  },
  assignedRiderText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#34D399',
  },
  riderNoticeBanner: {
    backgroundColor: 'rgba(245, 158, 11, 0.10)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.30)',
    padding: 10,
    borderRadius: Radius.sm,
    marginBottom: 12,
  },
  riderNoticeText: {
    fontSize: 11,
    color: '#FCD34D',
    lineHeight: 16,
  },
  confirmDispatchButton: {
    backgroundColor: '#8b5cf6',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: Radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmDispatchText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 13,
  },
});
