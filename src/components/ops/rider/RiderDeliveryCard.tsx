/**
 * AY Pizza Operations — Rider Delivery Card
 *
 * Displays a single delivery order assigned to the authenticated courier.
 * Calibrated for high readability and large touch targets outdoors.
 *
 * Privacy Guarantees:
 * - Omits financial totals (subtotal, delivery fee, total).
 * - Omits item unit prices.
 * - Omits internal kitchen staff notes.
 */

import React from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  Linking,
} from 'react-native';
import { Palette, Radius, Spacing, Typography, Shadows } from '../../../theme';
import { AYBadge, type AYBadgeVariant } from '../../ui/AYBadge';
import { AYButton } from '../../ui/AYButton';
import { AYCard } from '../../ui/AYCard';
import { RiderDelivery } from '../../../domains/rider/rider-service';

interface RiderDeliveryCardProps {
  delivery: RiderDelivery;
  isProcessing: boolean;
  onStartDelivery: (delivery: RiderDelivery) => void;
  onCompleteDelivery: (delivery: RiderDelivery) => void;
}

export const RiderDeliveryCard: React.FC<RiderDeliveryCardProps> = ({
  delivery,
  isProcessing,
  onStartDelivery,
  onCompleteDelivery,
}) => {
  const getStatusBadge = (): { label: string; variant: AYBadgeVariant } => {
    switch (delivery.status) {
      case 'READY_FOR_PICKUP':
        return { label: 'READY FOR PICKUP', variant: 'promo' };
      case 'IN_TRANSIT':
        return { label: 'OUT FOR DELIVERY', variant: 'culinary' };
      case 'DELIVERED':
        return { label: 'DELIVERED', variant: 'stock' };
      default:
        return { label: delivery.status, variant: 'neutral' };
    }
  };

  const badge = getStatusBadge();

  const handleCallCustomer = () => {
    if (delivery.guestPhone) {
      const cleanPhone = delivery.guestPhone.replace(/\s+/g, '');
      void Linking.openURL(`tel:${cleanPhone}`);
    }
  };

  return (
    <AYCard style={styles.card}>
      {/* Header: Order Number & Status Badge */}
      <View style={styles.headerRow}>
        <View style={styles.orderRefWrap}>
          <Text style={styles.orderNumber}>{delivery.orderNumber}</Text>
          <Text style={styles.deliveryBadge}>🛵 COURIER</Text>
        </View>
        <AYBadge label={badge.label} variant={badge.variant} />
      </View>

      <View style={styles.divider} />

      {/* Destination Location */}
      <View style={styles.sectionWrap}>
        <Text style={styles.sectionLabel}>📍 DESTINATION</Text>
        <Text style={styles.landmarkText}>
          {delivery.landmarkName || 'Campus Delivery Landmark'}
        </Text>
        {delivery.deliveryAddress ? (
          <Text style={styles.addressText}>{delivery.deliveryAddress}</Text>
        ) : null}
        {delivery.deliveryNotes ? (
          <View style={styles.notesContainer}>
            <Text style={styles.notesTitle}>Instructions:</Text>
            <Text style={styles.notesText}>{delivery.deliveryNotes}</Text>
          </View>
        ) : null}
      </View>

      {/* Customer Contact */}
      <View style={styles.sectionWrap}>
        <Text style={styles.sectionLabel}>👤 RECIPIENT</Text>
        <View style={styles.customerRow}>
          <View style={styles.customerInfo}>
            <Text style={styles.customerName}>
              {delivery.guestName || 'Valued Customer'}
            </Text>
            {delivery.guestPhone ? (
              <Text style={styles.customerPhone}>{delivery.guestPhone}</Text>
            ) : null}
          </View>

          {delivery.guestPhone ? (
            <TouchableOpacity
              style={styles.callButton}
              onPress={handleCallCustomer}
              accessibilityRole="button"
              accessibilityLabel={`Call customer at ${delivery.guestPhone}`}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Text style={styles.callButtonText}>📞 Call</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      {/* Order Items Breakdown */}
      <View style={styles.sectionWrap}>
        <Text style={styles.sectionLabel}>📦 ORDER CONTENTS ({delivery.items.length})</Text>
        {delivery.items.map((item, index) => (
          <View key={item.id || String(index)} style={styles.itemRow}>
            <Text style={styles.itemQty}>{item.quantity}x</Text>
            <View style={styles.itemDetails}>
              <Text style={styles.itemName}>
                {item.productName}
                {item.sizeName ? ` (${item.sizeName})` : ''}
              </Text>

              {item.halfSecondaryFlavor ? (
                <Text style={styles.itemSubText}>
                  Half: {item.halfSecondaryFlavor}
                </Text>
              ) : null}

              {item.flavors && item.flavors.length > 0 ? (
                <Text style={styles.itemSubText}>
                  Flavors: {item.flavors.join(', ')}
                </Text>
              ) : null}

              {item.customizations.length > 0 ? (
                <Text style={styles.itemSubText}>
                  + {item.customizations.map((c) => c.optionName).join(', ')}
                </Text>
              ) : null}

              {item.specialInstructions ? (
                <Text style={styles.itemInstructionText}>
                  Note: &quot;{item.specialInstructions}&quot;
                </Text>
              ) : null}
            </View>
          </View>
        ))}
      </View>

      {/* Action Button Section */}
      <View style={styles.actionSection}>
        {delivery.status === 'READY_FOR_PICKUP' ? (
          <AYButton
            title="Start Delivery (Pick Up Order)"
            variant="primary"
            size="lg"
            onPress={() => onStartDelivery(delivery)}
            loading={isProcessing}
            disabled={isProcessing}
            testID={`start-delivery-btn-${delivery.id}`}
          />
        ) : delivery.status === 'IN_TRANSIT' ? (
          <AYButton
            title="Verify Delivery"
            variant="primary"
            size="lg"
            onPress={() => onCompleteDelivery(delivery)}
            loading={isProcessing}
            disabled={isProcessing}
            testID={`verify-delivery-btn-${delivery.id}`}
          />
        ) : (
          <View style={styles.deliveredNotice}>
            <Text style={styles.deliveredNoticeText}>
              ✓ Delivery Completed Successfully
            </Text>
          </View>
        )}
      </View>
    </AYCard>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: Palette.cardWhite,
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    marginBottom: Spacing.lg,
    borderWidth: 1,
    borderColor: Palette.borderLight,
    ...Shadows.card,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  orderRefWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  orderNumber: {
    ...Typography.cardTitle,
    color: Palette.primaryRed,
    letterSpacing: 0.5,
  },
  deliveryBadge: {
    ...Typography.caption,
    fontWeight: '700',
    color: Palette.textSecondary,
    backgroundColor: Palette.surfaceCream,
    paddingHorizontal: Spacing.xs,
    paddingVertical: 2,
    borderRadius: Radius.xs,
  },
  divider: {
    height: 1,
    backgroundColor: Palette.borderLight,
    marginVertical: Spacing.md,
  },
  sectionWrap: {
    marginBottom: Spacing.md,
  },
  sectionLabel: {
    ...Typography.caption,
    fontWeight: '800',
    color: Palette.textMuted,
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  landmarkText: {
    ...Typography.cardTitle,
    fontSize: 15,
    color: Palette.textPrimary,
  },
  addressText: {
    ...Typography.body,
    color: Palette.textSecondary,
    marginTop: 2,
  },
  notesContainer: {
    marginTop: Spacing.xs,
    padding: Spacing.sm,
    backgroundColor: Palette.surfaceCream,
    borderRadius: Radius.sm,
    borderLeftWidth: 3,
    borderLeftColor: Palette.goldenOrange,
  },
  notesTitle: {
    ...Typography.caption,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  notesText: {
    ...Typography.caption,
    color: Palette.textSecondary,
    marginTop: 2,
  },
  customerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  customerInfo: {
    flex: 1,
  },
  customerName: {
    ...Typography.body,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  customerPhone: {
    ...Typography.caption,
    color: Palette.textSecondary,
    marginTop: 1,
  },
  callButton: {
    backgroundColor: Palette.surfaceCream,
    borderWidth: 1,
    borderColor: Palette.borderLight,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  callButtonText: {
    ...Typography.caption,
    fontWeight: '700',
    color: Palette.primaryRed,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginTop: Spacing.xs,
  },
  itemQty: {
    ...Typography.caption,
    fontWeight: '800',
    color: Palette.primaryRed,
    width: 28,
  },
  itemDetails: {
    flex: 1,
  },
  itemName: {
    ...Typography.body,
    fontSize: 13,
    fontWeight: '600',
    color: Palette.textPrimary,
  },
  itemSubText: {
    ...Typography.caption,
    color: Palette.textMuted,
  },
  itemInstructionText: {
    ...Typography.caption,
    color: Palette.goldenOrange,
    fontStyle: 'italic',
  },
  actionSection: {
    marginTop: Spacing.sm,
  },
  deliveredNotice: {
    paddingVertical: Spacing.md,
    alignItems: 'center',
    backgroundColor: Palette.surfaceCream,
    borderRadius: Radius.md,
  },
  deliveredNoticeText: {
    ...Typography.caption,
    fontWeight: '700',
    color: Palette.statusSuccess,
  },
});
