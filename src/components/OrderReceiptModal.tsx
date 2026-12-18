import React, { useState, useRef } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Image,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Palette, Radius, Typography, FontFamilies } from '../theme';
import { Shadows } from '../constants/theme';
import { Brand } from '../constants/brand';
import { getProductImage } from '../constants/images';
import { HALF_AND_HALF_OPTION_ID } from '../domains/catalog/catalog-repository';
import { CartItem } from '../domains/cart/cart-types';
import { OrderItem, OrderStatus } from '../types/order';
import { isPaidOrderStatus } from '../domains/order/order-status';
import { shareReceipt } from '../domains/receipt/receipt-pdf-service';
import { AYIcon, HalfHalfSplitPreview } from './ui';

// Approved Master Concept 3 Brand Monogram Asset
const BrandLogo = require('../../assets/brand-logo.png');

export interface ReceiptItemDisplay {
  quantity: number;
  productName: string;
  sizeName?: string;
  lineTotal?: number;
  itemTotal?: number;
  halfSecondaryFlavor?: string;
  flavors?: string[];
  specialInstructions?: string;
  customizations?: {
    optionName: string;
    price?: number;
    optionId?: string;
  }[];
}

export interface OrderReceiptModalProps {
  visible: boolean;
  orderNumber: string;
  paymentReference: string;
  receiptToken: string;
  customerName: string;
  customerPhone?: string | null;
  fulfillmentType: 'pickup' | 'delivery';
  landmarkName?: string;
  deliveryAddress?: string;
  deliveryNotes?: string | null;
  items: (CartItem | OrderItem | ReceiptItemDisplay)[];
  subtotal: number;
  deliveryFee: number;
  discountAmount?: number;
  total: number;
  onDone: () => void;
  onTrackOrder?: () => void;
  onCancelOrder?: () => void;
  // Extended lifecycle and payment metadata
  orderDate?: string;
  orderStatus?: OrderStatus;
  paymentStatus?: string;
  refundStatus?: string;
  acceptedAt?: string | null;
  preparedAt?: string | null;
  readyAt?: string | null;
  inTransitAt?: string | null;
  completedAt?: string | null;
}

/**
 * Builds a sanitized, shareable plain-text receipt.
 * Strictly avoids exposing receipt tokens, secret credentials, or customer passwords.
 */
export function buildSanitizedReceiptText(props: {
  orderNumber: string;
  orderDate?: string;
  customerName: string;
  customerPhone?: string | null;
  fulfillmentType: 'pickup' | 'delivery';
  landmarkName?: string;
  deliveryAddress?: string;
  deliveryNotes?: string | null;
  items: (CartItem | OrderItem | ReceiptItemDisplay)[];
  subtotal: number;
  deliveryFee: number;
  discountAmount?: number;
  total: number;
  paymentStatus: string;
}): string {
  const isDelivery = props.fulfillmentType === 'delivery';
  const destination = isDelivery
    ? `Campus Delivery (${props.landmarkName || 'UNILAG Campus'}${props.deliveryAddress ? ` - ${props.deliveryAddress}` : ''})`
    : `Counter Pickup (${Brand.location.address})`;

  const dateText = props.orderDate || new Date().toLocaleString('en-GB');

  const itemsLines = props.items
    .map((item) => {
      const sizeStr = item.sizeName ? ` (${item.sizeName})` : '';
      const halfStr = item.halfSecondaryFlavor ? `\n   Half: ${item.halfSecondaryFlavor}` : '';
      const rawFlavors = (item as any).flavors;
      const flavorsStr =
        Array.isArray(rawFlavors) && rawFlavors.length > 0
          ? `\n   Flavors: ${rawFlavors.join(', ')}`
          : '';
      const customStr = (item.customizations || [])
        .filter(
          (c) =>
            !c.optionId ||
            (c.optionId !== HALF_AND_HALF_OPTION_ID && !c.optionId.startsWith('half-'))
        )
        .map((c) => `\n   + ${c.optionName}`)
        .join('');
      const itemNote = (item as any).specialInstructions;
      const noteStr = itemNote ? `\n   Note: ${itemNote}` : '';
      const itemPrice = (('lineTotal' in item ? item.lineTotal : (item as any).itemTotal) ?? 0);
      const price = itemPrice.toLocaleString();
      return `• ${item.quantity}x ${item.productName}${sizeStr} — ₦${price}${halfStr}${flavorsStr}${customStr}${noteStr}`;
    })
    .join('\n');

  const discountLine =
    props.discountAmount && props.discountAmount > 0
      ? `\nDiscount: -₦${props.discountAmount.toLocaleString()}`
      : '';

  return (
    `🍕 ${Brand.officialWordmark}\n` +
    `${Brand.officialTagline}\n` +
    `----------------------------------------\n` +
    `Digital Order Receipt: #${props.orderNumber}\n` +
    `Date: ${dateText}\n` +
    `Customer: ${props.customerName || 'Valued Customer'}\n` +
    `Fulfilment: ${destination}\n` +
    `Payment Status: ${props.paymentStatus}\n` +
    `----------------------------------------\n` +
    `PURCHASED ITEMS:\n${itemsLines}\n` +
    `----------------------------------------\n` +
    `Subtotal: ₦${props.subtotal.toLocaleString()}\n` +
    `Delivery Fee: ${props.deliveryFee === 0 ? 'FREE (₦0)' : `₦${props.deliveryFee.toLocaleString()}`}${discountLine}\n` +
    `TOTAL: ₦${props.total.toLocaleString()}\n` +
    `----------------------------------------\n` +
    `Location: ${Brand.location.address}\n` +
    `Thank you for ordering with AY Pizza & Ice Cream!`
  );
}

export const OrderReceiptModal: React.FC<OrderReceiptModalProps> = ({
  visible,
  orderNumber,
  paymentReference,
  receiptToken: _receiptToken,
  customerName,
  customerPhone,
  fulfillmentType,
  landmarkName,
  deliveryAddress,
  deliveryNotes,
  items,
  subtotal,
  deliveryFee,
  discountAmount = 0,
  total,
  onDone,
  onTrackOrder,
  onCancelOrder,
  orderDate,
  orderStatus,
  paymentStatus,
  refundStatus,
  acceptedAt,
  preparedAt,
  readyAt,
  inTransitAt,
  completedAt,
}) => {
  const insets = useSafeAreaInsets();
  const isDelivery = fulfillmentType === 'delivery';

  // Determine authoritative payment status text cleanly without inferring paid from absence of failure
  const isVerifiedPaid = isPaidOrderStatus(orderStatus);
  const isRefunded = orderStatus === 'REFUNDED' || (orderStatus === 'CANCELLED' && refundStatus === 'REFUNDED');
  const isCancelledOrder = orderStatus === 'CANCELLED' && !isRefunded;
  const isPendingOrder =
    orderStatus === 'PENDING_PAYMENT' ||
    orderStatus === 'DRAFT' ||
    (!orderStatus &&
      !isVerifiedPaid &&
      (!paymentStatus ||
        !/\b(paid|verified|refund|cancel)\b/i.test(paymentStatus) ||
        /\b(pending|unpaid|unverified|draft)\b/i.test(paymentStatus)));

  const resolvedPaymentStatus =
    paymentStatus ||
    (isRefunded
      ? 'Refund Confirmed'
      : isCancelledOrder
      ? refundStatus === 'NOT_APPLICABLE'
        ? 'Cancelled'
        : 'Cancelled (Refund Flagged / Pending Review)'
      : isPendingOrder
      ? 'Payment Pending'
      : isVerifiedPaid
      ? 'Verified Paid via Paystack'
      : 'Payment Pending');

  const paymentBadgeMeta = isRefunded
    ? { label: 'REFUNDED', bg: Palette.statusSuccessBg, text: Palette.statusSuccess }
    : isCancelledOrder
    ? { label: 'CANCELLED', bg: Palette.primaryRedSoft, text: Palette.statusDanger }
    : isPendingOrder
    ? { label: 'PENDING', bg: Palette.amberSoft, text: Palette.tertiaryText }
    : { label: 'PAID', bg: Palette.statusSuccessBg, text: Palette.statusSuccess };

  const totalAmountLabel = isRefunded
    ? 'Amount Refunded:'
    : isPendingOrder
    ? 'Amount Due:'
    : isCancelledOrder
    ? 'Order Total:'
    : 'Total Paid:';

  const formattedDate =
    orderDate ||
    `${new Date().toLocaleDateString('en-GB')} • ${new Date().toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
    })}`;

  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const isGeneratingRef = useRef(false);

  const handleShare = async () => {
    if (isGeneratingRef.current) return;
    isGeneratingRef.current = true;
    setIsGeneratingPdf(true);

    try {
      await shareReceipt({
        orderNumber,
        paymentReference,
        paymentStatus: resolvedPaymentStatus,
        orderStatus,
        customerName: customerName || 'Valued Customer',
        customerPhone: customerPhone?.trim() || undefined,
        fulfillmentType,
        landmarkName,
        deliveryAddress,
        deliveryNotes: deliveryNotes?.trim() || undefined,
        items,
        subtotal,
        deliveryFee,
        discountAmount,
        total,
        orderDate: orderDate || undefined,
        acceptedAt,
        preparedAt,
        readyAt,
        inTransitAt,
        completedAt,
      });
    } finally {
      setIsGeneratingPdf(false);
      isGeneratingRef.current = false;
    }
  };

  const isOrderActive =
    !!orderStatus &&
    orderStatus !== 'DELIVERED' &&
    orderStatus !== 'CANCELLED' &&
    orderStatus !== 'REFUNDED';

  return (
    <Modal visible={visible} animationType="slide" transparent={false} onRequestClose={onDone}>
      <View
        style={[
          styles.container,
          {
            paddingTop: Math.max(insets.top, 16),
            paddingBottom: Math.max(insets.bottom, 16),
          },
        ]}
      >
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          {/* Status Banner */}
          <View style={styles.successBadgeBox}>
            <View
              style={[
                styles.successIconBox,
                isCancelledOrder && styles.successIconBoxCancelled,
                isPendingOrder && styles.successIconBoxPending,
                (orderStatus === 'DELIVERED' || isRefunded) && styles.successIconBoxSuccess,
              ]}
            >
              <AYIcon
                name={
                  isRefunded
                    ? 'credit_card'
                    : isCancelledOrder
                    ? 'block'
                    : isPendingOrder
                    ? 'hourglass_top'
                    : orderStatus === 'DELIVERED'
                    ? 'verified'
                    : 'check_circle'
                }
                size={28}
                color={
                  isCancelledOrder
                    ? Palette.statusDanger
                    : isPendingOrder
                    ? Palette.tertiaryText
                    : orderStatus === 'DELIVERED' || isRefunded
                    ? Palette.statusSuccess
                    : Palette.primaryRed
                }
              />
            </View>
            <Text style={styles.successTitle}>
              {isRefunded
                ? 'Order Refunded'
                : isCancelledOrder
                ? 'Order Cancelled'
                : isPendingOrder
                ? 'Payment Pending'
                : orderStatus === 'DELIVERED'
                ? 'Order Completed'
                : 'Payment Verified!'}
            </Text>
            <Text style={styles.successSubtitle}>
              {isRefunded
                ? 'Refund has been confirmed for this transaction.'
                : isCancelledOrder
                ? 'This order was cancelled before kitchen acceptance.'
                : isPendingOrder
                ? 'Your order is awaiting Paystack payment confirmation.'
                : orderStatus === 'DELIVERED'
                ? 'Order successfully delivered. Hope you enjoyed your meal!'
                : 'Your order has been authoritatively confirmed and queued at AY Pizza.'}
            </Text>
          </View>

          {/* Receipt Card */}
          <View style={styles.receiptCard}>
            {/* Approved Brand Logo & Wordmark Header */}
            <View style={styles.receiptHeader}>
              <Image source={BrandLogo} style={styles.brandLogo} resizeMode="contain" />
              <Text style={styles.brandTitle}>{Brand.officialWordmark}</Text>
              <Text style={styles.brandTagline}>{Brand.officialTagline}</Text>
              <Text style={styles.brandLocation}>{Brand.location.address}</Text>
              <Text style={styles.receiptTimestamp}>Date: {formattedDate}</Text>
            </View>

            <View style={styles.receiptBody}>

            {/* Key Order Metadata */}
            <View style={styles.metaRow}>
              <Text style={styles.metaLabel}>Order Number:</Text>
              <Text style={styles.metaValueHighlight}>#{orderNumber}</Text>
            </View>
            <View style={styles.metaRow}>
              <Text style={styles.metaLabel}>Payment Method:</Text>
              <Text style={styles.metaValue}>Paystack</Text>
            </View>
            {paymentReference ? (
              <View style={styles.metaRow}>
                <Text style={styles.metaLabel}>Payment Ref:</Text>
                <Text style={styles.metaValue}>
                  {paymentReference.length > 20
                    ? `${paymentReference.slice(0, 18)}...`
                    : paymentReference}
                </Text>
              </View>
            ) : null}
            <View style={styles.metaRow} testID="receipt-payment-status-row">
              <Text style={styles.metaLabel}>Payment Status:</Text>
              <View style={styles.statusRightRow}>
                <View style={[styles.statusBadgePill, { backgroundColor: paymentBadgeMeta.bg }]}>
                  <Text
                    style={[styles.statusBadgePillText, { color: paymentBadgeMeta.text }]}
                    testID="receipt-payment-badge"
                  >
                    {paymentBadgeMeta.label}
                  </Text>
                </View>
                <Text
                  style={[
                    styles.metaValue,
                    styles.statusValueText,
                    isCancelledOrder
                      ? styles.statusDangerText
                      : isVerifiedPaid || isRefunded
                      ? styles.statusPaidText
                      : isPendingOrder
                      ? styles.statusPendingText
                      : styles.statusNeutralText,
                  ]}
                  testID="receipt-payment-status-value"
                >
                  {resolvedPaymentStatus}
                </Text>
              </View>
            </View>
            <View style={styles.metaRow}>
              <Text style={styles.metaLabel}>Customer Name:</Text>
              <Text style={styles.metaValue}>{customerName || 'Valued Customer'}</Text>
            </View>
            <View style={styles.metaRow}>
              <Text style={styles.metaLabel}>Fulfillment:</Text>
              <Text style={styles.metaValue}>
                {isDelivery
                  ? `Campus Delivery (${landmarkName || 'UNILAG Campus'})`
                  : 'Counter Pickup at King Jaja'}
              </Text>
            </View>
            {isDelivery && deliveryAddress ? (
              <View style={styles.metaRow}>
                <Text style={styles.metaLabel}>Delivery Address:</Text>
                <Text style={[styles.metaValue, { flex: 1, textAlign: 'right', marginLeft: 12 }]}>
                  {deliveryAddress}
                </Text>
              </View>
            ) : null}

            <View style={styles.divider} />

            {/* Purchased Items List */}
            <Text style={styles.itemsSectionTitle}>Purchased Items</Text>
            {items.map((item, index) => {
              const itemTotal = (('lineTotal' in item ? item.lineTotal : (item as any).itemTotal) ?? 0);
              const displayCustomizations = (item.customizations || []).filter(
                (c) =>
                  !c.optionId ||
                  (c.optionId !== HALF_AND_HALF_OPTION_ID && !c.optionId.startsWith('half-'))
              );
              const itemFlavors = (item as any).flavors;
              const itemNote = (item as any).specialInstructions;

              return (
                <View key={index} style={styles.itemRow}>
                  {item.halfSecondaryFlavor ? (
                    <HalfHalfSplitPreview
                      variant="thumb"
                      primaryName={item.productName}
                      primaryImage={getProductImage(item.productName)}
                      secondaryName={item.halfSecondaryFlavor}
                      secondaryImage={getProductImage(item.halfSecondaryFlavor)}
                      style={styles.itemThumb}
                      testID={`receipt-half-preview-${index}`}
                    />
                  ) : (
                    <Image
                      source={getProductImage(item.productName)}
                      style={styles.itemImageThumb}
                      resizeMode="cover"
                    />
                  )}
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={styles.itemName}>
                      {item.quantity}x {item.productName}
                      {item.sizeName ? ` (${item.sizeName})` : ''}
                    </Text>
                    {item.halfSecondaryFlavor && (
                      <Text style={styles.itemSubtext}>Half: {item.halfSecondaryFlavor}</Text>
                    )}
                    {Array.isArray(itemFlavors) && itemFlavors.length > 0 && (
                      <Text style={styles.itemSubtext}>Flavors: {itemFlavors.join(', ')}</Text>
                    )}
                    {displayCustomizations.map((c, i) => (
                      <Text key={i} style={styles.itemSubtext}>
                        + {c.optionName}
                      </Text>
                    ))}
                    {itemNote && (
                      <Text style={styles.itemSubtext}>Note: {itemNote}</Text>
                    )}
                  </View>
                  <Text style={styles.itemPrice}>₦{itemTotal.toLocaleString()}</Text>
                </View>
              );
            })}

            <View style={styles.divider} />

            {/* Financial Summary */}
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Subtotal:</Text>
              <Text style={styles.summaryValue}>₦{subtotal.toLocaleString()}</Text>
            </View>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Delivery Fee:</Text>
              <Text style={styles.summaryValue}>
                {deliveryFee === 0 ? 'FREE (₦0)' : `₦${deliveryFee.toLocaleString()}`}
              </Text>
            </View>
            {discountAmount > 0 && (
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Discount:</Text>
                <Text style={styles.discountValue}>-₦{discountAmount.toLocaleString()}</Text>
              </View>
            )}
            <View style={[styles.summaryRow, styles.totalRow]}>
              <Text style={styles.totalLabel} testID="receipt-total-label">
                {totalAmountLabel}
              </Text>
              <Text style={styles.totalValue}>₦{total.toLocaleString()}</Text>
            </View>

            {/* Order Timestamps Lifecycle (if present) */}
            {(acceptedAt || preparedAt || readyAt || inTransitAt || completedAt) && (
              <>
                <View style={styles.divider} />
                <Text style={styles.itemsSectionTitle}>Order Lifecycle Timestamps</Text>
                {acceptedAt && (
                  <View style={styles.metaRow}>
                    <Text style={styles.metaLabel}>Kitchen Accepted:</Text>
                    <Text style={styles.metaValue}>
                      {new Date(acceptedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </Text>
                  </View>
                )}
                {preparedAt && (
                  <View style={styles.metaRow}>
                    <Text style={styles.metaLabel}>Oven Baked:</Text>
                    <Text style={styles.metaValue}>
                      {new Date(preparedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </Text>
                  </View>
                )}
                {readyAt && (
                  <View style={styles.metaRow}>
                    <Text style={styles.metaLabel}>Ready for Collection:</Text>
                    <Text style={styles.metaValue}>
                      {new Date(readyAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </Text>
                  </View>
                )}
                {inTransitAt && (
                  <View style={styles.metaRow}>
                    <Text style={styles.metaLabel}>Out for Delivery:</Text>
                    <Text style={styles.metaValue}>
                      {new Date(inTransitAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </Text>
                  </View>
                )}
                {completedAt && (
                  <View style={styles.metaRow}>
                    <Text style={styles.metaLabel}>Completed:</Text>
                    <Text style={styles.metaValue}>
                      {new Date(completedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </Text>
                  </View>
                )}
              </>
            )}

            <View style={styles.divider} />

            {/* Verified Digital Receipt Notice */}
            <View style={styles.tokenBox}>
              <View style={styles.tokenHeaderRow}>
                <AYIcon name="verified_user" size={14} color={Palette.primaryRed} />
                <Text style={styles.tokenLabel}>Authoritative Digital Receipt</Text>
              </View>
              <Text style={styles.tokenText}>Order #{orderNumber}</Text>
              <Text style={styles.tokenNote}>
                Stored securely on your device. Show this order number when collecting your pizza opposite King Jaja Hall or to the courier upon delivery.
              </Text>
            </View>
            </View>
          </View>

          {/* Action Buttons */}
          <TouchableOpacity
            style={[styles.actionBtn, styles.shareBtn, isGeneratingPdf && styles.btnDisabled]}
            onPress={handleShare}
            disabled={isGeneratingPdf}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Share digital receipt"
            testID="receipt-share-btn"
          >
            {isGeneratingPdf ? (
              <View style={styles.shareLoadingRow}>
                <ActivityIndicator size="small" color={Palette.chocolateBrown} style={{ marginRight: 8 }} />
                <Text style={styles.shareBtnText}>Generating PDF...</Text>
              </View>
            ) : (
              <View style={styles.shareLoadingRow}>
                <AYIcon name="picture_as_pdf" size={18} color={Palette.chocolateBrown} />
                <Text style={styles.shareBtnText}>Share Digital Receipt (PDF)</Text>
              </View>
            )}
          </TouchableOpacity>

          {isOrderActive && onTrackOrder && (
            <TouchableOpacity
              style={[styles.actionBtn, styles.trackLiveBtn]}
              onPress={onTrackOrder}
              activeOpacity={0.85}
              accessibilityRole="button"
            >
              <View style={styles.shareLoadingRow}>
                <AYIcon name="local_shipping" size={16} color="#FFFFFF" />
                <Text style={[styles.actionBtnText, styles.primaryBtnText]}>Track Order Live</Text>
              </View>
            </TouchableOpacity>
          )}

          {/* Cancel Order (Eligible strictly while in CONFIRMED status before kitchen acceptance) */}
          {orderStatus === 'CONFIRMED' && onCancelOrder && (
            <TouchableOpacity
              style={[styles.actionBtn, styles.cancelBtn]}
              onPress={onCancelOrder}
              activeOpacity={0.85}
              accessibilityRole="button"
              testID="receipt-cancel-order-btn"
            >
              <View style={styles.shareLoadingRow}>
                <AYIcon name="close" size={16} color={Palette.statusDanger} />
                <Text style={styles.cancelBtnText}>Cancel Order</Text>
              </View>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={[
              styles.actionBtn,
              isOrderActive && onTrackOrder ? styles.secondaryBtn : styles.primaryBtn,
            ]}
            onPress={onDone}
            activeOpacity={0.85}
            accessibilityRole="button"
          >
            <Text
              style={[
                styles.actionBtnText,
                isOrderActive && onTrackOrder ? styles.secondaryBtnText : styles.primaryBtnText,
              ]}
            >
              {isOrderActive ? 'Back to Menu & Order More' : 'Close Receipt'}
            </Text>
          </TouchableOpacity>
        </ScrollView>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Palette.canvasCream,
  },
  scrollContent: {
    padding: 20,
    paddingTop: 24,
    paddingBottom: 40,
  },
  successBadgeBox: {
    alignItems: 'center',
    marginBottom: 18,
  },
  successIconBox: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: Palette.primaryRedSoft,
    borderWidth: 1,
    borderColor: Palette.borderBrandRed,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 10,
  },
  successIconBoxCancelled: {
    backgroundColor: Palette.primaryRedSoft,
    borderColor: Palette.borderBrandRed,
  },
  successIconBoxPending: {
    backgroundColor: Palette.amberSoft,
    borderColor: Palette.goldenOrange,
  },
  successIconBoxSuccess: {
    backgroundColor: Palette.statusSuccessBg,
    borderColor: Palette.statusSuccess,
  },
  successTitle: {
    ...Typography.headlineMd,
    fontSize: 24,
    lineHeight: 30,
    color: Palette.chocolateBrown,
    marginBottom: 4,
    textAlign: 'center',
  },
  successSubtitle: {
    fontSize: 13,
    color: Palette.textSecondary,
    textAlign: 'center',
    paddingHorizontal: 12,
  },
  receiptCard: {
    backgroundColor: Palette.cardWarmIvory,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    overflow: 'hidden',
    marginBottom: 20,
    ...Shadows.card,
  },
  receiptHeader: {
    alignItems: 'center',
    backgroundColor: Palette.chocolateBrown,
    paddingVertical: 18,
    paddingHorizontal: 16,
  },
  receiptBody: {
    padding: 18,
  },
  brandLogo: {
    width: 50,
    height: 50,
    marginBottom: 8,
  },
  brandTitle: {
    ...Typography.receiptMasthead,
    fontSize: 21,
    lineHeight: 26,
    color: Palette.warmCream,
    letterSpacing: 0.8,
    textAlign: 'center',
  },
  brandTagline: {
    color: Palette.goldenOrange,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
    marginTop: 3,
    textTransform: 'uppercase',
  },
  brandLocation: {
    color: Palette.warmCream,
    fontSize: 11,
    marginTop: 4,
    textAlign: 'center',
    opacity: 0.9,
  },
  receiptTimestamp: {
    color: Palette.surfaceContainer,
    fontSize: 11,
    marginTop: 4,
    fontVariant: FontFamilies.tabularVariant,
  },
  divider: {
    height: 1,
    backgroundColor: Palette.hairlineWarm,
    marginVertical: 12,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4,
    alignItems: 'flex-start',
    gap: 8,
  },
  metaLabel: {
    color: Palette.textSecondary,
    fontSize: 12,
    flexShrink: 0,
  },
  metaValue: {
    color: Palette.chocolateBrown,
    fontSize: 12,
    fontWeight: '700',
    fontVariant: FontFamilies.tabularVariant,
  },
  metaValueHighlight: {
    color: Palette.primaryRed,
    fontSize: 13,
    fontWeight: '900',
    fontVariant: FontFamilies.tabularVariant,
  },
  statusRightRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    flexWrap: 'wrap',
    gap: 6,
    marginLeft: 12,
  },
  statusValueText: {
    flexShrink: 1,
    textAlign: 'right',
  },
  statusBadgePill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: Radius.sm,
  },
  statusBadgePillText: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  statusPaidText: {
    color: Palette.statusSuccess,
    fontWeight: '800',
  },
  statusPendingText: {
    color: Palette.tertiaryText,
    fontWeight: '800',
  },
  statusDangerText: {
    color: Palette.statusDanger,
    fontWeight: '800',
  },
  statusNeutralText: {
    color: Palette.chocolateBrown,
    fontWeight: '700',
  },
  itemsSectionTitle: {
    color: Palette.chocolateBrown,
    fontSize: 13,
    fontWeight: '800',
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 8,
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
    color: Palette.chocolateBrown,
    fontSize: 13,
    fontWeight: '700',
  },
  itemSubtext: {
    color: Palette.textSecondary,
    fontSize: 11,
    marginTop: 2,
  },
  itemPrice: {
    color: Palette.chocolateBrown,
    fontSize: 13,
    fontWeight: '800',
    fontVariant: FontFamilies.tabularVariant,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  summaryLabel: {
    color: Palette.textSecondary,
    fontSize: 13,
  },
  summaryValue: {
    color: Palette.chocolateBrown,
    fontSize: 13,
    fontWeight: '700',
    fontVariant: FontFamilies.tabularVariant,
  },
  discountValue: {
    color: Palette.statusSuccess,
    fontSize: 13,
    fontWeight: '700',
    fontVariant: FontFamilies.tabularVariant,
  },
  totalRow: {
    borderTopWidth: 1,
    borderTopColor: Palette.hairlineWarm,
    marginTop: 8,
    paddingTop: 8,
  },
  totalLabel: {
    color: Palette.chocolateBrown,
    fontSize: 15,
    fontWeight: '800',
  },
  totalValue: {
    color: Palette.primaryRed,
    fontSize: 18,
    fontWeight: '900',
    fontVariant: FontFamilies.tabularVariant,
  },
  tokenBox: {
    backgroundColor: Palette.surfaceContainer,
    padding: 12,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
  },
  tokenHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  tokenLabel: {
    color: Palette.primaryRed,
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  tokenText: {
    color: Palette.chocolateBrown,
    fontSize: 12,
    fontWeight: '800',
    fontVariant: FontFamilies.tabularVariant,
  },
  tokenNote: {
    color: Palette.textSecondary,
    fontSize: 11,
    marginTop: 4,
    lineHeight: 16,
  },
  actionBtn: {
    minHeight: 48,
    paddingVertical: 14,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  shareBtn: {
    backgroundColor: Palette.surfaceContainer,
    borderWidth: 1.5,
    borderColor: Palette.chocolateBrown,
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
  shareBtnText: {
    color: Palette.chocolateBrown,
    fontSize: 15,
    fontWeight: '800',
  },
  trackLiveBtn: {
    backgroundColor: Palette.primaryRed,
    shadowColor: Palette.primaryRed,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 3,
  },
  primaryBtn: {
    backgroundColor: Palette.primaryRed,
    shadowColor: Palette.primaryRed,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 3,
  },
  secondaryBtn: {
    backgroundColor: Palette.cardWarmIvory,
    borderWidth: 1.5,
    borderColor: Palette.hairlineWarm,
  },
  cancelBtn: {
    backgroundColor: Palette.primaryRedSoft,
    borderWidth: 1.5,
    borderColor: Palette.borderBrandRed,
  },
  cancelBtnText: {
    fontSize: 15,
    fontWeight: '800',
    color: Palette.statusDanger,
    textAlign: 'center',
  },
  actionBtnText: {
    fontSize: 15,
    fontWeight: '800',
  },
  primaryBtnText: {
    color: '#FFFFFF',
  },
  secondaryBtnText: {
    color: Palette.chocolateBrown,
  },
});
