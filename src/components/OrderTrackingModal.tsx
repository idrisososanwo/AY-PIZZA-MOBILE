/**
 * AY Pizza — Customer Order Tracking Experience (Phase 5.4.3 Edition)
 * 
 * Provides an authoritative, premium order tracking journey adhering strictly
 * to the approved AY Pizza brand identity:
 * - Brand Pizza Red (#B91C1C)
 * - Chocolate Brown (#3E2723)
 * - Warm Cream (#FFF7E6 / #FFF8EC)
 * - Golden Orange (#F59E0B)
 * - High-Contrast Charcoal (#1F1F1F)
 * 
 * Features:
 * 1. Distinctive dual-track lifecycle: Delivery (6 stages) vs Pickup (5 stages).
 * 2. Prominent Hero Status Card with verified contextual message & visual stage treatment.
 * 3. Verified event timestamps from authoritative database fields and audit events.
 * 4. Itemized order breakdown with paid payment badge and price reconciliation.
 * 5. One-tap actions: Call Store (+2348130731895), WhatsApp chat, Share Order #.
 * 6. Resilient connection management: Realtime WebSocket with polling fallback and SecureStore recovery.
 * 7. Guaranteed WCAG 2.1 AA text contrast compliance on 360dp mobile screens.
 */

import React, { useState, useEffect, useCallback } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  RefreshControl,
  Linking,
  Share,
  Alert,
  Image,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '../constants/colors';
import { Palette, Radius, Spacing, Typography, FontFamilies } from '../theme';
import { Brand } from '../constants/brand';
import { OrderStatus, Order } from '../types/order';
import { isPaidOrderStatus } from '../domains/order/order-status';
import { orderTrackingService, TrackingState } from '../domains/order/order-tracking-service';
import { orderService } from '../domains/order/order-service';
import { notificationService, NotificationPermissionState } from '../domains/notifications/notification-service';
import { CancelOrderConfirmationModal } from './CancelOrderConfirmationModal';
import { AYModalCloseButton } from './common/AYModalCloseButton';
import { AYIcon, AYIconName, HalfHalfSplitPreview } from './ui';
import { shareReceipt } from '../domains/receipt/receipt-pdf-service';
import { getProductImage } from '../constants/images';
import { HALF_AND_HALF_OPTION_ID } from '../domains/catalog/catalog-repository';

// Approved Master Concept 3 Brand Monogram Asset
const BrandLogo = require('../../assets/brand-logo.png');

interface OrderTrackingModalProps {
  visible: boolean;
  orderId: string;
  receiptToken: string;
  onClose: () => void;
  initialShowReceipt?: boolean;
}

interface MilestoneStep {
  status: OrderStatus;
  label: string;
  icon: AYIconName;
  description: string;
  getTimestamp: (order: Order) => string | null | undefined;
}

// 5-Stage Authoritative Customer Journey for Store Pickup
const PICKUP_MILESTONES: MilestoneStep[] = [
  {
    status: 'CONFIRMED',
    label: 'Order Received',
    icon: 'receipt_long',
    description: 'Payment confirmed & queued',
    getTimestamp: (o) => o.createdAt,
  },
  {
    status: 'ACCEPTED',
    label: 'Order Confirmed',
    icon: 'check_circle',
    description: 'Kitchen acknowledged ticket',
    getTimestamp: (o) => o.acceptedAt,
  },
  {
    status: 'PREPARING',
    label: 'Baking in Stone Oven',
    icon: 'local_pizza',
    description: 'Hand-tossed & baking hot',
    getTimestamp: (o) => o.preparedAt,
  },
  {
    status: 'READY_FOR_PICKUP',
    label: 'Ready for Collection',
    icon: 'inventory_2',
    description: 'Hot at King Jaja stand',
    getTimestamp: (o) => o.readyAt,
  },
  {
    status: 'DELIVERED',
    label: 'Order Collected',
    icon: 'verified',
    description: 'Collected at counter',
    getTimestamp: (o) => o.completedAt,
  },
];

// 6-Stage Authoritative Customer Journey for Delivery
const DELIVERY_MILESTONES: MilestoneStep[] = [
  {
    status: 'CONFIRMED',
    label: 'Order Received',
    icon: 'receipt_long',
    description: 'Payment confirmed & queued',
    getTimestamp: (o) => o.createdAt,
  },
  {
    status: 'ACCEPTED',
    label: 'Order Confirmed',
    icon: 'check_circle',
    description: 'Kitchen acknowledged order',
    getTimestamp: (o) => o.acceptedAt,
  },
  {
    status: 'PREPARING',
    label: 'Baking in Stone Oven',
    icon: 'local_pizza',
    description: 'Hand-tossed & baking hot',
    getTimestamp: (o) => o.preparedAt,
  },
  {
    status: 'READY_FOR_PICKUP',
    label: 'Ready for Dispatch',
    icon: 'inventory_2',
    description: 'Boxed & awaiting rider',
    getTimestamp: (o) => o.readyAt,
  },
  {
    status: 'IN_TRANSIT',
    label: 'Out for Delivery',
    icon: 'local_shipping',
    description: 'Courier en route to landmark',
    getTimestamp: (o) => o.inTransitAt,
  },
  {
    status: 'DELIVERED',
    label: 'Delivered',
    icon: 'verified',
    description: 'Handed over. Enjoy!',
    getTimestamp: (o) => o.completedAt,
  },
];

function formatTime(isoString?: string | null): string | null {
  if (!isoString) return null;
  try {
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return null;
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return null;
  }
}

function getStepTimestamp(step: MilestoneStep, order: Order): string | null {
  const directTs = step.getTimestamp(order);
  if (directTs) return formatTime(directTs);

  // Fallback: check append-only audit events table
  if (order.events && order.events.length > 0) {
    const matching = order.events.find((e) => e.newStatus === step.status);
    if (matching?.createdAt) {
      return formatTime(matching.createdAt);
    }
  }

  return null;
}

export const OrderTrackingModal: React.FC<OrderTrackingModalProps> = ({
  visible,
  orderId,
  receiptToken,
  onClose,
  initialShowReceipt = false,
}) => {
  const insets = useSafeAreaInsets();
  const [trackingState, setTrackingState] = useState<TrackingState>({
    order: null,
    isLoading: true,
    isRealtimeConnected: false,
    error: null,
  });

  const [isReceiptExpanded, setIsReceiptExpanded] = useState(Boolean(initialShowReceipt));
  const [retryKey, setRetryKey] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [permissionState, setPermissionState] = useState<NotificationPermissionState>('undetermined');
  const [isRegisteringNotifs, setIsRegisteringNotifs] = useState(false);
  const [notifMessage, setNotifMessage] = useState<string | null>(null);
  const [cancelModalVisible, setCancelModalVisible] = useState(false);
  const [isCancellingOrder, setIsCancellingOrder] = useState(false);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [codeCopied, setCodeCopied] = useState(false);
  const isGeneratingRef = React.useRef(false);
  const copyFeedbackTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const isCancellingRef = React.useRef(false);

  useEffect(() => {
    return () => {
      if (copyFeedbackTimerRef.current) {
        clearTimeout(copyFeedbackTimerRef.current);
      }
    };
  }, []);

  // Initialize and track order
  useEffect(() => {
    if (!visible || !orderId) return;

    notificationService.checkPermissionStatus().then(setPermissionState);

    const unsubscribe = orderTrackingService.startTracking(
      orderId,
      receiptToken,
      (state) => {
        setTrackingState(state);
        setIsRefreshing(false);
      }
    );

    return () => {
      unsubscribe();
    };
  }, [visible, orderId, receiptToken, retryKey]);

  const handleRetry = useCallback(() => {
    setTrackingState((prev) => ({
      ...prev,
      isLoading: true,
      error: null,
    }));
    setRetryKey((k) => k + 1);
  }, []);

  const handleManualRefresh = useCallback(async (force = false): Promise<Order | null> => {
    if (!orderId || (isRefreshing && !force)) return null;
    setIsRefreshing(true);
    try {
      const res = await orderService.getOrderReceipt(orderId, receiptToken);
      if (res.success && res.order) {
        setTrackingState((prev) => ({
          ...prev,
          order: res.order!,
          error: null,
        }));
        return res.order;
      }
      return null;
    } catch {
      // Ignored during manual pull
      return null;
    } finally {
      setIsRefreshing(false);
    }
  }, [orderId, receiptToken, isRefreshing]);

  const handleEnableNotifications = async () => {
    setIsRegisteringNotifs(true);
    setNotifMessage(null);
    const result = await notificationService.requestPermissionAndRegister();
    setIsRegisteringNotifs(false);
    setPermissionState(result.status);
    if (result.success) {
      setNotifMessage('🔔 Notifications active! You will receive milestone alerts.');
    } else if (result.canAskAgain === false) {
      setNotifMessage(result.error || 'Alerts disabled in device settings.');
      Alert.alert(
        'Permission Required',
        'Notifications were denied. Would you like to enable them in settings to track your order?',
        [
          { text: 'Not Now', style: 'cancel' },
          { text: 'Open Settings', onPress: () => notificationService.openDeviceSettings() },
        ]
      );
    } else if (result.error) {
      setNotifMessage(result.error);
    }
  };

  const handleCallStore = () => {
    Linking.openURL(`tel:${Brand.contact.internationalPhone}`).catch(() => {
      Alert.alert('Store Support', `Call AY Pizza directly at ${Brand.contact.phone}`);
    });
  };

  const handleWhatsAppStore = () => {
    Linking.openURL(Brand.contact.whatsappUrl).catch(() => {
      Alert.alert('Store WhatsApp', `Message AY Pizza on WhatsApp: ${Brand.contact.phone}`);
    });
  };

  const order = trackingState.order;
  const isDelivery = order?.fulfillmentType === 'delivery';
  const milestones = isDelivery ? DELIVERY_MILESTONES : PICKUP_MILESTONES;

  const isCancelled = order?.status === 'CANCELLED' || order?.status === 'REFUNDED';
  const isCompleted = order?.status === 'DELIVERED';
  const isPaidOrder = isPaidOrderStatus(order?.status);
  const isSupportedVerificationFulfillment =
    order?.fulfillmentType === 'delivery' || order?.fulfillmentType === 'pickup';
  const showActiveDeliveryCode = Boolean(
    isSupportedVerificationFulfillment &&
      !isCancelled &&
      !isCompleted &&
      isPaidOrder &&
      order?.deliveryVerificationCode &&
      order?.deliveryCodeStatus !== 'VERIFIED' &&
      order?.deliveryCodeStatus !== 'REVOKED' &&
      order?.deliveryCodeStatus !== 'EXPIRED'
  );
  const showVerifiedDeliveryBadge = Boolean(
    isSupportedVerificationFulfillment &&
      !isCancelled &&
      (isCompleted || order?.deliveryCodeStatus === 'VERIFIED')
  );
  const isOrderAcceptedByKitchen = !!(order && ['ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP', 'IN_TRANSIT'].includes(order.status));
  // Cancellation eligibility: strictly pre-kitchen acceptance while order is CONFIRMED
  const canCustomerCancel = order?.status === 'CONFIRMED';

  const getPaymentPresentation = () => {
    const isRefundedPayment =
      order?.status === 'REFUNDED' ||
      (order?.status === 'CANCELLED' && order?.refundStatus === 'REFUNDED');
    if (isRefundedPayment) {
      return {
        badgeLabel: 'REFUNDED',
        badgeIcon: 'check_circle' as AYIconName,
        badgeBg: Palette.statusSuccessBg,
        badgeBorder: Palette.statusSuccess,
        badgeText: Palette.statusSuccess,
        statusText: 'Refund Confirmed',
        totalLabel: 'Amount Refunded:',
      };
    }
    if (order?.status === 'CANCELLED') {
      const pendingRefund =
        order.refundStatus === 'REFUND_REQUIRED' || order.refundStatus === 'REFUND_PENDING';
      return {
        badgeLabel: 'CANCELLED',
        badgeIcon: 'block' as AYIconName,
        badgeBg: Palette.primaryRedSoft,
        badgeBorder: Palette.borderBrandRed,
        badgeText: Palette.statusDanger,
        statusText: pendingRefund ? 'Cancelled (Refund Flagged / Pending Review)' : 'Cancelled',
        totalLabel: 'Order Total:',
      };
    }
    if (isPaidOrder) {
      return {
        badgeLabel: 'PAID',
        badgeIcon: 'check' as AYIconName,
        badgeBg: Palette.statusSuccessBg,
        badgeBorder: Palette.statusSuccess,
        badgeText: Palette.statusSuccess,
        statusText: 'Verified Paid via Paystack',
        totalLabel: 'Total Paid:',
      };
    }
    return {
      badgeLabel: 'PENDING',
      badgeIcon: 'hourglass_top' as AYIconName,
      badgeBg: Palette.amberSoft,
      badgeBorder: Palette.goldenOrange,
      badgeText: Palette.tertiaryText,
      statusText: 'Payment Pending',
      totalLabel: 'Amount Due:',
    };
  };

  const paymentPresentation = getPaymentPresentation();

  const handleShareOrder = async () => {
    if (!order) return;
    try {
      await Share.share({
        message: `AY Pizza Order #${order.orderNumber} (${isDelivery ? 'Delivery' : 'Store Pickup'}) - Total: ₦${order.total.toLocaleString()}`,
        title: `AY Pizza Order #${order.orderNumber}`,
      });
    } catch {
      // User dismissed
    }
  };

  const handleShareReceipt = async () => {
    if (!order || isGeneratingRef.current) return;
    isGeneratingRef.current = true;
    setIsGeneratingPdf(true);
    try {
      await shareReceipt({
        orderNumber: order.orderNumber,
        paymentReference: order.paymentReference,
        paymentStatus: paymentPresentation.statusText,
        orderStatus: order.status,
        customerName: order.guestName || 'Valued Customer',
        customerPhone: order.guestPhone,
        fulfillmentType: order.fulfillmentType,
        landmarkName: order.landmarkName,
        deliveryAddress: order.deliveryAddress,
        deliveryNotes: order.deliveryNotes,
        items: order.items || [],
        subtotal: order.subtotal,
        deliveryFee: order.deliveryFee,
        discountAmount: order.discountAmount,
        total: order.total,
        orderDate: order.createdAt,
        acceptedAt: order.acceptedAt,
        preparedAt: order.preparedAt,
        readyAt: order.readyAt,
        inTransitAt: order.inTransitAt,
        completedAt: order.completedAt,
      });
    } finally {
      isGeneratingRef.current = false;
      setIsGeneratingPdf(false);
    }
  };

  const handleCopyDeliveryCode = useCallback(async () => {
    const code = trackingState.order?.deliveryVerificationCode;
    if (!code) return;
    try {
      await Clipboard.setStringAsync(code, {
        android: { isSensitive: true },
      });
      setCodeCopied(true);
      if (copyFeedbackTimerRef.current) {
        clearTimeout(copyFeedbackTimerRef.current);
      }
      copyFeedbackTimerRef.current = setTimeout(() => {
        setCodeCopied(false);
      }, 2500);
    } catch {
      const codeTitle =
        trackingState.order?.fulfillmentType === 'pickup'
          ? 'Pickup Verification Code'
          : 'Delivery Verification Code';
      Alert.alert(codeTitle, `Your verification code is ${code}`);
    }
  }, [trackingState.order?.deliveryVerificationCode, trackingState.order?.fulfillmentType]);

  const handleCancelOrder = async (reason: string) => {
    if (!orderId || isCancellingRef.current) return;
    isCancellingRef.current = true;
    setIsCancellingOrder(true);
    try {
      const res = await orderService.cancelOrderByCustomer(orderId, receiptToken, reason);
      if (res.success) {
        setCancelModalVisible(false);
        await handleManualRefresh(true);
        Alert.alert(
          'Order Cancelled',
          'Your order has been cancelled successfully. If payment was completed, a refund has been flagged for manager review.'
        );
      } else {
        const latestOrder = await handleManualRefresh(true);
        const resolvedStatus = latestOrder?.status ?? order?.status;
        if (res.code === 'CANCELLATION_CONFLICT' || (resolvedStatus && resolvedStatus !== 'CONFIRMED')) {
          setCancelModalVisible(false);
        }
        Alert.alert(
          'Cannot Cancel Order',
          res.error || 'The kitchen may have already accepted your order. Tracking status has been refreshed.'
        );
      }
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to cancel order.');
    } finally {
      isCancellingRef.current = false;
      setIsCancellingOrder(false);
    }
  };

  // Resolve active milestone index safely
  const getMilestoneIndex = (status?: OrderStatus): number => {
    if (!status) return 0;
    if (status === 'CANCELLED' || status === 'REFUNDED') return -1;
    if (status === 'PAID') return 0;

    const idx = milestones.findIndex((m) => m.status === status);
    return idx !== -1 ? idx : 0;
  };

  const currentStepIndex = getMilestoneIndex(order?.status);

  // Hero Card status details
  const getHeroDetails = () => {
    if (!order) return null;

    if (isCancelled) {
      return {
        badgeText: order.status === 'REFUNDED' ? 'REFUNDED' : 'CANCELLED',
        badgeBg: '#FEE2E2',
        badgeColor: '#991B1B',
        title: order.status === 'REFUNDED' ? 'Order Refunded' : 'Order Cancelled',
        desc: order.rejectionReason || 'This order was cancelled by the store. If paid, your refund is being processed.',
        icon: 'block' as AYIconName,
      };
    }

    if (isCompleted) {
      return isDelivery
        ? {
            badgeText: 'DELIVERED',
            badgeBg: Palette.statusSuccessBg,
            badgeColor: Palette.statusSuccess,
            title: 'Order Delivered!',
            desc: 'Your hot pizza & fresh treats have been handed over. Enjoy your meal!',
            icon: 'verified' as AYIconName,
          }
        : {
            badgeText: 'COLLECTED',
            badgeBg: Palette.statusSuccessBg,
            badgeColor: Palette.statusSuccess,
            title: 'Order Collected!',
            desc: 'Thank you for picking up at our King Jaja Hall stand. Enjoy your hot meal!',
            icon: 'verified' as AYIconName,
          };
    }

    switch (order.status) {
      case 'CONFIRMED':
      case 'PAID':
        return {
          badgeText: 'ORDER RECEIVED',
          badgeBg: Palette.amberSoft,
          badgeColor: Palette.tertiaryText,
          title: 'Order Confirmed & Queued',
          desc: isDelivery
            ? 'Payment verified. AY Pizza kitchen is queueing your order.'
            : 'Payment verified. Our counter team is queueing your pickup ticket.',
          icon: 'receipt_long' as AYIconName,
        };
      case 'ACCEPTED':
        return {
          badgeText: 'KITCHEN ACCEPTED',
          badgeBg: Palette.amberSoft,
          badgeColor: Palette.tertiaryText,
          title: 'Kitchen Confirmed Order',
          desc: isDelivery
            ? 'Kitchen staff accepted your ticket and assigned it to the baking line.'
            : 'Counter staff accepted your ticket. Baking will start momentarily.',
          icon: 'check_circle' as AYIconName,
        };
      case 'PREPARING':
        return {
          badgeText: 'BAKING IN OVEN',
          badgeBg: Palette.primaryRedSoft,
          badgeColor: Palette.primaryRed,
          title: 'Baking in Stone Oven',
          desc: 'Fresh dough hand-tossed, topped, and baking hot in the stone-deck oven.',
          icon: 'local_pizza' as AYIconName,
        };
      case 'READY_FOR_PICKUP':
        return isDelivery
          ? {
              badgeText: 'READY FOR DISPATCH',
              badgeBg: Palette.statusSuccessBg,
              badgeColor: Palette.statusSuccess,
              title: 'Boxed & Ready for Dispatch',
              desc: 'Your order is hot and boxed, waiting for courier dispatch.',
              icon: 'inventory_2' as AYIconName,
            }
          : {
              badgeText: 'READY AT COUNTER',
              badgeBg: Palette.statusSuccessBg,
              badgeColor: Palette.statusSuccess,
              title: 'Hot & Ready for Collection!',
              desc: 'Ready at AY Pizza Stand (opposite King Jaja Hall). Present your order number and pickup verification code.',
              icon: 'storefront' as AYIconName,
            };
      case 'IN_TRANSIT':
        return {
          badgeText: 'OUT FOR DELIVERY',
          badgeBg: Palette.statusInfoBg,
          badgeColor: Palette.statusInfo,
          title: 'Rider is On the Way!',
          desc: `Courier collected your hot pizza and is heading to ${order.landmarkName || 'your destination'}.`,
          icon: 'local_shipping' as AYIconName,
        };
      default:
        return {
          badgeText: 'ACTIVE ORDER',
          badgeBg: Palette.surfaceContainer,
          badgeColor: Palette.chocolateBrown,
          title: 'Processing Order',
          desc: 'Live updates from AY Pizza kitchen.',
          icon: 'local_pizza' as AYIconName,
        };
    }
  };

  const heroDetails = getHeroDetails();
  const totalItemCount = (order?.items || []).reduce((sum, item) => sum + item.quantity, 0);

  return (
    <Modal visible={visible} animationType="slide" transparent={false} onRequestClose={onClose}>
      <View style={styles.container}>
        {/* A. ORDER HEADER */}
        <View style={[styles.header, { paddingTop: Math.max(insets.top + 8, 18) }]}>
          <View style={styles.headerLeft}>
            <View style={styles.headerTagRow}>
              <Text style={styles.headerBrandBadge}>AY PIZZA</Text>
              <View style={[styles.fulfillmentBadge, isDelivery ? styles.badgeDelivery : styles.badgePickup]}>
                <AYIcon
                  name={isDelivery ? 'local_shipping' : 'storefront'}
                  size={11}
                  color={Palette.chocolateBrown}
                />
                <Text style={styles.fulfillmentBadgeText}>
                  {isDelivery ? 'DELIVERY' : 'STORE PICKUP'}
                </Text>
              </View>
            </View>
            <Text style={styles.headerTitle}>
              {order ? `#${order.orderNumber}` : 'Tracking Order'}
            </Text>
          </View>

          <View style={styles.headerRight}>
            {/* Live Realtime / Sync Badge */}
            <View
              style={[
                styles.liveIndicator,
                trackingState.isRealtimeConnected ? styles.liveIndicatorOn : styles.liveIndicatorOff,
              ]}
            >
              <View
                style={[
                  styles.liveDot,
                  trackingState.isRealtimeConnected ? styles.liveDotOn : styles.liveDotOff,
                ]}
              />
              <Text style={styles.liveText}>
                {trackingState.isRealtimeConnected
                  ? 'LIVE'
                  : trackingState.trackingMode === 'terminal'
                  ? 'SAVED'
                  : 'SYNC'}
              </Text>
            </View>

            {/* Refresh Action Button */}
            <TouchableOpacity
              style={styles.headerActionBtn}
              onPress={() => handleManualRefresh()}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Refresh tracking status"
            >
              {isRefreshing ? (
                <ActivityIndicator size="small" color={Palette.primaryRed} />
              ) : (
                <AYIcon name="sync" size={18} color={Palette.chocolateBrown} />
              )}
            </TouchableOpacity>

            {/* Modal Close Action Button */}
            <AYModalCloseButton
              onPress={onClose}
              variant="neutral"
              accessibilityLabel="Close tracking view"
              testID="tracking-close-btn"
            />
          </View>
        </View>

        {/* LOADING STATE */}
        {trackingState.isLoading && !order ? (
          <View style={styles.centerContainer}>
            <ActivityIndicator size="large" color={Palette.primaryRed} />
            <Text style={styles.loadingTitle}>Connecting to AY Pizza Oven...</Text>
            <Text style={styles.loadingText}>Fetching authoritative order milestones from King Jaja stand...</Text>
          </View>
        ) : trackingState.error && !order ? (
          /* ERROR STATE */
          <View style={styles.centerContainer}>
            <View style={styles.errorIconBox}>
              <AYIcon name="error_outline" size={30} color={Palette.primaryRed} />
            </View>
            <Text style={styles.errorTitle}>Connection Notice</Text>
            <Text style={styles.errorText}>{trackingState.error}</Text>
            <View style={styles.errorActionsRow}>
              <TouchableOpacity style={styles.primaryRedBtn} onPress={handleRetry} activeOpacity={0.85}>
                <AYIcon name="sync" size={15} color="#FFFFFF" />
                <Text style={styles.primaryRedBtnText}>Retry Connection</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.secondaryNeutralBtn} onPress={onClose} activeOpacity={0.85}>
                <Text style={styles.secondaryNeutralBtnText}>Close</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : order ? (
          <ScrollView
            contentContainerStyle={[
              styles.scrollContent,
              { paddingBottom: Math.max(insets.bottom + 24, 40) },
            ]}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={isRefreshing}
                onRefresh={() => {
                  void handleManualRefresh();
                }}
                tintColor={Palette.primaryRed}
                colors={[Palette.primaryRed]}
              />
            }
          >
            {/* POLLING NOTICE (If WebSocket is offline) */}
            {trackingState.trackingMode === 'polling' && !isCancelled && !isCompleted && (
              <View style={styles.pollingNoticeBanner}>
                <AYIcon name="sync" size={14} color={Palette.tertiaryText} />
                <Text style={styles.pollingNoticeText}>
                  Live Polling Active • Checking kitchen status every few seconds
                </Text>
              </View>
            )}

            {/* B. HERO STATUS SECTION */}
            {!isCancelled &&
            !isCompleted &&
            (order.status === 'CONFIRMED' || order.status === 'PAID') ? (
              <View style={styles.heroCardConfirmed} testID="confirmed-hero-card">
                <View style={styles.confirmedHeroTopRow}>
                  <View style={styles.confirmedCheckIconBox}>
                    <AYIcon name="check_circle" size={24} color="#FFFFFF" />
                  </View>
                  <Text style={styles.confirmedHeroTime}>
                    {formatTime(order.updatedAt) ? `Updated at ${formatTime(order.updatedAt)}` : 'Live'}
                  </Text>
                </View>

                <Text style={styles.confirmedHeroEyebrow}>PAYSTACK SETTLEMENT CONFIRMED</Text>
                <Text style={styles.confirmedHeroTitle}>Your Order is in the Kitchen</Text>
                <Text style={styles.confirmedHeroDesc}>
                  {isDelivery
                    ? 'Payment has been verified and your order is now queued for kitchen acceptance and preparation.'
                    : 'Payment has been verified and our King Jaja counter team is queueing your pickup ticket.'}
                </Text>

                <View style={styles.confirmedRefDivider} />
                <View style={styles.confirmedRefRow}>
                  <Text style={styles.confirmedRefLabel}>ORDER REFERENCE</Text>
                  <Text style={styles.confirmedRefValue} selectable>
                    #{order.orderNumber}
                  </Text>
                </View>
              </View>
            ) : (
              heroDetails && (
                <View style={[styles.heroCard, isCancelled && styles.heroCardCancelled]}>
                  <View style={styles.heroHeaderRow}>
                    <View style={[styles.heroBadge, { backgroundColor: heroDetails.badgeBg }]}>
                      <Text style={[styles.heroBadgeText, { color: heroDetails.badgeColor }]}>
                        {heroDetails.badgeText}
                      </Text>
                    </View>
                    <Text style={styles.heroTimeText}>
                      {formatTime(order.updatedAt) ? `Updated at ${formatTime(order.updatedAt)}` : 'Live'}
                    </Text>
                  </View>

                  <View style={styles.heroMainRow}>
                    <View style={[styles.heroIconBox, isCancelled && styles.heroIconBoxCancelled]}>
                      <AYIcon
                        name={heroDetails.icon}
                        size={24}
                        color={isCancelled ? Palette.statusDanger : Palette.chocolateBrown}
                      />
                    </View>
                    <View style={{ flex: 1, marginLeft: 12 }}>
                      <Text style={styles.heroTitle}>{heroDetails.title}</Text>
                      <Text style={styles.heroDesc}>{heroDetails.desc}</Text>
                    </View>
                  </View>

                  {/* Refund Notice for cancelled paid orders */}
                  {isCancelled && order.refundStatus && order.refundStatus !== 'NOT_APPLICABLE' && (
                    <View style={styles.refundBox}>
                      <View style={styles.inlineIconRow}>
                        <AYIcon name="credit_card" size={14} color={Palette.tertiaryText} />
                        <Text style={styles.refundBoxTitle}>Paystack Refund Notice</Text>
                      </View>
                      <Text style={styles.refundBoxText}>
                        {order.refundStatus === 'REFUNDED'
                          ? 'Your payment was confirmed refunded by store management.'
                          : 'Your order was cancelled after payment. A refund has been flagged for manager review.'}
                      </Text>
                    </View>
                  )}
                </View>
              )
            )}

            {/* HANDOVER / COLLECTION VERIFICATION CODE CARD (Paid active delivery & pickup orders) */}
            {showActiveDeliveryCode && order.deliveryVerificationCode && (
              <View style={styles.deliveryCodeCard} testID="delivery-verification-code-card">
                <View style={styles.deliveryCodeHeaderRow}>
                  <Text style={styles.deliveryCodeLabel}>
                    {isDelivery ? 'DELIVERY VERIFICATION CODE' : 'PICKUP VERIFICATION CODE'}
                  </Text>
                  <View style={styles.deliveryCodePill}>
                    <Text style={styles.deliveryCodePillText}>
                      {isDelivery ? 'HANDOVER' : 'COLLECTION'}
                    </Text>
                  </View>
                </View>

                <View style={styles.deliveryCodeBodyRow}>
                  <Text
                    style={styles.deliveryCodeDigits}
                    selectable
                    accessibilityLabel={`${
                      isDelivery ? 'Delivery' : 'Pickup'
                    } verification code ${order.deliveryVerificationCode}`}
                    testID="delivery-verification-code-value"
                  >
                    {order.deliveryVerificationCode}
                  </Text>

                  <TouchableOpacity
                    style={[styles.deliveryCodeCopyBtn, codeCopied && styles.deliveryCodeCopyBtnActive]}
                    onPress={handleCopyDeliveryCode}
                    activeOpacity={0.85}
                    accessibilityRole="button"
                    accessibilityLabel={`Copy ${
                      isDelivery ? 'delivery' : 'pickup'
                    } verification code`}
                    testID="delivery-verification-code-copy-btn"
                  >
                    <Text
                      style={[
                        styles.deliveryCodeCopyText,
                        codeCopied && styles.deliveryCodeCopyTextActive,
                      ]}
                    >
                      {codeCopied ? 'Copied ✓' : 'Copy'}
                    </Text>
                  </TouchableOpacity>
                </View>

                <Text style={styles.deliveryCodeHint}>
                  {isDelivery
                    ? 'Share this code with your rider when your order arrives.'
                    : 'Share this code with AY Pizza counter staff when collecting your order.'}
                </Text>
              </View>
            )}

            {showVerifiedDeliveryBadge && (
              <View style={styles.deliveryCodeVerifiedCard} testID="delivery-code-verified-badge">
                <View style={styles.inlineIconRow}>
                  <AYIcon name="verified" size={16} color={Palette.statusSuccess} />
                  <Text style={styles.deliveryCodeVerifiedTitle}>
                    {isDelivery
                      ? 'Delivery Handover Code Verified'
                      : 'Pickup Collection Code Verified'}
                  </Text>
                </View>
                <Text style={styles.deliveryCodeVerifiedSubtitle}>
                  {isDelivery
                    ? 'Your order handover was confirmed with your courier.'
                    : 'Your order collection was confirmed at the AY Pizza counter.'}
                </Text>
              </View>
            )}

            {/* CANCEL ORDER ACTION (Eligible ONLY while CONFIRMED) */}
            {canCustomerCancel && (
              <View style={styles.cancellationCard}>
                <View style={styles.cancellationTextCol}>
                  <Text style={styles.cancellationTitle}>Change of Plans?</Text>
                  <Text style={styles.cancellationSubtitle}>
                    Your order is awaiting kitchen acceptance. You can cancel now for a full refund review before baking starts.
                  </Text>
                </View>
                <TouchableOpacity
                  style={styles.cancelActionBtn}
                  onPress={() => setCancelModalVisible(true)}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel="Cancel this order"
                  testID="tracking-cancel-order-btn"
                >
                  <AYIcon name="close" size={14} color={Palette.statusDanger} />
                  <Text style={styles.cancelActionBtnText}>Cancel Order</Text>
                </TouchableOpacity>
              </View>
            )}

            {/* PREPARATION IN PROGRESS NOTICE (When order is accepted and self-service cancellation is blocked) */}
            {isOrderAcceptedByKitchen && (
              <View style={styles.inOvenNoticeBox}>
                <View style={styles.inOvenIconBox}>
                  <AYIcon name="local_pizza" size={18} color={Palette.primaryRed} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inOvenNoticeTitle}>Preparation in Progress</Text>
                  <Text style={styles.inOvenNoticeText}>
                    The kitchen has accepted your order and fresh baking has commenced. Self-service cancellation is closed to prevent food waste. For urgent inquiries, please call the store directly.
                  </Text>
                </View>
              </View>
            )}

            {/* C. VISUAL ORDER JOURNEY (Dual-Track Progress Stepper) */}
            {!isCancelled && (
              <View style={styles.card}>
                <View style={styles.cardHeaderRow}>
                  <View style={styles.inlineIconRow}>
                    <AYIcon
                      name={isDelivery ? 'local_shipping' : 'storefront'}
                      size={16}
                      color={Palette.chocolateBrown}
                    />
                    <Text style={styles.cardHeaderTitle}>
                      {isDelivery ? 'Delivery Progress Timeline' : 'Pickup Counter Progress'}
                    </Text>
                  </View>
                  <Text style={styles.stageCounterText}>
                    Stage {Math.min(currentStepIndex + 1, milestones.length)} of {milestones.length}
                  </Text>
                </View>

                <View style={styles.timelineContainer}>
                  {milestones.map((step, idx) => {
                    const isPassed = idx < currentStepIndex || (idx === currentStepIndex && isCompleted);
                    const isCurrent = idx === currentStepIndex && !isCompleted;
                    const isUpcoming = idx > currentStepIndex;
                    const isLast = idx === milestones.length - 1;
                    const stepTimestamp = getStepTimestamp(step, order);

                    return (
                      <View key={step.status} style={styles.timelineStepRow}>
                        {/* Step Icon Column */}
                        <View style={styles.timelineIconCol}>
                          <View
                            style={[
                              styles.timelineCircle,
                              isPassed && styles.timelineCirclePassed,
                              isCurrent && styles.timelineCircleCurrent,
                              isUpcoming && styles.timelineCircleUpcoming,
                            ]}
                          >
                            <AYIcon
                              name={isPassed ? 'check' : step.icon}
                              size={14}
                              color={
                                isPassed
                                  ? Palette.statusSuccess
                                  : isCurrent
                                  ? Palette.primaryRed
                                  : Palette.textMuted
                              }
                            />
                          </View>
                          {!isLast && (
                            <View
                              style={[
                                styles.timelineConnector,
                                isPassed && styles.timelineConnectorPassed,
                              ]}
                            />
                          )}
                        </View>

                        {/* Step Content Column */}
                        <View style={styles.timelineContentCol}>
                          <View style={styles.stepTitleRow}>
                            <Text
                              style={[
                                styles.stepLabel,
                                isPassed && styles.stepLabelPassed,
                                isCurrent && styles.stepLabelCurrent,
                                isUpcoming && styles.stepLabelUpcoming,
                              ]}
                            >
                              {step.label}
                            </Text>
                            {stepTimestamp && (
                              <Text style={styles.stepTimestamp}>{stepTimestamp}</Text>
                            )}
                          </View>
                          <Text
                            style={[
                              styles.stepDesc,
                              isCurrent && styles.stepDescCurrent,
                            ]}
                          >
                            {step.description}
                          </Text>
                        </View>
                      </View>
                    );
                  })}
                </View>
              </View>
            )}

            {/* PUSH NOTIFICATION PROMPT (If not yet enabled) */}
            {permissionState !== 'granted' && !isCancelled && !isCompleted && (
              <View style={styles.notifCard}>
                <View style={styles.notifHeader}>
                  <View style={styles.notifIconBox}>
                    <AYIcon name="notifications" size={20} color={Palette.tertiaryText} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.notifTitle}>Enable Push Alerts</Text>
                    <Text style={styles.notifSubtitle}>
                      Get instant alerts when your pizza enters the oven, is boxed, and dispatched.
                    </Text>
                  </View>
                </View>
                {notifMessage && (
                  <Text style={styles.notifFeedbackText}>{notifMessage}</Text>
                )}
                <TouchableOpacity
                  style={styles.notifBtn}
                  onPress={handleEnableNotifications}
                  disabled={isRegisteringNotifs}
                  activeOpacity={0.85}
                >
                  {isRegisteringNotifs ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <>
                      <AYIcon name="notifications" size={16} color="#FFFFFF" />
                      <Text style={styles.notifBtnText}>Turn On Push Alerts</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            )}

            {/* D. FULFILLMENT DESTINATION & INSTRUCTIONS */}
            <View style={styles.card}>
              <View style={[styles.inlineIconRow, { marginBottom: 12 }]}>
                <AYIcon
                  name={isDelivery ? 'location_on' : 'storefront'}
                  size={16}
                  color={Palette.chocolateBrown}
                />
                <Text style={styles.cardHeaderTitle}>
                  {isDelivery ? 'Delivery Details' : 'Pickup Stand Instructions'}
                </Text>
              </View>

              {isDelivery ? (
                <View style={styles.infoBlock}>
                  <View style={styles.infoRow}>
                    <Text style={styles.infoLabel}>Landmark:</Text>
                    <Text style={styles.infoValue}>
                      {order.landmarkName || 'UNILAG Campus'}
                    </Text>
                  </View>
                  {order.deliveryAddress && (
                    <View style={styles.infoRow}>
                      <Text style={styles.infoLabel}>Address/Room:</Text>
                      <Text style={styles.infoValue}>{order.deliveryAddress}</Text>
                    </View>
                  )}
                  {order.deliveryNotes && (
                    <View style={styles.infoRow}>
                      <Text style={styles.infoLabel}>Rider Note:</Text>
                      <Text style={styles.infoValue}>{order.deliveryNotes}</Text>
                    </View>
                  )}
                  {order.guestPhone && (
                    <View style={styles.infoRow}>
                      <Text style={styles.infoLabel}>Contact:</Text>
                      <Text style={styles.infoValue}>{order.guestPhone}</Text>
                    </View>
                  )}
                </View>
              ) : (
                <View style={styles.infoBlock}>
                  <View style={styles.infoRow}>
                    <Text style={styles.infoLabel}>Location:</Text>
                    <Text style={styles.infoValue}>{Brand.location.address}</Text>
                  </View>
                  <View style={styles.infoRow}>
                    <Text style={styles.infoLabel}>Stand Area:</Text>
                    <Text style={styles.infoValue}>{Brand.location.city}</Text>
                  </View>
                  <View style={styles.infoRow}>
                    <Text style={styles.infoLabel}>Hours:</Text>
                    <Text style={styles.infoValue}>10:00 AM – 9:00 PM WAT Daily</Text>
                  </View>
                  <View style={styles.pickupInstructionBox}>
                    <View style={styles.inlineIconRow}>
                      <AYIcon name="info" size={14} color={Palette.chocolateBrown} />
                      <Text style={styles.pickupInstructionTitle}>How to Collect:</Text>
                    </View>
                    <Text style={styles.pickupInstructionText}>
                      Walk up to the AY Pizza Stand opposite King Jaja Hall and show your order reference (#{order.orderNumber}) and verification code to the counter crew.
                    </Text>
                  </View>
                </View>
              )}
            </View>

            {/* E. ORDERED ITEMS SUMMARY & PAYMENT */}
            <View style={styles.card}>
              <View style={styles.cardHeaderRow}>
                <View style={styles.inlineIconRow}>
                  <AYIcon name="local_pizza" size={16} color={Palette.chocolateBrown} />
                  <Text style={styles.cardHeaderTitle}>Ordered Items ({totalItemCount})</Text>
                </View>
                <View
                  style={[
                    styles.paidBadge,
                    {
                      backgroundColor: paymentPresentation.badgeBg,
                      borderColor: paymentPresentation.badgeBorder,
                    },
                  ]}
                  testID="tracking-payment-badge"
                >
                  <AYIcon name={paymentPresentation.badgeIcon} size={11} color={paymentPresentation.badgeText} />
                  <Text style={[styles.paidBadgeText, { color: paymentPresentation.badgeText }]}>
                    {paymentPresentation.badgeLabel}
                  </Text>
                </View>
              </View>

              {(order.items || []).map((item, idx) => {
                const displayCustomizations = (item.customizations || []).filter(
                  (c: any) =>
                    !c.optionId ||
                    (c.optionId !== HALF_AND_HALF_OPTION_ID && !c.optionId.startsWith('half-'))
                );
                const itemFlavors = (item as any).flavors;

                return (
                  <View key={item.id || idx} style={styles.itemRow}>
                    {item.halfSecondaryFlavor ? (
                      <HalfHalfSplitPreview
                        variant="thumb"
                        primaryName={item.productName}
                        primaryImage={getProductImage(item.productName)}
                        secondaryName={item.halfSecondaryFlavor}
                        secondaryImage={getProductImage(item.halfSecondaryFlavor)}
                        style={styles.itemThumb}
                        testID={`tracking-half-preview-${item.id || idx}`}
                      />
                    ) : (
                      <Image
                        source={getProductImage(item.productName)}
                        style={styles.itemImageThumb}
                        resizeMode="cover"
                      />
                    )}
                    <View style={{ flex: 1, marginRight: 10 }}>
                      <Text style={styles.itemName}>
                        {item.quantity}x {item.productName}
                        {item.sizeName ? ` (${item.sizeName})` : ''}
                      </Text>
                      {item.halfSecondaryFlavor && (
                        <Text style={styles.itemCustomization}>
                          • Half & Half: {item.halfSecondaryFlavor}
                        </Text>
                      )}
                      {Array.isArray(itemFlavors) && itemFlavors.length > 0 && (
                        <Text style={styles.itemCustomization}>
                          • Flavors: {itemFlavors.join(', ')}
                        </Text>
                      )}
                      {displayCustomizations.map((c: any, cIdx: number) => (
                        <Text key={cIdx} style={styles.itemCustomization}>
                          • +{c.optionName} (₦{c.price.toLocaleString()})
                        </Text>
                      ))}
                      {item.specialInstructions && (
                        <Text style={styles.itemCustomization}>
                          • Note: {item.specialInstructions}
                        </Text>
                      )}
                    </View>
                    <Text style={styles.itemPrice}>
                      ₦{(item.itemTotal || item.basePrice * item.quantity).toLocaleString()}
                    </Text>
                  </View>
                );
              })}

              <View style={styles.summaryDivider} />

              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Subtotal:</Text>
                <Text style={styles.summaryVal}>₦{order.subtotal.toLocaleString()}</Text>
              </View>
              {isDelivery ? (
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>Delivery Fee ({order.landmarkName || 'Campus'}):</Text>
                  <Text style={styles.summaryVal}>₦{order.deliveryFee.toLocaleString()}</Text>
                </View>
              ) : (
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>Store Pickup Fee:</Text>
                  <Text style={[styles.summaryVal, { color: '#16A34A' }]}>FREE</Text>
                </View>
              )}
              {order.discountAmount > 0 && (
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>Discount:</Text>
                  <Text style={[styles.summaryVal, { color: Colors.brandRed }]}>
                    -₦{order.discountAmount.toLocaleString()}
                  </Text>
                </View>
              )}

              <View style={[styles.summaryRow, styles.totalRow]}>
                <Text style={styles.totalLabel} testID="tracking-summary-total-label">
                  {paymentPresentation.totalLabel}
                </Text>
                <Text style={styles.totalVal}>₦{order.total.toLocaleString()}</Text>
              </View>
            </View>

            {/* RECEIPT INTEGRATION: Official Digital Receipt (Expandable Section) */}
            <View style={styles.card}>
              <View style={styles.receiptHeaderRow}>
                <View style={{ flex: 1, marginRight: 12 }}>
                  <View style={styles.inlineIconRow}>
                    <AYIcon name="receipt_long" size={16} color={Palette.chocolateBrown} />
                    <Text style={styles.receiptSectionTitle}>Digital Order Receipt</Text>
                  </View>
                  <Text style={styles.receiptSectionSubtitle}>
                    {isReceiptExpanded
                      ? 'Official itemized tax invoice & payment details'
                      : 'Tap to view official itemized tax invoice & share receipt'}
                  </Text>
                </View>
                <TouchableOpacity
                  style={styles.receiptToggleBtn}
                  onPress={() => setIsReceiptExpanded((prev) => !prev)}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel={isReceiptExpanded ? 'Hide full receipt' : 'View full receipt'}
                  testID="tracking-toggle-receipt-btn"
                >
                  <Text style={styles.receiptToggleBtnText}>
                    {isReceiptExpanded ? 'Hide Receipt' : 'View Full Receipt'}
                  </Text>
                </TouchableOpacity>
              </View>

              {isReceiptExpanded && (
                <View style={styles.fullReceiptContainer} testID="tracking-full-receipt-container">
                  {/* Brand Header */}
                  <View style={styles.receiptCardHeader}>
                    <Image source={BrandLogo} style={styles.receiptBrandLogo} resizeMode="contain" />
                    <Text style={styles.receiptBrandTitle}>{Brand.officialWordmark}</Text>
                    <Text style={styles.receiptBrandTagline}>{Brand.officialTagline}</Text>
                    <Text style={styles.receiptBrandAddress}>{Brand.location.address}</Text>
                    <Text style={styles.receiptTimestampText}>
                      Date: {order.createdAt ? new Date(order.createdAt).toLocaleString('en-GB') : 'Just now'}
                    </Text>
                  </View>

                  <View style={styles.receiptDivider} />

                  {/* Metadata Rows */}
                  <View style={styles.receiptMetaRow}>
                    <Text style={styles.receiptMetaLabel}>Order Number:</Text>
                    <Text style={styles.receiptMetaValueHighlight}>#{order.orderNumber}</Text>
                  </View>
                  <View style={styles.receiptMetaRow}>
                    <Text style={styles.receiptMetaLabel}>Payment Method:</Text>
                    <Text style={styles.receiptMetaValue}>Paystack</Text>
                  </View>
                  {order.paymentReference ? (
                    <View style={styles.receiptMetaRow}>
                      <Text style={styles.receiptMetaLabel}>Payment Ref:</Text>
                      <Text style={styles.receiptMetaValue}>
                        {order.paymentReference.length > 20
                          ? `${order.paymentReference.slice(0, 18)}...`
                          : order.paymentReference}
                      </Text>
                    </View>
                  ) : null}
                  <View style={styles.receiptMetaRow}>
                    <Text style={styles.receiptMetaLabel}>Payment Status:</Text>
                    <Text
                      style={[
                        styles.receiptMetaValue,
                        styles.receiptMetaValueRight,
                        { color: paymentPresentation.badgeText },
                      ]}
                      testID="tracking-receipt-payment-status"
                    >
                      {paymentPresentation.statusText}
                    </Text>
                  </View>
                  <View style={styles.receiptMetaRow}>
                    <Text style={styles.receiptMetaLabel}>Customer:</Text>
                    <Text style={styles.receiptMetaValue}>
                      {order.guestName || 'Valued Customer'}
                    </Text>
                  </View>
                  <View style={styles.receiptMetaRow}>
                    <Text style={styles.receiptMetaLabel}>Fulfillment:</Text>
                    <Text style={styles.receiptMetaValue}>
                      {isDelivery
                        ? `Campus Delivery (${order.landmarkName || 'UNILAG Campus'})`
                        : 'Counter Pickup at King Jaja'}
                    </Text>
                  </View>
                  {isDelivery && order.deliveryAddress ? (
                    <View style={styles.receiptMetaRow}>
                      <Text style={styles.receiptMetaLabel}>Delivery Address:</Text>
                      <Text style={[styles.receiptMetaValue, { flex: 1, textAlign: 'right', marginLeft: 12 }]}>
                        {order.deliveryAddress}
                      </Text>
                    </View>
                  ) : null}

                  <View style={styles.receiptDivider} />

                  {/* Itemized Items */}
                  <Text style={styles.receiptItemsTitle}>Purchased Items</Text>
                  {(order.items || []).map((item, idx) => {
                    const receiptCustomizations = (item.customizations || []).filter(
                      (c: any) =>
                        !c.optionId ||
                        (c.optionId !== HALF_AND_HALF_OPTION_ID && !c.optionId.startsWith('half-'))
                    );
                    const receiptFlavors = (item as any).flavors;

                    return (
                      <View key={item.id || idx} style={styles.receiptItemRow}>
                        <View style={{ flex: 1, paddingRight: 8 }}>
                          <Text style={styles.receiptItemName}>
                            {item.quantity}x {item.productName}
                            {item.sizeName ? ` (${item.sizeName})` : ''}
                          </Text>
                          {item.halfSecondaryFlavor && (
                            <Text style={styles.receiptItemSubtext}>Half: {item.halfSecondaryFlavor}</Text>
                          )}
                          {Array.isArray(receiptFlavors) && receiptFlavors.length > 0 && (
                            <Text style={styles.receiptItemSubtext}>
                              Flavors: {receiptFlavors.join(', ')}
                            </Text>
                          )}
                          {receiptCustomizations.map((c: any, i: number) => (
                            <Text key={i} style={styles.receiptItemSubtext}>
                              + {c.optionName}
                            </Text>
                          ))}
                          {item.specialInstructions && (
                            <Text style={styles.receiptItemSubtext}>
                              Note: {item.specialInstructions}
                            </Text>
                          )}
                        </View>
                        <Text style={styles.receiptItemPrice}>
                          ₦{(item.itemTotal || item.basePrice * item.quantity).toLocaleString()}
                        </Text>
                      </View>
                    );
                  })}

                  <View style={styles.receiptDivider} />

                  {/* Financial Summary */}
                  <View style={styles.receiptSummaryRow}>
                    <Text style={styles.receiptSummaryLabel}>Subtotal:</Text>
                    <Text style={styles.receiptSummaryValue}>₦{order.subtotal.toLocaleString()}</Text>
                  </View>
                  <View style={styles.receiptSummaryRow}>
                    <Text style={styles.receiptSummaryLabel}>Delivery Fee:</Text>
                    <Text style={styles.receiptSummaryValue}>
                      {order.deliveryFee === 0 ? 'FREE (₦0)' : `₦${order.deliveryFee.toLocaleString()}`}
                    </Text>
                  </View>
                  {order.discountAmount > 0 && (
                    <View style={styles.receiptSummaryRow}>
                      <Text style={styles.receiptSummaryLabel}>Discount:</Text>
                      <Text style={[styles.receiptSummaryValue, { color: Colors.brandRed }]}>
                        -₦{order.discountAmount.toLocaleString()}
                      </Text>
                    </View>
                  )}
                  <View style={[styles.receiptSummaryRow, styles.receiptTotalRow]}>
                    <Text style={styles.receiptTotalLabel} testID="tracking-receipt-total-label">
                      {paymentPresentation.totalLabel}
                    </Text>
                    <Text style={styles.receiptTotalValue}>₦{order.total.toLocaleString()}</Text>
                  </View>

                  {/* Order Timestamps Lifecycle (if present) */}
                  {(order.acceptedAt || order.preparedAt || order.readyAt || order.inTransitAt || order.completedAt) && (
                    <>
                      <View style={styles.receiptDivider} />
                      <Text style={styles.receiptItemsTitle}>Order Lifecycle Timestamps</Text>
                      {order.acceptedAt && (
                        <View style={styles.receiptMetaRow}>
                          <Text style={styles.receiptMetaLabel}>Kitchen Accepted:</Text>
                          <Text style={styles.receiptMetaValue}>
                            {new Date(order.acceptedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </Text>
                        </View>
                      )}
                      {order.preparedAt && (
                        <View style={styles.receiptMetaRow}>
                          <Text style={styles.receiptMetaLabel}>Oven Baked:</Text>
                          <Text style={styles.receiptMetaValue}>
                            {new Date(order.preparedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </Text>
                        </View>
                      )}
                      {order.readyAt && (
                        <View style={styles.receiptMetaRow}>
                          <Text style={styles.receiptMetaLabel}>Ready for Collection:</Text>
                          <Text style={styles.receiptMetaValue}>
                            {new Date(order.readyAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </Text>
                        </View>
                      )}
                      {order.inTransitAt && (
                        <View style={styles.receiptMetaRow}>
                          <Text style={styles.receiptMetaLabel}>Out for Delivery:</Text>
                          <Text style={styles.receiptMetaValue}>
                            {new Date(order.inTransitAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </Text>
                        </View>
                      )}
                      {order.completedAt && (
                        <View style={styles.receiptMetaRow}>
                          <Text style={styles.receiptMetaLabel}>Completed:</Text>
                          <Text style={styles.receiptMetaValue}>
                            {new Date(order.completedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </Text>
                        </View>
                      )}
                    </>
                  )}

                  {/* Share Official Receipt Action */}
                  <TouchableOpacity
                    style={[styles.shareReceiptBtn, isGeneratingPdf && styles.btnDisabled]}
                    onPress={handleShareReceipt}
                    disabled={isGeneratingPdf}
                    activeOpacity={0.85}
                    accessibilityRole="button"
                    accessibilityLabel="Share digital receipt"
                    testID="tracking-share-receipt-btn"
                  >
                    {isGeneratingPdf ? (
                      <View style={styles.shareLoadingRow}>
                        <ActivityIndicator size="small" color={Palette.chocolateBrown} style={{ marginRight: 8 }} />
                        <Text style={styles.shareReceiptBtnText}>Generating PDF...</Text>
                      </View>
                    ) : (
                      <View style={styles.shareLoadingRow}>
                        <AYIcon name="picture_as_pdf" size={16} color={Palette.chocolateBrown} />
                        <Text style={styles.shareReceiptBtnText}>Share Digital Receipt (PDF)</Text>
                      </View>
                    )}
                  </TouchableOpacity>
                </View>
              )}
            </View>

            {/* F. APPEND-ONLY STATUS EVENT AUDIT LOG */}
            {order.events && order.events.length > 0 && (
              <View style={styles.card}>
                <View style={[styles.inlineIconRow, { marginBottom: 12 }]}>
                  <AYIcon name="description" size={16} color={Palette.chocolateBrown} />
                  <Text style={styles.cardHeaderTitle}>Verified Event History</Text>
                </View>
                {order.events.map((evt, idx) => (
                  <View key={evt.id || idx} style={styles.eventRow}>
                    <View style={styles.eventBullet} />
                    <View style={{ flex: 1, marginLeft: 10 }}>
                      <View style={styles.eventTitleRow}>
                        <Text style={styles.eventTitleText}>{evt.title}</Text>
                        <Text style={styles.eventTimeText}>
                          {formatTime(evt.createdAt)}
                        </Text>
                      </View>
                      <Text style={styles.eventDescText}>{evt.description}</Text>
                    </View>
                  </View>
                ))}
              </View>
            )}

            {/* G. STORE ACTIONS & VERIFIED SUPPORT */}
            <View style={styles.supportCard}>
              <Text style={styles.supportCardTitle}>Need Assistance with this Order?</Text>
              <Text style={styles.supportCardSubtitle}>
                Our kitchen & counter crew at King Jaja Hall are standing by.
              </Text>

              <View style={styles.supportActionsRow}>
                <TouchableOpacity
                  style={styles.supportCallBtn}
                  onPress={handleCallStore}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel="Call store phone support"
                >
                  <AYIcon name="call" size={16} color={Palette.chocolateBrown} />
                  <Text style={styles.supportCallBtnText}>Call Store ({Brand.contact.phone})</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.supportWhatsAppBtn}
                  onPress={handleWhatsAppStore}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel="Chat on WhatsApp support"
                >
                  <AYIcon name="support_agent" size={16} color={Palette.statusSuccess} />
                  <Text style={styles.supportWhatsAppBtnText}>Chat on WhatsApp</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.shareOrderBtn}
                  onPress={handleShareOrder}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel="Share order reference"
                >
                  <AYIcon name="share" size={16} color={Palette.chocolateBrown} />
                  <Text style={styles.shareOrderBtnText}>Share Order #{order.orderNumber}</Text>
                </TouchableOpacity>
              </View>
            </View>
          </ScrollView>
        ) : null}

        {order && (
          <CancelOrderConfirmationModal
            visible={cancelModalVisible}
            orderNumber={order.orderNumber}
            orderTotal={order.total}
            isCancelling={isCancellingOrder}
            onConfirm={handleCancelOrder}
            onClose={() => setCancelModalVisible(false)}
          />
        )}
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Palette.canvasCream,
  },
  inlineIconRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 14,
    backgroundColor: Palette.cardWarmIvory,
    borderBottomWidth: 1,
    borderBottomColor: Palette.hairlineWarm,
  },
  headerLeft: {
    flex: 1,
    marginRight: 8,
  },
  headerTagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
    gap: 6,
  },
  headerBrandBadge: {
    ...Typography.labelSm,
    fontSize: 10,
    color: Palette.primaryRed,
  },
  fulfillmentBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.sm,
  },
  badgeDelivery: {
    backgroundColor: Palette.statusInfoBg,
  },
  badgePickup: {
    backgroundColor: Palette.amberSoft,
  },
  fulfillmentBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: Palette.chocolateBrown,
  },
  headerTitle: {
    ...Typography.headlineMd,
    fontSize: 22,
    lineHeight: 28,
    color: Palette.chocolateBrown,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  liveIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: Radius.pill,
  },
  liveIndicatorOn: {
    backgroundColor: Palette.statusSuccessBg,
    borderWidth: 1,
    borderColor: Palette.statusSuccess,
  },
  liveIndicatorOff: {
    backgroundColor: Palette.amberSoft,
    borderWidth: 1,
    borderColor: Palette.goldenOrange,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 5,
  },
  liveDotOn: {
    backgroundColor: Palette.statusSuccess,
  },
  liveDotOff: {
    backgroundColor: Palette.tertiaryText,
  },
  liveText: {
    fontSize: 10,
    fontWeight: '800',
    color: Palette.chocolateBrown,
    letterSpacing: 0.5,
  },
  headerActionBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Palette.surfaceContainer,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerActionBtnText: {
    fontSize: 14,
    color: Palette.chocolateBrown,
  },
  headerCloseText: {
    fontSize: 15,
    fontWeight: 'bold',
    color: Palette.chocolateBrown,
  },
  scrollContent: {
    padding: 16,
  },
  pollingNoticeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Palette.amberSoft,
    borderWidth: 1,
    borderColor: Palette.goldenOrange,
    borderRadius: Radius.md,
    paddingVertical: 8,
    paddingHorizontal: 12,
    marginBottom: 14,
  },
  pollingNoticeText: {
    fontSize: 11,
    fontWeight: '700',
    color: Palette.tertiaryText,
    textAlign: 'center',
  },
  heroCard: {
    backgroundColor: Palette.cardWarmIvory,
    borderRadius: Radius.lg,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    shadowColor: Palette.chocolateBrown,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  heroCardConfirmed: {
    backgroundColor: '#3E2723',
    borderRadius: Radius.lg,
    padding: Spacing.xl,
    marginBottom: Spacing.lg,
    borderWidth: 1,
    borderColor: '#3E2723',
    alignItems: 'center',
  },
  confirmedHeroTopRow: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  confirmedCheckIconBox: {
    width: 44,
    height: 44,
    borderRadius: Radius.md,
    backgroundColor: Palette.primaryRed,
    justifyContent: 'center',
    alignItems: 'center',
  },
  confirmedHeroTime: {
    fontSize: 11,
    color: Palette.surfaceContainer,
    fontWeight: '600',
  },
  confirmedHeroEyebrow: {
    ...Typography.labelSm,
    color: Palette.goldenOrange,
    letterSpacing: 1.1,
    textAlign: 'center',
    marginBottom: Spacing.xs,
  },
  confirmedHeroTitle: {
    ...Typography.heroTitle,
    color: Palette.warmCream,
    textAlign: 'center',
    marginBottom: Spacing.xs,
  },
  confirmedHeroDesc: {
    fontSize: 12,
    color: Palette.warmCream,
    lineHeight: 18,
    textAlign: 'center',
    opacity: 0.92,
  },
  confirmedRefDivider: {
    width: '100%',
    height: 1,
    backgroundColor: Palette.outline,
    marginVertical: Spacing.md,
  },
  confirmedRefRow: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  confirmedRefLabel: {
    ...Typography.labelSm,
    color: Palette.warmCream,
  },
  confirmedRefValue: {
    fontSize: 14,
    fontWeight: '800',
    color: Palette.goldenOrange,
    fontVariant: FontFamilies.tabularVariant,
  },
  heroCardCancelled: {
    backgroundColor: Palette.primaryRedSoft,
    borderColor: Palette.borderBrandRed,
  },
  heroHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  heroBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.sm,
  },
  heroBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  heroTimeText: {
    fontSize: 11,
    color: Palette.textSecondary,
    fontWeight: '600',
    fontVariant: FontFamilies.tabularVariant,
  },
  heroMainRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  heroIconBox: {
    width: 44,
    height: 44,
    borderRadius: Radius.md,
    backgroundColor: Palette.surfaceContainer,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    justifyContent: 'center',
    alignItems: 'center',
  },
  heroIconBoxCancelled: {
    backgroundColor: Palette.cardWarmIvory,
    borderColor: Palette.borderBrandRed,
  },
  heroTitle: {
    ...Typography.headlineMd,
    fontSize: 19,
    lineHeight: 24,
    color: Palette.chocolateBrown,
  },
  heroDesc: {
    fontSize: 12,
    color: Palette.textSecondary,
    lineHeight: 18,
    marginTop: 4,
  },
  refundBox: {
    marginTop: 12,
    padding: 10,
    backgroundColor: Palette.amberSoft,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Palette.borderGold,
  },
  refundBoxTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: Palette.tertiaryText,
  },
  refundBoxText: {
    fontSize: 11,
    color: Palette.chocolateBrown,
    lineHeight: 15,
    marginTop: 3,
  },
  cancellationCard: {
    backgroundColor: Palette.amberSoft,
    borderRadius: Radius.lg,
    padding: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: Palette.borderGold,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  cancellationTextCol: {
    flex: 1,
  },
  cancellationTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: Palette.chocolateBrown,
    marginBottom: 2,
  },
  cancellationSubtitle: {
    fontSize: 11,
    lineHeight: 15,
    color: Palette.tertiaryText,
    fontWeight: '500',
  },
  cancelActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Palette.cardWarmIvory,
    borderWidth: 1.5,
    borderColor: Palette.statusDanger,
    borderRadius: Radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 44,
    justifyContent: 'center',
  },
  cancelActionBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: Palette.statusDanger,
  },
  inOvenNoticeBox: {
    backgroundColor: Palette.primaryRedSoft,
    borderRadius: Radius.lg,
    padding: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: Palette.borderBrandRed,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  inOvenIconBox: {
    width: 32,
    height: 32,
    borderRadius: Radius.pill,
    backgroundColor: Palette.cardWarmIvory,
    borderWidth: 1,
    borderColor: Palette.borderBrandRed,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 2,
  },
  inOvenNoticeTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: Palette.onRedSoft,
    marginBottom: 2,
  },
  inOvenNoticeText: {
    fontSize: 11,
    lineHeight: 16,
    color: Palette.chocolateBrown,
    fontWeight: '500',
  },
  card: {
    backgroundColor: Palette.cardWarmIvory,
    borderRadius: Radius.lg,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    shadowColor: Palette.chocolateBrown,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 5,
    elevation: 2,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
    gap: 8,
  },
  cardHeaderTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: Palette.chocolateBrown,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  stageCounterText: {
    fontSize: 11,
    fontWeight: '700',
    color: Palette.textMuted,
    fontVariant: FontFamilies.tabularVariant,
  },
  timelineContainer: {
    paddingLeft: 4,
    paddingTop: 4,
  },
  timelineStepRow: {
    flexDirection: 'row',
  },
  timelineIconCol: {
    alignItems: 'center',
    width: 32,
  },
  timelineCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1.5,
  },
  timelineCirclePassed: {
    backgroundColor: Palette.statusSuccessBg,
    borderColor: Palette.statusSuccess,
  },
  timelineCircleCurrent: {
    backgroundColor: Palette.primaryRedSoft,
    borderColor: Palette.primaryRed,
  },
  timelineCircleUpcoming: {
    backgroundColor: Palette.surfaceContainer,
    borderColor: Palette.hairlineWarm,
  },
  timelineConnector: {
    width: 2,
    height: 28,
    backgroundColor: Palette.hairlineWarm,
  },
  timelineConnectorPassed: {
    backgroundColor: Palette.statusSuccess,
  },
  timelineContentCol: {
    marginLeft: 12,
    paddingBottom: 16,
    flex: 1,
  },
  stepTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  stepLabel: {
    fontSize: 13,
    fontWeight: '700',
  },
  stepLabelPassed: {
    color: Palette.chocolateBrown,
  },
  stepLabelCurrent: {
    color: Palette.primaryRed,
    fontWeight: '800',
  },
  stepLabelUpcoming: {
    color: Palette.textMuted,
  },
  stepTimestamp: {
    fontSize: 11,
    color: Palette.textSecondary,
    fontWeight: '600',
    fontVariant: FontFamilies.tabularVariant,
  },
  stepDesc: {
    fontSize: 11,
    color: Palette.textSecondary,
    marginTop: 2,
    lineHeight: 15,
  },
  stepDescCurrent: {
    color: Palette.chocolateBrown,
    fontWeight: '500',
  },
  notifCard: {
    backgroundColor: Palette.amberSoft,
    borderRadius: Radius.lg,
    padding: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: Palette.goldenOrange,
  },
  notifHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  notifIconBox: {
    width: 36,
    height: 36,
    borderRadius: Radius.md,
    backgroundColor: Palette.cardWarmIvory,
    borderWidth: 1,
    borderColor: Palette.borderGold,
    justifyContent: 'center',
    alignItems: 'center',
  },
  notifTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: Palette.chocolateBrown,
  },
  notifSubtitle: {
    fontSize: 11,
    color: Palette.textSecondary,
    marginTop: 2,
    lineHeight: 15,
  },
  notifFeedbackText: {
    fontSize: 11,
    color: Palette.tertiaryText,
    marginTop: 6,
    fontWeight: '700',
  },
  notifBtn: {
    marginTop: 10,
    backgroundColor: Palette.primaryRed,
    paddingVertical: 10,
    borderRadius: Radius.md,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    minHeight: 44,
    justifyContent: 'center',
  },
  notifBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  infoBlock: {
    gap: 8,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  infoLabel: {
    fontSize: 12,
    color: Palette.textSecondary,
    width: 98,
    fontWeight: '600',
  },
  infoValue: {
    fontSize: 12,
    color: Palette.chocolateBrown,
    fontWeight: '700',
    flex: 1,
  },
  pickupInstructionBox: {
    marginTop: 8,
    padding: 10,
    backgroundColor: Palette.surfaceContainer,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
  },
  pickupInstructionTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: Palette.chocolateBrown,
  },
  pickupInstructionText: {
    fontSize: 11,
    color: Palette.chocolateBrown,
    lineHeight: 16,
    marginTop: 3,
  },
  paidBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Palette.statusSuccessBg,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Palette.statusSuccess,
  },
  paidBadgeText: {
    fontSize: 10,
    fontWeight: '900',
    color: Palette.statusSuccess,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: Palette.hairlineWarm,
    gap: 10,
  },
  itemThumb: {
    width: 48,
    height: 48,
    borderRadius: Radius.sm,
  },
  itemImageThumb: {
    width: 48,
    height: 48,
    borderRadius: Radius.sm,
    backgroundColor: Palette.surfaceContainer,
  },
  itemName: {
    fontSize: 13,
    fontWeight: '700',
    color: Palette.chocolateBrown,
  },
  itemCustomization: {
    fontSize: 11,
    color: Palette.textSecondary,
    marginTop: 2,
  },
  itemPrice: {
    color: Palette.primaryRed,
    fontSize: 13,
    fontWeight: '800',
    fontVariant: FontFamilies.tabularVariant,
  },
  summaryDivider: {
    height: 1,
    backgroundColor: Palette.hairlineWarm,
    marginVertical: 10,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 5,
  },
  summaryLabel: {
    fontSize: 12,
    color: Palette.textSecondary,
  },
  summaryVal: {
    fontSize: 12,
    color: Palette.chocolateBrown,
    fontWeight: '700',
    fontVariant: FontFamilies.tabularVariant,
  },
  totalRow: {
    marginTop: 6,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: Palette.hairlineWarm,
  },
  totalLabel: {
    color: Palette.chocolateBrown,
    fontSize: 15,
    fontWeight: '900',
  },
  totalValue: {
    color: Palette.primaryRed,
    fontSize: 17,
    fontWeight: '900',
    fontVariant: FontFamilies.tabularVariant,
  },
  totalVal: {
    color: Palette.primaryRed,
    fontSize: 17,
    fontWeight: '900',
    fontVariant: FontFamilies.tabularVariant,
  },
  eventRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  eventBullet: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Palette.primaryRed,
    marginTop: 4,
  },
  eventTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  eventTitleText: {
    fontSize: 12,
    fontWeight: '800',
    color: Palette.chocolateBrown,
  },
  eventTimeText: {
    fontSize: 10,
    color: Palette.textMuted,
    fontWeight: '600',
    fontVariant: FontFamilies.tabularVariant,
  },
  eventDescText: {
    fontSize: 11,
    color: Palette.textSecondary,
    marginTop: 1,
    lineHeight: 15,
  },
  supportCard: {
    backgroundColor: Palette.cardWarmIvory,
    borderRadius: Radius.lg,
    padding: 16,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
  },
  supportCardTitle: {
    ...Typography.headlineMd,
    fontSize: 18,
    lineHeight: 24,
    color: Palette.chocolateBrown,
  },
  supportCardSubtitle: {
    fontSize: 12,
    color: Palette.textSecondary,
    marginTop: 2,
    marginBottom: 14,
  },
  supportActionsRow: {
    gap: 10,
  },
  supportCallBtn: {
    flexDirection: 'row',
    gap: 8,
    backgroundColor: Palette.surfaceContainer,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    borderRadius: Radius.md,
    paddingVertical: 12,
    alignItems: 'center',
    minHeight: 44,
    justifyContent: 'center',
  },
  supportCallBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: Palette.chocolateBrown,
  },
  supportWhatsAppBtn: {
    flexDirection: 'row',
    gap: 8,
    backgroundColor: Palette.statusSuccessBg,
    borderWidth: 1,
    borderColor: Palette.statusSuccess,
    borderRadius: Radius.md,
    paddingVertical: 12,
    alignItems: 'center',
    minHeight: 44,
    justifyContent: 'center',
  },
  supportWhatsAppBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: Palette.statusSuccess,
  },
  shareOrderBtn: {
    flexDirection: 'row',
    gap: 8,
    backgroundColor: Palette.cardWarmIvory,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    borderRadius: Radius.md,
    paddingVertical: 12,
    alignItems: 'center',
    minHeight: 44,
    justifyContent: 'center',
  },
  shareOrderBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: Palette.chocolateBrown,
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  loadingTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: Palette.chocolateBrown,
    marginTop: 16,
    textAlign: 'center',
  },
  loadingText: {
    color: Palette.textSecondary,
    fontSize: 13,
    marginTop: 6,
    textAlign: 'center',
    lineHeight: 18,
  },
  errorIconBox: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: Palette.primaryRedSoft,
    borderWidth: 1,
    borderColor: Palette.borderBrandRed,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  errorTitle: {
    color: Palette.primaryRed,
    fontSize: 18,
    fontWeight: '800',
  },
  errorText: {
    color: Palette.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
    paddingHorizontal: 16,
  },
  errorActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 20,
  },
  primaryRedBtn: {
    flexDirection: 'row',
    gap: 6,
    backgroundColor: Palette.primaryRed,
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: Radius.md,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  primaryRedBtnText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 13,
  },
  secondaryNeutralBtn: {
    backgroundColor: Palette.surfaceContainer,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: Radius.md,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  secondaryNeutralBtnText: {
    color: Palette.chocolateBrown,
    fontWeight: '700',
    fontSize: 13,
  },
  retryBtn: {
    backgroundColor: Palette.primaryRed,
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: Radius.md,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  retryBtnText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 13,
  },
  closeErrorBtnText: {
    color: Palette.chocolateBrown,
    fontWeight: '700',
    fontSize: 13,
  },
  closeBtnText: {
    color: Palette.chocolateBrown,
    fontSize: 15,
    fontWeight: 'bold',
  },
  receiptHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  receiptSectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: Palette.chocolateBrown,
  },
  receiptSectionSubtitle: {
    fontSize: 12,
    color: Palette.textSecondary,
    marginTop: 2,
    lineHeight: 16,
  },
  receiptToggleBtn: {
    backgroundColor: Palette.surfaceContainer,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: Radius.md,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  receiptToggleBtnText: {
    color: Palette.chocolateBrown,
    fontSize: 12,
    fontWeight: '700',
  },
  fullReceiptContainer: {
    backgroundColor: Palette.cardWarmIvory,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    overflow: 'hidden',
    padding: 16,
    marginTop: 14,
  },
  receiptCardHeader: {
    alignItems: 'center',
    marginBottom: 8,
    backgroundColor: Palette.chocolateBrown,
    marginHorizontal: -16,
    marginTop: -16,
    paddingVertical: 16,
    paddingHorizontal: 14,
  },
  receiptBrandLogo: {
    width: 44,
    height: 44,
    marginBottom: 6,
  },
  receiptBrandTitle: {
    ...Typography.receiptMasthead,
    fontSize: 20,
    lineHeight: 24,
    color: Palette.warmCream,
    letterSpacing: 0.6,
  },
  receiptBrandTagline: {
    color: Palette.goldenOrange,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.6,
    marginTop: 2,
    textTransform: 'uppercase',
  },
  receiptBrandAddress: {
    color: Palette.warmCream,
    fontSize: 10,
    marginTop: 3,
    textAlign: 'center',
    opacity: 0.9,
  },
  receiptTimestampText: {
    color: Palette.surfaceContainer,
    fontSize: 10,
    marginTop: 4,
    fontVariant: FontFamilies.tabularVariant,
  },
  receiptDivider: {
    height: 1,
    backgroundColor: Palette.hairlineWarm,
    marginVertical: 10,
  },
  receiptMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 3,
  },
  receiptMetaLabel: {
    color: Palette.textSecondary,
    fontSize: 12,
  },
  receiptMetaValue: {
    color: Palette.chocolateBrown,
    fontSize: 12,
    fontWeight: '700',
    fontVariant: FontFamilies.tabularVariant,
  },
  receiptMetaValueRight: {
    flexShrink: 1,
    textAlign: 'right',
    marginLeft: 12,
  },
  receiptMetaValueHighlight: {
    color: Palette.primaryRed,
    fontSize: 13,
    fontWeight: '900',
    fontVariant: FontFamilies.tabularVariant,
  },
  receiptStatusPaid: {
    color: Palette.statusSuccess,
    fontWeight: '800',
  },
  receiptItemsTitle: {
    color: Palette.chocolateBrown,
    fontSize: 13,
    fontWeight: '800',
    marginBottom: 6,
  },
  receiptItemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 5,
  },
  receiptItemName: {
    color: Palette.chocolateBrown,
    fontSize: 12,
    fontWeight: '700',
  },
  receiptItemSubtext: {
    color: Palette.textSecondary,
    fontSize: 11,
    marginTop: 1,
  },
  receiptItemPrice: {
    color: Palette.chocolateBrown,
    fontSize: 12,
    fontWeight: '800',
    fontVariant: FontFamilies.tabularVariant,
  },
  receiptSummaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 3,
  },
  receiptSummaryLabel: {
    color: Palette.textSecondary,
    fontSize: 12,
  },
  receiptSummaryValue: {
    color: Palette.chocolateBrown,
    fontSize: 12,
    fontWeight: '700',
    fontVariant: FontFamilies.tabularVariant,
  },
  receiptTotalRow: {
    borderTopWidth: 1,
    borderTopColor: Palette.hairlineWarm,
    marginTop: 6,
    paddingTop: 6,
  },
  receiptTotalLabel: {
    color: Palette.chocolateBrown,
    fontSize: 14,
    fontWeight: '800',
  },
  receiptTotalValue: {
    color: Palette.primaryRed,
    fontSize: 16,
    fontWeight: '900',
    fontVariant: FontFamilies.tabularVariant,
  },
  shareReceiptBtn: {
    backgroundColor: Palette.surfaceContainer,
    borderWidth: 1.5,
    borderColor: Palette.chocolateBrown,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: Radius.md,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
  },
  btnDisabled: {
    opacity: 0.6,
  },
  shareLoadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  shareReceiptBtnText: {
    color: Palette.chocolateBrown,
    fontSize: 13,
    fontWeight: '800',
  },
  deliveryCodeCard: {
    backgroundColor: Palette.canvasCream,
    borderRadius: Radius.lg,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1.5,
    borderColor: Palette.goldenOrange,
    shadowColor: Palette.chocolateBrown,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 2,
  },
  deliveryCodeHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  deliveryCodeLabel: {
    fontSize: 11,
    fontWeight: '900',
    color: Palette.chocolateBrown,
    letterSpacing: 1,
  },
  deliveryCodePill: {
    backgroundColor: Palette.primaryRed,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.sm,
  },
  deliveryCodePillText: {
    fontSize: 9,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 0.6,
  },
  deliveryCodeBodyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Palette.cardWarmIvory,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 8,
  },
  deliveryCodeDigits: {
    fontSize: 28,
    fontWeight: '900',
    color: Palette.primaryRed,
    letterSpacing: 6,
    fontVariant: FontFamilies.tabularVariant,
  },
  deliveryCodeCopyBtn: {
    backgroundColor: Palette.canvasCream,
    borderWidth: 1,
    borderColor: Palette.chocolateBrown,
    borderRadius: Radius.sm,
    paddingHorizontal: 14,
    paddingVertical: 10,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  deliveryCodeCopyBtnActive: {
    backgroundColor: Palette.statusSuccess,
    borderColor: Palette.statusSuccess,
  },
  deliveryCodeCopyText: {
    fontSize: 12,
    fontWeight: '800',
    color: Palette.chocolateBrown,
  },
  deliveryCodeCopyTextActive: {
    color: '#FFFFFF',
  },
  deliveryCodeHint: {
    fontSize: 12,
    fontWeight: '600',
    color: Palette.chocolateBrown,
    lineHeight: 17,
  },
  deliveryCodeVerifiedCard: {
    backgroundColor: Palette.statusSuccessBg,
    borderRadius: Radius.lg,
    padding: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: Palette.statusSuccess,
  },
  deliveryCodeVerifiedTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: Palette.statusSuccess,
  },
  deliveryCodeVerifiedSubtitle: {
    fontSize: 11,
    fontWeight: '500',
    color: Palette.chocolateBrown,
    marginTop: 4,
  },
});
