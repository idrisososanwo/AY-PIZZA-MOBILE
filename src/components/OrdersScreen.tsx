import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  StyleSheet,
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  RefreshControl,
  Linking,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '../constants/colors';
import { Palette, Radius, Shadows, Spacing, Typography, FontFamilies } from '../theme';
import {
  GuestReceiptStore,
  GuestReceiptRecord,
  buildReceiptSessionContext,
} from '../domains/order/guest-receipt-store';
import { Order, OrderStatus } from '../types/order';
import { orderService } from '../domains/order/order-service';
import { paymentService } from '../domains/payment/payment-service';
import { prepareExternalBrowserPaymentHandoff } from '../domains/payment/paystack-deep-link';
import { cartStore } from '../domains/cart/cart-store';
import { Product } from '../types/catalog';
import { OrderTrackingModal } from './OrderTrackingModal';
import { OrderReceiptModal } from './OrderReceiptModal';
import { CancelOrderConfirmationModal } from './CancelOrderConfirmationModal';
import { PaystackWebViewModal } from './PaystackWebViewModal';
import { AYIcon, AYIconName } from './ui';

interface OrdersScreenProps {
  userId?: string | null;
  catalogProducts: Product[];
  onExploreMenu: () => void;
  onNavigateToCart: () => void;
}

interface UnifiedOrderEntry {
  orderId: string;
  orderNumber: string;
  savedAt: string;
  receiptToken?: string;
}

export type OrdersFilterTab = 'all' | 'active' | 'completed' | 'cancelled';

export const OrdersScreen: React.FC<OrdersScreenProps> = ({
  userId,
  catalogProducts,
  onExploreMenu,
  onNavigateToCart,
}) => {
  const insets = useSafeAreaInsets();
  const [activeTab, setActiveTab] = useState<OrdersFilterTab>('active');
  const [loading, setLoading] = useState(true);
  const [orderEntries, setOrderEntries] = useState<UnifiedOrderEntry[]>([]);
  const [fetchedOrders, setFetchedOrders] = useState<Map<string, Order>>(new Map());
  const [loadedSessionUserId, setLoadedSessionUserId] = useState<string | null>(() => userId ?? null);
  const [selectedOrderForTracking, setSelectedOrderForTracking] = useState<{
    orderId: string;
    receiptToken: string;
  } | null>(null);
  const [selectedReceiptOrder, setSelectedReceiptOrder] = useState<{
    order: Order;
    receiptToken: string;
  } | null>(null);
  const [cancellingOrder, setCancellingOrder] = useState<{
    orderId: string;
    orderNumber: string;
    orderTotal: number;
    receiptToken: string;
    expectedStatus?: OrderStatus;
  } | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);
  const [pendingActionOrderId, setPendingActionOrderId] = useState<string | null>(null);
  const [pendingPaymentSession, setPendingPaymentSession] = useState<{
    orderId: string;
    orderNumber: string;
    amount: number;
    receiptToken: string;
    authorizationUrl: string;
    paymentReference: string;
  } | null>(null);
  const [isVerifyingPendingPayment, setIsVerifyingPendingPayment] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const loadRequestIdRef = useRef(0);
  const pendingActionInFlightRef = useRef(false);

  const loadOrders = useCallback(async () => {
    const requestId = ++loadRequestIdRef.current;
    const targetUserId = userId ?? null;

    try {
      const sessionContext = buildReceiptSessionContext(targetUserId);
      const guestReceipts: GuestReceiptRecord[] =
        await GuestReceiptStore.getVisibleReceiptsForSession(sessionContext);
      if (requestId !== loadRequestIdRef.current) return;

      const orderMap = new Map<string, Order>();
      const entryMap = new Map<string, UnifiedOrderEntry>();

      // Register session-scoped receipts
      for (const rec of guestReceipts) {
        entryMap.set(rec.orderId, {
          orderId: rec.orderId,
          orderNumber: rec.orderNumber,
          savedAt: rec.savedAt,
          receiptToken: rec.receiptToken,
        });
      }

      // If customer is authenticated, fetch their database orders scoped strictly by customer_id
      if (userId) {
        try {
          const custRes = await orderService.getCustomerOrders(userId);
          if (requestId !== loadRequestIdRef.current) return;
          if (custRes.success && custRes.orders) {
            for (const order of custRes.orders) {
              orderMap.set(order.id, order);
              if (!entryMap.has(order.id)) {
                entryMap.set(order.id, {
                  orderId: order.id,
                  orderNumber: order.orderNumber,
                  savedAt: order.createdAt,
                  receiptToken: undefined,
                });
              }
            }
          }
        } catch {
          // Continue gracefully with local records
        }
      }

      // Fetch verified order details for up to 10 session-scoped receipts not yet loaded
      const pendingGuestReceipts = guestReceipts
        .filter((rec) => !orderMap.has(rec.orderId))
        .slice(0, 10);

      const promises = pendingGuestReceipts.map(async (rec) => {
        try {
          const res = await orderService.getOrderReceipt(rec.orderId, rec.receiptToken);
          if (res.success && res.order) {
            orderMap.set(rec.orderId, res.order);
          }
        } catch {
          // Graceful fallback for offline / mock states
        }
      });

      await Promise.all(promises);
      if (requestId !== loadRequestIdRef.current) return;

      // Sort unified entries by timestamp descending
      const sortedEntries = Array.from(entryMap.values()).sort(
        (a, b) => new Date(b.savedAt).getTime() - new Date(a.savedAt).getTime()
      );

      setOrderEntries(sortedEntries);
      setFetchedOrders(orderMap);
      setLoadedSessionUserId(targetUserId);
      setSelectedReceiptOrder((prev) => {
        if (!prev) return null;
        return entryMap.has(prev.order.id) ? prev : null;
      });
    } finally {
      if (requestId === loadRequestIdRef.current) {
        setLoading(false);
      }
    }
  }, [userId]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  const isSessionSynced = loadedSessionUserId === (userId ?? null);
  const visibleOrderEntries = isSessionSynced ? orderEntries : [];
  const visibleFetchedOrders = isSessionSynced ? fetchedOrders : new Map<string, Order>();

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadOrders();
    setRefreshing(false);
  }, [loadOrders]);

  // Group into Active, Completed, Cancelled
  const activeEntries = visibleOrderEntries.filter((rec) => {
    const order = visibleFetchedOrders.get(rec.orderId);
    if (!order) return true; // Default to active if still loading
    return order.status !== 'DELIVERED' && order.status !== 'CANCELLED' && order.status !== 'REFUNDED';
  });

  const completedEntries = visibleOrderEntries.filter((rec) => {
    const order = visibleFetchedOrders.get(rec.orderId);
    return order?.status === 'DELIVERED';
  });

  const cancelledEntries = visibleOrderEntries.filter((rec) => {
    const order = visibleFetchedOrders.get(rec.orderId);
    return order?.status === 'CANCELLED' || order?.status === 'REFUNDED';
  });

  const displayList =
    activeTab === 'all'
      ? visibleOrderEntries
      : activeTab === 'active'
      ? activeEntries
      : activeTab === 'completed'
      ? completedEntries
      : cancelledEntries;

  const handleReorder = useCallback(
    async (order?: Order) => {
      if (!order || !order.items || order.items.length === 0) {
        Alert.alert('Reorder', 'Could not retrieve items from this past order.');
        return;
      }

      let addedCount = 0;
      for (let i = 0; i < order.items.length; i++) {
        const item = order.items[i];
        const liveProduct = catalogProducts.find((p) => p.id === item.productId);
        if (liveProduct && liveProduct.isAvailable) {
          await cartStore.addItem({
            id: `reorder_${order.id}_${item.productId}_${i}`,
            productId: liveProduct.id,
            productName: liveProduct.name,
            categorySlug: liveProduct.categorySlug,
            imageUrl: liveProduct.imageUrl || null,
            sizeId: item.sizeName
              ? liveProduct.sizes?.find((s) => s.name === item.sizeName)?.id
              : undefined,
            sizeName: item.sizeName || undefined,
            sizePrice: item.sizePrice || 0,
            quantity: item.quantity,
            basePrice: item.basePrice,
            unitPrice: item.basePrice + (item.sizePrice || 0),
            lineTotal: (item.basePrice + (item.sizePrice || 0)) * item.quantity,
            customizations: item.customizations || [],
            halfSecondaryFlavor: item.halfSecondaryFlavor || undefined,
            flavors: Array.isArray(item.flavors) && item.flavors.length > 0 ? item.flavors : undefined,
            specialInstructions: item.specialInstructions || undefined,
            itemHash: `reorder_${order.id}_${liveProduct.id}_${i}`,
          });
          addedCount++;
        }
      }

      if (addedCount > 0) {
        Alert.alert(
          'Added to Cart',
          `Reordered ${addedCount} available item(s) from Order #${order.orderNumber}.`,
          [
            { text: 'View Cart', onPress: onNavigateToCart },
            { text: 'OK', style: 'cancel' },
          ]
        );
      } else {
        Alert.alert('Notice', 'The items in this order are currently out of stock in today’s catalog.');
      }
    },
    [catalogProducts, onNavigateToCart]
  );

  const handleViewReceipt = async (rec: UnifiedOrderEntry) => {
    const requestId = loadRequestIdRef.current;
    const token = rec.receiptToken || '';
    const existing = visibleFetchedOrders.get(rec.orderId);
    if (existing) {
      setSelectedReceiptOrder({ order: existing, receiptToken: token });
      return;
    }

    try {
      setLoading(true);
      const res = await orderService.getOrderReceipt(rec.orderId, token);
      if (requestId !== loadRequestIdRef.current) return;
      if (res.success && res.order) {
        setFetchedOrders((prev) => new Map(prev).set(rec.orderId, res.order!));
        setSelectedReceiptOrder({ order: res.order, receiptToken: token });
      } else {
        Alert.alert('Notice', res.error || 'Could not retrieve digital receipt.');
      }
    } catch {
      if (requestId === loadRequestIdRef.current) {
        Alert.alert('Notice', 'Network error retrieving digital receipt.');
      }
    } finally {
      if (requestId === loadRequestIdRef.current) {
        setLoading(false);
      }
    }
  };

  // Keep reopened receipt order status synchronized with kitchen transitions in real-time
  useEffect(() => {
    if (!isSessionSynced || !selectedReceiptOrder?.order?.id) return;

    let isMounted = true;
    const requestId = loadRequestIdRef.current;
    const targetOrderId = selectedReceiptOrder.order.id;
    const targetToken = selectedReceiptOrder.receiptToken;

    const interval = setInterval(async () => {
      try {
        const res = await orderService.getOrderReceipt(targetOrderId, targetToken);
        if (!isMounted || requestId !== loadRequestIdRef.current) return;
        if (res.success && res.order) {
          setSelectedReceiptOrder((prev) => {
            if (!prev || prev.order.id !== res.order!.id) return prev;
            if (prev.order.status !== res.order!.status || prev.order.refundStatus !== res.order!.refundStatus) {
              return { ...prev, order: res.order! };
            }
            return prev;
          });
          setFetchedOrders((prev) => new Map(prev).set(res.order!.id, res.order!));
        }
      } catch {
        // Ignored during background polling
      }
    }, 4000);

    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, [isSessionSynced, selectedReceiptOrder?.order?.id, selectedReceiptOrder?.receiptToken]);

  const getStatusBadge = (
    status?: OrderStatus
  ): { label: string; bg: string; text: string; icon: AYIconName } => {
    switch (status) {
      case 'CONFIRMED':
        return { label: 'Confirmed', bg: Palette.amberSoft, text: Palette.tertiaryText, icon: 'check_circle' };
      case 'PENDING_PAYMENT':
        return { label: 'Awaiting Payment', bg: Palette.amberSoft, text: Palette.tertiaryText, icon: 'hourglass_top' };
      case 'ACCEPTED':
        return { label: 'Kitchen Accepted', bg: Palette.primaryRedSoft, text: Palette.primaryRed, icon: 'inventory_2' };
      case 'PREPARING':
        return { label: 'Baking in Oven', bg: Palette.amberSoft, text: Palette.tertiaryText, icon: 'local_pizza' };
      case 'READY_FOR_PICKUP':
        return { label: 'Ready', bg: Palette.statusSuccessBg, text: Palette.statusSuccess, icon: 'inventory_2' };
      case 'IN_TRANSIT':
        return { label: 'Out for Delivery', bg: Palette.statusInfoBg, text: Palette.statusInfo, icon: 'local_shipping' };
      case 'DELIVERED':
        return { label: 'Completed', bg: Palette.surfaceContainer, text: Palette.chocolateBrown, icon: 'verified' };
      case 'CANCELLED':
        return { label: 'Cancelled', bg: Palette.primaryRedSoft, text: Palette.statusDanger, icon: 'block' };
      case 'REFUNDED':
        return { label: 'Refunded', bg: Palette.statusSuccessBg, text: Palette.statusSuccess, icon: 'check_circle' };
      default:
        return { label: 'Processing', bg: Palette.amberSoft, text: Palette.tertiaryText, icon: 'hourglass_top' };
    }
  };

  const getPaymentStatusText = (order?: Order) => {
    if (!order) return 'Verified Record';
    if (order.status === 'REFUNDED') return 'Refund Confirmed';
    if (order.status === 'CANCELLED') {
      if (order.refundStatus === 'REFUNDED') return 'Refund Confirmed';
      if (order.refundStatus === 'REFUND_REQUIRED' || order.refundStatus === 'REFUND_PENDING') {
        return 'Refund Pending Review';
      }
      return 'Order Cancelled';
    }
    if (
      [
        'PAID',
        'CONFIRMED',
        'ACCEPTED',
        'PREPARING',
        'READY_FOR_PICKUP',
        'IN_TRANSIT',
        'DELIVERED',
      ].includes(order.status)
    ) {
      return 'Paid via Paystack';
    }
    return 'Payment Pending';
  };

  const handleCompletePendingPayment = useCallback(
    async (rec: UnifiedOrderEntry, order?: Order) => {
      if (pendingActionInFlightRef.current) return;
      if (!order) {
        Alert.alert('Order Loading', 'Please wait a moment for order details to finish loading.');
        return;
      }
      pendingActionInFlightRef.current = true;
      setPendingActionOrderId(rec.orderId);
      const token = rec.receiptToken || '';

      try {
        const initRes = await paymentService.initializePayment({
          orderId: rec.orderId,
          orderNumber: rec.orderNumber,
          amount: order.total,
          amountInKobo: Math.round(order.total * 100),
          email: order.guestEmail || 'customer@aypizza.ng',
          receiptToken: token,
          customerName: order.guestName || undefined,
          customerPhone: order.guestPhone || undefined,
        });

        if ((initRes as any).isSettled) {
          await loadOrders();
          Alert.alert(
            'Payment Confirmed',
            `Payment for Order #${rec.orderNumber} is already confirmed.`
          );
          return;
        }

        if (initRes.success && initRes.authorizationUrl) {
          setPendingPaymentSession({
            orderId: rec.orderId,
            orderNumber: rec.orderNumber,
            amount: order.total,
            receiptToken: token,
            authorizationUrl: initRes.authorizationUrl,
            paymentReference: initRes.reference || order.paymentReference || '',
          });
        } else {
          await loadOrders();
          Alert.alert(
            'Unable to Resume Payment',
            initRes.error ||
              'Could not initialize a Paystack payment session for this order. Please tap Check Status or try again.'
          );
        }
      } catch (err: any) {
        Alert.alert(
          'Payment Initialization Error',
          err?.message || 'Network error starting Paystack payment. Your order is preserved.'
        );
      } finally {
        pendingActionInFlightRef.current = false;
        setPendingActionOrderId(null);
      }
    },
    [loadOrders]
  );

  const handleCheckPendingPaymentStatus = useCallback(
    async (rec: UnifiedOrderEntry, order?: Order) => {
      if (pendingActionInFlightRef.current) return;
      const effectiveRef = order?.paymentReference?.trim() || '';
      if (!effectiveRef) {
        Alert.alert(
          'Payment Not Started',
          'No Paystack reference is recorded yet for this order. Tap "Complete Payment" to pay.'
        );
        return;
      }

      pendingActionInFlightRef.current = true;
      setPendingActionOrderId(rec.orderId);
      const token = rec.receiptToken || '';

      try {
        const verifyRes = await paymentService.verifyPayment(effectiveRef, rec.orderId, token);
        await loadOrders();

        if (verifyRes.success) {
          Alert.alert(
            'Payment Confirmed',
            `Payment for Order #${rec.orderNumber} has been verified and confirmed.`
          );
        } else if (verifyRes.outcome === 'FAILED') {
          Alert.alert(
            'Payment Not Completed',
            verifyRes.error ||
              'The previous payment attempt was not completed. Tap "Complete Payment" to retry.'
          );
        } else {
          Alert.alert(
            'Payment Pending',
            verifyRes.error ||
              'Payment is still pending or awaiting confirmation from Paystack. Your order is preserved — tap Check Status again shortly or Complete Payment.'
          );
        }
      } catch (err: any) {
        Alert.alert(
          'Verification Interrupted',
          err?.message ||
            'Could not reach the payment verification service. Your order is preserved — please try Check Status again.'
        );
      } finally {
        pendingActionInFlightRef.current = false;
        setPendingActionOrderId(null);
      }
    },
    [loadOrders]
  );

  const handleInitiateUnpaidCancellation = useCallback(
    async (rec: UnifiedOrderEntry, order?: Order) => {
      if (pendingActionInFlightRef.current) return;
      const token = rec.receiptToken || '';
      const effectiveRef = order?.paymentReference?.trim() || '';

      if (effectiveRef) {
        pendingActionInFlightRef.current = true;
        setPendingActionOrderId(rec.orderId);
        try {
          const verifyRes = await paymentService.verifyPayment(effectiveRef, rec.orderId, token);
          if (verifyRes.success) {
            await loadOrders();
            Alert.alert(
              'Payment Already Confirmed',
              `Payment for Order #${rec.orderNumber} succeeded! Your order is now confirmed.`
            );
            return;
          }
          if (verifyRes.outcome === 'UNKNOWN') {
            await loadOrders();
            Alert.alert(
              'Verification Required',
              'Unable to confirm payment status right now. Your order was not cancelled — please tap Check Status again shortly.'
            );
            return;
          }
        } catch {
          Alert.alert(
            'Verification Required',
            'Network error checking payment status. Your order was not cancelled.'
          );
          return;
        } finally {
          pendingActionInFlightRef.current = false;
          setPendingActionOrderId(null);
        }
      }

      setCancellingOrder({
        orderId: rec.orderId,
        orderNumber: rec.orderNumber,
        orderTotal: order?.total ?? 0,
        receiptToken: token,
        expectedStatus: 'PENDING_PAYMENT',
      });
    },
    [loadOrders]
  );

  const filterTabs: { key: OrdersFilterTab; label: string; count: number }[] = [
    { key: 'all', label: 'All', count: visibleOrderEntries.length },
    { key: 'active', label: 'Active', count: activeEntries.length },
    { key: 'completed', label: 'Completed', count: completedEntries.length },
    { key: 'cancelled', label: 'Cancelled', count: cancelledEntries.length },
  ];

  return (
    <View style={styles.container}>
      {/* Stitch Editorial Header + Underline Status Filter Tabs */}
      <View style={styles.headerBlock}>
        <View style={styles.titleRow}>
          <View>
            <Text style={styles.headerEyebrow}>ORDER HISTORY</Text>
            <Text style={styles.headerTitle}>Orders</Text>
          </View>
          <View style={styles.headerCountPill}>
            <Text style={styles.headerCountText}>
              {visibleOrderEntries.length} {visibleOrderEntries.length === 1 ? 'Order' : 'Orders'}
            </Text>
          </View>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabsRow}
          accessibilityRole="tablist"
        >
          {filterTabs.map((tab) => {
            const isSelected = activeTab === tab.key;
            return (
              <TouchableOpacity
                key={tab.key}
                style={[styles.filterTab, isSelected && styles.filterTabActive]}
                onPress={() => setActiveTab(tab.key)}
                activeOpacity={0.8}
                accessibilityRole="tab"
                accessibilityState={{ selected: isSelected }}
                accessibilityLabel={`${tab.label} orders (${tab.count})`}
                testID={`orders-tab-${tab.key}`}
              >
                <Text style={[styles.filterTabText, isSelected && styles.filterTabTextActive]}>
                  {tab.label} ({tab.count})
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom + 84, 96) },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            colors={[Colors.primaryRed]}
            tintColor={Colors.primaryRed}
          />
        }
      >
        {loading ? (
          <View style={styles.loadingContainer} testID="orders-loading-state">
            <ActivityIndicator size="large" color={Colors.primaryRed} />
            <Text style={styles.loadingText}>Fetching order receipts...</Text>
          </View>
        ) : displayList.length === 0 ? (
          /* EMPTY STATE */
          <View style={styles.emptyContainer} testID={`orders-empty-${activeTab}`}>
            <View style={styles.emptyIconCircle}>
              <AYIcon
                name={activeTab === 'cancelled' ? 'block' : 'receipt_long'}
                size={28}
                color={activeTab === 'cancelled' ? Palette.statusDanger : Palette.chocolateBrown}
              />
            </View>
            <Text style={styles.emptyTitle}>
              {activeTab === 'all'
                ? 'No Orders Yet'
                : activeTab === 'active'
                ? 'No Active Orders'
                : activeTab === 'completed'
                ? 'No Completed Orders Yet'
                : 'No Cancelled Orders'}
            </Text>
            <Text style={styles.emptySubtitle}>
              {activeTab === 'all' || activeTab === 'active'
                ? 'When you order handcrafted pizzas or soft-serve treats, you can track oven baking and delivery progression right here.'
                : activeTab === 'completed'
                ? 'Completed orders confirmed on this device or your account appear here for instant receipt access and reordering.'
                : 'Orders cancelled prior to kitchen acceptance or refunded appear here.'}
            </Text>
            {activeTab !== 'cancelled' && (
              <TouchableOpacity
                style={styles.exploreBtn}
                onPress={onExploreMenu}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel="Browse AY Pizza Menu"
                testID="orders-empty-browse-btn"
              >
                <AYIcon name="restaurant_menu" size={16} color="#FFFFFF" />
                <Text style={styles.exploreBtnText}>Browse AY Pizza Menu</Text>
              </TouchableOpacity>
            )}
          </View>
        ) : (
          /* ORDERS LIST */
          displayList.map((rec) => {
            const order = visibleFetchedOrders.get(rec.orderId);
            const badge = getStatusBadge(order?.status);
            const paymentStatusText = getPaymentStatusText(order);
            const isCardCancelled = order?.status === 'CANCELLED' || order?.status === 'REFUNDED';
            const isCardCompleted = order?.status === 'DELIVERED';
            const isCardPendingPayment = order?.status === 'PENDING_PAYMENT';
            const isCardActive = !isCardCancelled && !isCardCompleted && !isCardPendingPayment;
            const isBusyOrderAction = pendingActionOrderId === rec.orderId;

            return (
              <View
                key={rec.orderId}
                style={[
                  styles.orderCard,
                  isCardActive && styles.orderCardActive,
                  isCardCancelled && styles.orderCardCancelled,
                ]}
                testID={`order-card-${rec.orderId}`}
              >
                {/* Header */}
                <View style={styles.orderHeaderRow}>
                  <View style={styles.orderHeaderLeft}>
                    <Text style={styles.orderNumberText} numberOfLines={1}>
                      #{rec.orderNumber}
                    </Text>
                    <Text style={styles.orderDateText}>
                      {new Date(rec.savedAt).toLocaleDateString('en-GB', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </Text>
                  </View>
                  <View style={[styles.statusBadge, { backgroundColor: badge.bg }]}>
                    <AYIcon name={badge.icon} size={12} color={badge.text} />
                    <Text style={[styles.statusBadgeText, { color: badge.text }]}>
                      {badge.label}
                    </Text>
                  </View>
                </View>

                {/* Items & Details */}
                {order ? (
                  <View style={styles.orderBody}>
                    <View style={styles.itemsSummaryBox}>
                      {order.items?.map((item, idx) => (
                        <Text key={idx} style={styles.itemLine}>
                          {item.quantity}x {item.productName}
                          {item.sizeName ? ` (${item.sizeName})` : ''}
                          {item.halfSecondaryFlavor ? ` + ${item.halfSecondaryFlavor}` : ''}
                          {Array.isArray(item.flavors) && item.flavors.length > 0
                            ? ` (${item.flavors.join(', ')})`
                            : ''}
                        </Text>
                      ))}
                    </View>

                    <View style={styles.fulfillmentRow}>
                      <View style={styles.fulfillmentLeft}>
                        <AYIcon
                          name={order.fulfillmentType === 'delivery' ? 'local_shipping' : 'storefront'}
                          size={14}
                          color={Palette.textSecondary}
                        />
                        <Text style={styles.fulfillmentText} numberOfLines={1}>
                          {order.fulfillmentType === 'delivery'
                            ? `Delivery to ${order.landmarkName || 'UNILAG'}`
                            : 'Pickup at King Jaja Hall'}
                        </Text>
                      </View>
                      <Text style={styles.totalPriceText}>₦{order.total.toLocaleString()}</Text>
                    </View>

                    {/* Payment Status Label */}
                    <View style={styles.paymentStatusRow}>
                      <Text style={styles.paymentStatusLabel}>Payment:</Text>
                      <Text style={styles.paymentStatusValue}>{paymentStatusText}</Text>
                    </View>

                    {/* Cancellation & Accurate Refund Details */}
                    {(order.status === 'CANCELLED' || order.status === 'REFUNDED') && (
                      <View style={styles.cancelledCallout}>
                        <Text style={styles.cancelledReasonText}>
                          Reason: {order.rejectionReason || 'Cancelled before kitchen acceptance'}
                        </Text>
                        {order.refundStatus &&
                          order.refundStatus !== 'NOT_APPLICABLE' && (
                            <View style={styles.cancelledRefundRow}>
                              <AYIcon
                                name={order.refundStatus === 'REFUNDED' ? 'check_circle' : 'hourglass_top'}
                                size={13}
                                color={order.refundStatus === 'REFUNDED' ? Palette.statusSuccess : Palette.primaryRed}
                              />
                              <Text
                                style={[
                                  styles.cancelledRefundText,
                                  order.refundStatus === 'REFUNDED' && { color: Palette.statusSuccess },
                                ]}
                              >
                                {order.refundStatus === 'REFUNDED'
                                  ? 'Refund Confirmed to Original Payment Method'
                                  : 'Refund Processing — Manager Review in Progress'}
                              </Text>
                            </View>
                          )}
                      </View>
                    )}
                  </View>
                ) : (
                  <View style={styles.orderBody}>
                    <Text style={styles.loadingOrderNotice}>Verified Secure Order Record</Text>
                  </View>
                )}

                {/* Actions */}
                {isCardPendingPayment ? (
                  <View style={styles.pendingActionsGroup} testID={`order-pending-actions-${rec.orderId}`}>
                    <View style={styles.orderFooterActions}>
                      <TouchableOpacity
                        style={[styles.completePaymentBtn, isBusyOrderAction && styles.btnDisabled]}
                        onPress={() => void handleCompletePendingPayment(rec, order)}
                        disabled={isBusyOrderAction}
                        activeOpacity={0.85}
                        accessibilityRole="button"
                        accessibilityLabel={`Complete payment for order ${rec.orderNumber}`}
                        testID={`order-complete-payment-btn-${rec.orderId}`}
                      >
                        <AYIcon name="lock" size={14} color="#FFFFFF" />
                        <Text style={styles.completePaymentBtnText}>Complete Payment</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={[styles.checkStatusBtn, isBusyOrderAction && styles.btnDisabled]}
                        onPress={() => void handleCheckPendingPaymentStatus(rec, order)}
                        disabled={isBusyOrderAction}
                        activeOpacity={0.8}
                        accessibilityRole="button"
                        accessibilityLabel={`Check payment status for order ${rec.orderNumber}`}
                        testID={`order-check-status-btn-${rec.orderId}`}
                      >
                        <AYIcon name="sync" size={14} color={Palette.chocolateBrown} />
                        <Text style={styles.checkStatusBtnText}>Check Status</Text>
                      </TouchableOpacity>
                    </View>

                    <TouchableOpacity
                      style={[styles.cancelOrderBtn, isBusyOrderAction && styles.btnDisabled]}
                      onPress={() => void handleInitiateUnpaidCancellation(rec, order)}
                      disabled={isBusyOrderAction}
                      activeOpacity={0.8}
                      accessibilityRole="button"
                      accessibilityLabel={`Cancel unpaid order ${rec.orderNumber}`}
                      testID={`order-cancel-unpaid-btn-${rec.orderId}`}
                    >
                      <AYIcon name="close" size={14} color={Palette.statusDanger} />
                      <Text style={styles.cancelOrderBtnText}>Cancel Unpaid Order</Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                <View style={styles.orderFooterActions}>
                  <TouchableOpacity
                    style={styles.detailsBtn}
                    onPress={() => handleViewReceipt(rec)}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel={`View receipt for order ${rec.orderNumber}`}
                    testID={`order-details-btn-${rec.orderId}`}
                  >
                    <AYIcon name="receipt_long" size={14} color={Palette.chocolateBrown} />
                    <Text style={styles.detailsBtnText}>
                      {isCardCancelled ? 'Details' : 'Receipt'}
                    </Text>
                  </TouchableOpacity>

                  {isCardActive ? (
                    <TouchableOpacity
                      style={styles.trackLiveBtn}
                      onPress={() =>
                        setSelectedOrderForTracking({
                          orderId: rec.orderId,
                          receiptToken: rec.receiptToken || '',
                        })
                      }
                      activeOpacity={0.85}
                      accessibilityRole="button"
                      accessibilityLabel={`Track order ${rec.orderNumber} live`}
                      testID={`order-track-btn-${rec.orderId}`}
                    >
                      <AYIcon name="near_me" size={14} color="#FFFFFF" />
                      <Text style={styles.trackLiveBtnText}>Track Live</Text>
                    </TouchableOpacity>
                  ) : !isCardCancelled ? (
                    <TouchableOpacity
                      style={styles.reorderBtn}
                      onPress={() => handleReorder(order)}
                      activeOpacity={0.85}
                      accessibilityRole="button"
                      accessibilityLabel={`Reorder items from order ${rec.orderNumber}`}
                      testID={`order-reorder-btn-${rec.orderId}`}
                    >
                      <AYIcon name="sync" size={14} color={Palette.warmCream} />
                      <Text style={styles.reorderBtnText}>Reorder</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
                )}

                {/* Cancel Order (Eligible strictly while in CONFIRMED pre-kitchen acceptance status) */}
                {(activeTab === 'active' || activeTab === 'all') &&
                  order?.status === 'CONFIRMED' && (
                  <TouchableOpacity
                    style={styles.cancelOrderBtn}
                    onPress={() =>
                      setCancellingOrder({
                        orderId: rec.orderId,
                        orderNumber: rec.orderNumber,
                        orderTotal: order?.total ?? 0,
                        receiptToken: rec.receiptToken || '',
                      })
                    }
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel={`Cancel order ${rec.orderNumber}`}
                    testID={`order-cancel-btn-${rec.orderId}`}
                  >
                    <AYIcon name="close" size={14} color={Palette.statusDanger} />
                    <Text style={styles.cancelOrderBtnText}>Cancel Order</Text>
                  </TouchableOpacity>
                )}
              </View>
            );
          })
        )}
      </ScrollView>

      {/* Tracking Modal */}
      <OrderTrackingModal
        visible={Boolean(selectedOrderForTracking)}
        orderId={selectedOrderForTracking?.orderId || ''}
        receiptToken={selectedOrderForTracking?.receiptToken || ''}
        onClose={() => {
          setSelectedOrderForTracking(null);
          loadOrders();
        }}
      />

      {/* Digital Order Receipt Modal */}
      {isSessionSynced && selectedReceiptOrder && (
        <OrderReceiptModal
          visible={isSessionSynced && Boolean(selectedReceiptOrder)}
          orderNumber={selectedReceiptOrder.order.orderNumber}
          paymentReference={selectedReceiptOrder.order.paymentReference || ''}
          receiptToken={selectedReceiptOrder.receiptToken}
          customerName={selectedReceiptOrder.order.guestName || ''}
          customerPhone={selectedReceiptOrder.order.guestPhone || undefined}
          fulfillmentType={selectedReceiptOrder.order.fulfillmentType}
          landmarkName={selectedReceiptOrder.order.landmarkName || undefined}
          deliveryAddress={selectedReceiptOrder.order.deliveryAddress || undefined}
          deliveryNotes={selectedReceiptOrder.order.deliveryNotes || undefined}
          items={selectedReceiptOrder.order.items || []}
          subtotal={selectedReceiptOrder.order.subtotal}
          deliveryFee={selectedReceiptOrder.order.deliveryFee}
          discountAmount={selectedReceiptOrder.order.discountAmount}
          total={selectedReceiptOrder.order.total}
          orderDate={selectedReceiptOrder.order.createdAt}
          orderStatus={selectedReceiptOrder.order.status}
          refundStatus={selectedReceiptOrder.order.refundStatus}
          acceptedAt={selectedReceiptOrder.order.acceptedAt}
          preparedAt={selectedReceiptOrder.order.preparedAt}
          readyAt={selectedReceiptOrder.order.readyAt}
          inTransitAt={selectedReceiptOrder.order.inTransitAt}
          completedAt={selectedReceiptOrder.order.completedAt}
          onDone={() => setSelectedReceiptOrder(null)}
          onTrackOrder={() => {
            const targetId = selectedReceiptOrder.order.id;
            const targetToken = selectedReceiptOrder.receiptToken;
            setSelectedReceiptOrder(null);
            setSelectedOrderForTracking({ orderId: targetId, receiptToken: targetToken });
          }}
          onCancelOrder={
            selectedReceiptOrder.order.status === 'CONFIRMED'
              ? () => {
                  const toCancel = {
                    orderId: selectedReceiptOrder.order.id,
                    orderNumber: selectedReceiptOrder.order.orderNumber,
                    orderTotal: selectedReceiptOrder.order.total,
                    receiptToken: selectedReceiptOrder.receiptToken,
                  };
                  setSelectedReceiptOrder(null);
                  setCancellingOrder(toCancel);
                }
              : undefined
          }
        />
      )}

      {/* Customer Cancellation Confirmation Modal */}
      {cancellingOrder && (
        <CancelOrderConfirmationModal
          visible={Boolean(cancellingOrder)}
          orderNumber={cancellingOrder.orderNumber}
          orderTotal={cancellingOrder.orderTotal}
          isCancelling={isCancelling}
          onClose={() => setCancellingOrder(null)}
          onConfirm={async (reason) => {
            try {
              setIsCancelling(true);
              const res = await orderService.cancelOrderByCustomer(
                cancellingOrder.orderId,
                cancellingOrder.receiptToken,
                reason,
                cancellingOrder.expectedStatus
              );
              if (res.success) {
                const isUnpaidCancelled =
                  res.refundStatus === 'NOT_APPLICABLE' ||
                  cancellingOrder.expectedStatus === 'PENDING_PAYMENT';
                setCancellingOrder(null);
                setSelectedReceiptOrder(null);
                await loadOrders();
                Alert.alert(
                  'Order Cancelled',
                  isUnpaidCancelled
                    ? 'Your unpaid order has been cancelled.'
                    : 'Your order has been cancelled successfully. If payment was completed, a refund has been flagged for manager review.'
                );
              } else {
                if (res.code === 'ORDER_STATUS_CHANGED') {
                  setCancellingOrder(null);
                  await loadOrders();
                  Alert.alert(
                    'Order Status Updated',
                    res.error ||
                      'Your order status has changed (for example, payment was confirmed). Please review the updated order.'
                  );
                } else if (
                  res.code === 'PAYMENT_VERIFICATION_REQUIRED' ||
                  res.code === 'PAYMENT_IN_PROGRESS'
                ) {
                  await loadOrders();
                  Alert.alert(
                    'Payment Verification Required',
                    res.error ||
                      'A payment attempt is currently in progress or requires verification. Tap Check Status before cancelling.'
                  );
                } else if (res.code === 'UNAUTHORIZED') {
                  Alert.alert(
                    'Unauthorized',
                    res.error || 'You do not have permission to cancel this order.'
                  );
                } else {
                  Alert.alert('Cannot Cancel Order', res.error || 'The kitchen may have already accepted your order.');
                  await loadOrders();
                }
              }
            } catch (err: any) {
              Alert.alert('Error', err?.message || 'Failed to cancel order.');
            } finally {
              setIsCancelling(false);
            }
          }}
        />
      )}

      {/* Resume Payment WebView Modal for PENDING_PAYMENT orders */}
      {isSessionSynced && pendingPaymentSession && (
        <PaystackWebViewModal
          visible={Boolean(pendingPaymentSession)}
          authorizationUrl={pendingPaymentSession.authorizationUrl}
          orderNumber={pendingPaymentSession.orderNumber}
          amount={pendingPaymentSession.amount}
          isVerifying={isVerifyingPendingPayment}
          onCallbackDetected={async () => {
            const session = pendingPaymentSession;
            if (!session || isVerifyingPendingPayment) return;
            setIsVerifyingPendingPayment(true);
            try {
              const verifyRes = await paymentService.verifyPayment(
                session.paymentReference,
                session.orderId,
                session.receiptToken
              );
              setPendingPaymentSession(null);
              await loadOrders();
              if (verifyRes.success) {
                Alert.alert(
                  'Payment Confirmed',
                  `Payment for Order #${session.orderNumber} is verified and confirmed.`
                );
              } else {
                Alert.alert(
                  verifyRes.outcome === 'FAILED' ? 'Payment Not Completed' : 'Payment Pending',
                  verifyRes.error ||
                    'Payment has not settled yet. Your order is preserved — tap Check Status or Complete Payment.'
                );
              }
            } catch {
              setPendingPaymentSession(null);
              Alert.alert(
                'Verification Interrupted',
                'Could not reach Paystack verification. Your order is preserved — tap Check Status to re-check.'
              );
            } finally {
              setIsVerifyingPendingPayment(false);
            }
          }}
          onOpenInBrowserFallback={async (targetUrl) => {
            const session = pendingPaymentSession;
            if (!session) return;
            const ownership = buildReceiptSessionContext(userId ?? null);
            const handoff = await prepareExternalBrowserPaymentHandoff({
              orderId: session.orderId,
              orderNumber: session.orderNumber,
              reference: session.paymentReference,
              ownershipScope: ownership.mode,
              ownerCustomerId: ownership.mode === 'authenticated' ? ownership.customerId : null,
            });
            if (!handoff.allowed) {
              Alert.alert(
                'External Browser Checkout Blocked',
                'Could not save local payment recovery context before leaving the app.'
              );
              return;
            }
            setPendingPaymentSession(null);
            await Linking.openURL(targetUrl);
          }}
          onCancel={() => {
            const orderNumber = pendingPaymentSession.orderNumber;
            setPendingPaymentSession(null);
            void loadOrders();
            Alert.alert(
              'Payment Cancelled',
              `Payment for Order #${orderNumber} was cancelled. Your order is preserved — tap "Complete Payment" when ready to retry.`
            );
          }}
          onClose={() => {
            setPendingPaymentSession(null);
          }}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Palette.canvasCream,
  },
  headerBlock: {
    backgroundColor: Palette.cardWarmIvory,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Palette.hairlineWarm,
  },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.sm,
  },
  headerEyebrow: {
    ...Typography.labelSm,
    color: Palette.primaryRed,
    marginBottom: 2,
  },
  headerTitle: {
    ...Typography.headlineMd,
    fontSize: 22,
    lineHeight: 28,
    color: Palette.chocolateBrown,
  },
  headerCountPill: {
    backgroundColor: Palette.surfaceContainer,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    borderRadius: Radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  headerCountText: {
    fontSize: 11,
    fontWeight: '700',
    color: Palette.chocolateBrown,
    fontVariant: FontFamilies.tabularVariant,
  },
  tabsRow: {
    flexDirection: 'row',
    gap: Spacing.lg,
  },
  filterTab: {
    minHeight: 44,
    justifyContent: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
    paddingVertical: Spacing.xs,
  },
  filterTabActive: {
    borderBottomColor: Palette.primaryRed,
  },
  filterTabText: {
    fontSize: 13,
    fontWeight: '600',
    color: Palette.textSecondary,
    fontVariant: FontFamilies.tabularVariant,
  },
  filterTabTextActive: {
    fontWeight: '800',
    color: Palette.chocolateBrown,
  },
  scrollContent: {
    padding: Spacing.lg,
  },
  loadingContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
  },
  loadingText: {
    marginTop: 12,
    color: Palette.chocolateBrown,
    fontSize: 14,
    fontWeight: '600',
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.cardWarmIvory,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    paddingVertical: 44,
    paddingHorizontal: Spacing.xxl,
    marginTop: Spacing.sm,
  },
  emptyIconCircle: {
    width: 60,
    height: 60,
    borderRadius: Radius.md,
    backgroundColor: Palette.surfaceContainer,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emptyTitle: {
    ...Typography.headlineMd,
    color: Palette.chocolateBrown,
    marginBottom: 6,
    textAlign: 'center',
  },
  emptySubtitle: {
    fontSize: 13,
    color: Palette.textSecondary,
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 20,
  },
  exploreBtn: {
    flexDirection: 'row',
    gap: 8,
    backgroundColor: Palette.primaryRed,
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: Radius.md,
    minHeight: 48,
    justifyContent: 'center',
    alignItems: 'center',
    ...Shadows.subtle,
  },
  exploreBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  orderCard: {
    backgroundColor: Palette.cardWarmIvory,
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
  },
  orderCardActive: {
    borderColor: Palette.chocolateBrown,
    borderWidth: 1.5,
    ...Shadows.subtle,
  },
  orderCardCancelled: {
    opacity: 0.92,
  },
  orderHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
    marginBottom: 10,
  },
  orderHeaderLeft: {
    flex: 1,
    minWidth: 0,
  },
  orderNumberText: {
    fontSize: 15,
    fontWeight: '800',
    color: Palette.chocolateBrown,
    fontVariant: FontFamilies.tabularVariant,
  },
  orderDateText: {
    fontSize: 11,
    color: Palette.textSecondary,
    marginTop: 2,
    fontWeight: '500',
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: Radius.smTight,
    flexShrink: 0,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '800',
  },
  orderBody: {
    borderTopWidth: 1,
    borderTopColor: Palette.hairlineWarm,
    paddingTop: 10,
  },
  itemsSummaryBox: {
    marginBottom: 8,
  },
  itemLine: {
    fontSize: 13,
    color: Palette.brandCharcoal,
    fontWeight: '600',
    marginBottom: 3,
    lineHeight: 18,
  },
  fulfillmentRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: Palette.hairlineWarm,
  },
  fulfillmentLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  fulfillmentText: {
    fontSize: 12,
    color: Palette.textSecondary,
    flex: 1,
  },
  totalPriceText: {
    fontSize: 16,
    fontWeight: '800',
    color: Palette.primaryRed,
    fontVariant: FontFamilies.tabularVariant,
    flexShrink: 0,
  },
  paymentStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
  },
  paymentStatusLabel: {
    fontSize: 11,
    color: Palette.textSecondary,
    marginRight: 6,
    fontWeight: '600',
  },
  paymentStatusValue: {
    fontSize: 12,
    color: Palette.chocolateBrown,
    fontWeight: '700',
  },
  cancelledCallout: {
    backgroundColor: Palette.primaryRedSoft,
    padding: 10,
    borderRadius: Radius.sm,
    marginTop: 8,
    borderWidth: 1,
    borderColor: Palette.borderBrandRed,
  },
  cancelledReasonText: {
    fontSize: 11,
    color: Palette.onRedSoft,
    fontWeight: '700',
  },
  cancelledRefundRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 4,
  },
  cancelledRefundText: {
    flex: 1,
    fontSize: 11,
    color: Palette.primaryRed,
    fontWeight: '700',
  },
  loadingOrderNotice: {
    fontSize: 12,
    color: Palette.textMuted,
    fontStyle: 'italic',
  },
  orderFooterActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: Palette.hairlineWarm,
    gap: 10,
  },
  trackLiveBtn: {
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    backgroundColor: Palette.primaryRed,
    paddingVertical: 10,
    paddingHorizontal: 14,
    minHeight: 44,
    justifyContent: 'center',
    borderRadius: Radius.sm,
    alignItems: 'center',
    ...Shadows.subtle,
  },
  trackLiveBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  reorderBtn: {
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    backgroundColor: Palette.chocolateBrown,
    paddingVertical: 10,
    paddingHorizontal: 14,
    minHeight: 44,
    justifyContent: 'center',
    borderRadius: Radius.sm,
    alignItems: 'center',
  },
  reorderBtnText: {
    color: Palette.warmCream,
    fontSize: 13,
    fontWeight: '800',
  },
  detailsBtn: {
    flexDirection: 'row',
    gap: 6,
    backgroundColor: Palette.canvasCream,
    paddingVertical: 10,
    paddingHorizontal: 14,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
  },
  detailsBtnText: {
    color: Palette.chocolateBrown,
    fontSize: 12,
    fontWeight: '700',
  },
  cancelOrderBtn: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 8,
    paddingVertical: 10,
    minHeight: 44,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Palette.borderBrandRed,
    backgroundColor: Palette.primaryRedSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelOrderBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: Palette.statusDanger,
  },
  pendingActionsGroup: {
    marginTop: 4,
  },
  completePaymentBtn: {
    flex: 1.2,
    flexDirection: 'row',
    gap: 6,
    backgroundColor: Palette.primaryRed,
    paddingVertical: 10,
    paddingHorizontal: 12,
    minHeight: 44,
    justifyContent: 'center',
    borderRadius: Radius.sm,
    alignItems: 'center',
    ...Shadows.subtle,
  },
  completePaymentBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  checkStatusBtn: {
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    backgroundColor: Palette.canvasCream,
    paddingVertical: 10,
    paddingHorizontal: 12,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
  },
  checkStatusBtnText: {
    color: Palette.chocolateBrown,
    fontSize: 12,
    fontWeight: '700',
  },
  btnDisabled: {
    opacity: 0.55,
  },
});
