import React, { useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Alert,
  Image,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '../constants/colors';
import { Palette, Radius, Shadows, Typography, Spacing } from '../theme';
import { Brand } from '../constants/brand';
import { getProductImage } from '../constants/images';
import { CartState, CartItem } from '../domains/cart/cart-types';
import { cartStore } from '../domains/cart/cart-store';
import { DeliveryLandmark } from '../types/delivery';
import { Product } from '../types/catalog';
import { SEEDED_PRODUCTS } from '../domains/catalog/catalog-repository';
import { LandmarkPickerModal } from './LandmarkPickerModal';
import { SavedAddressesModal } from './SavedAddressesModal';
import { deliveryPricingEngine } from '../domains/delivery/delivery-pricing-engine';

export interface CartViewProps {
  cartState: CartState;
  userId?: string;
  onExploreMenu: () => void;
  onClose?: () => void;
  onEditItem: (item: CartItem) => void;
  onProceedToCheckout?: () => void;
  suggestedProducts?: Product[];
  onOpenCustomizer?: (product: Product) => void;
}

/**
 * Transforms raw system blockers into concise, customer-friendly actionable guidance.
 */
export const getBlockerGuidance = (blockers: string[]): string[] => {
  if (!blockers || blockers.length === 0) return [];

  return blockers.map((b) => {
    const lower = b.toLowerCase();
    if (lower.includes('landmark')) {
      return 'Select a delivery location to continue';
    }
    if (lower.includes('address') || lower.includes('room') || lower.includes('hostel')) {
      return 'Enter your room number to continue';
    }
    if (lower.includes('price')) {
      return 'Accept updated menu prices to continue';
    }
    if (lower.includes('reconfigure') || lower.includes('discontinued')) {
      return 'Reconfigure unavailable items to continue';
    }
    return b;
  });
};

export const CartView: React.FC<CartViewProps> = ({
  cartState,
  userId,
  onExploreMenu,
  onClose,
  onEditItem,
  onProceedToCheckout,
  suggestedProducts,
  onOpenCustomizer,
}) => {
  const insets = useSafeAreaInsets();
  const [landmarkPickerVisible, setLandmarkPickerVisible] = useState(false);
  const [savedAddressesVisible, setSavedAddressesVisible] = useState(false);
  const [isThrottled, setIsThrottled] = useState(false);
  const [isSubmittingCheckout, setIsSubmittingCheckout] = useState(false);

  const hasItems = cartState.items.length > 0;
  const isDelivery = cartState.fulfillmentType === 'delivery';

  // Fallback suggested items for empty cart
  const suggestedList =
    suggestedProducts && suggestedProducts.length > 0
      ? suggestedProducts
      : SEEDED_PRODUCTS.slice(0, 3);

  const blockerGuidance = getBlockerGuidance(cartState.checkoutBlockers);

  const handleClearCart = () => {
    Alert.alert(
      'Clear Shopping Cart',
      'Are you sure you want to remove all items from your cart?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear Cart',
          style: 'destructive',
          onPress: () => cartStore.clearCart(),
        },
      ]
    );
  };

  const handleQuantityUpdate = async (itemId: string, newQuantity: number) => {
    if (isThrottled) return;
    setIsThrottled(true);
    try {
      await cartStore.updateQuantity(itemId, newQuantity);
    } finally {
      setTimeout(() => setIsThrottled(false), 200);
    }
  };

  const handleRemoveItem = async (itemId: string) => {
    if (isThrottled) return;
    setIsThrottled(true);
    try {
      await cartStore.removeItem(itemId);
    } finally {
      setTimeout(() => setIsThrottled(false), 200);
    }
  };

  const handleProceedToCheckout = () => {
    if (!cartState.isReadyForCheckout || isSubmittingCheckout) return;
    setIsSubmittingCheckout(true);
    try {
      onProceedToCheckout?.();
    } finally {
      setTimeout(() => setIsSubmittingCheckout(false), 1000);
    }
  };

  return (
    <View style={styles.container}>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: hasItems ? Spacing.xl : Math.max(insets.bottom + 24, 48) },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Navigation / Back to Menu Header (only rendered when cart has items to avoid duplicate CTA in empty state) */}
        {hasItems && (
          <View style={styles.navHeader}>
            <TouchableOpacity
              style={styles.backBtn}
              onPress={onClose || onExploreMenu}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Back to Menu"
              testID="cart-back-to-menu-btn"
            >
              <Text style={styles.backBtnText}>← Back to Menu</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Header Summary */}
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Your Shopping Cart</Text>
          <Text style={styles.headerSubtitle}>
            {cartState.itemCount} item{cartState.itemCount === 1 ? '' : 's'} selected
          </Text>
        </View>

        {/* Storage Error Banner */}
        {cartState.storageError && (
          <View style={styles.staleBanner}>
            <Text style={styles.staleText}>⚠️ Storage Notice: {cartState.storageError}</Text>
          </View>
        )}

        {/* Stale / Availability Warning */}
        {cartState.isStale && cartState.staleReason && (
          <View style={styles.staleBanner}>
            <Text style={styles.staleText}>⚠️ {cartState.staleReason}</Text>
          </View>
        )}

        {/* Price Change Protection Banner */}
        {cartState.priceChangeNotice && (
          <View style={styles.priceChangeBanner}>
            <View style={styles.priceChangeInfo}>
              <Text style={styles.priceChangeTitle}>🔔 Menu Price Update</Text>
              <Text style={styles.priceChangeText}>
                Catalog prices have been updated. Previous subtotal: ₦
                {cartState.priceChangeNotice.previousSubtotal.toLocaleString()}, New subtotal: ₦
                {cartState.priceChangeNotice.newSubtotal.toLocaleString()} (
                {cartState.priceChangeNotice.difference > 0 ? '+' : ''}₦
                {cartState.priceChangeNotice.difference.toLocaleString()}).
              </Text>
            </View>
            <TouchableOpacity
              style={styles.acceptPriceBtn}
              onPress={() => cartStore.acceptPriceAdjustment()}
              activeOpacity={0.8}
            >
              <Text style={styles.acceptPriceBtnText}>Accept & Update</Text>
            </TouchableOpacity>
          </View>
        )}

        {!hasItems ? (
          /* Empty Cart State */
          <View style={styles.emptyContainer} testID="cart-empty-state">
            <View style={styles.emptyIconCircle}>
              <Text style={styles.emptyIcon}>🛒</Text>
            </View>
            <Text style={styles.emptyTitle}>Your Cart is Empty</Text>
            <Text style={styles.emptySubtitle}>
              Hand-tossed pizzas proofed daily, thick shakes & soft-serve ice cream baked fresh at King Jaja stand.
            </Text>
            <TouchableOpacity
              style={styles.exploreBtn}
              onPress={onExploreMenu || onClose}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Back to Menu"
              testID="empty-cart-explore-btn"
            >
              <Text style={styles.exploreBtnText}>Explore Full Menu 🍕</Text>
            </TouchableOpacity>

            {/* CAMPUS POPULAR SUGGESTIONS SHELF */}
            {suggestedList.length > 0 && (
              <View style={styles.suggestionsContainer} testID="empty-cart-suggestions">
                <View style={styles.suggestionsHeaderRow}>
                  <Text style={styles.suggestionsTitle}>Popular on Campus 🔥</Text>
                  <Text style={styles.suggestionsSubtitle}>Quick additions to get started</Text>
                </View>

                <View style={styles.suggestionsGrid}>
                  {suggestedList.map((prod) => (
                    <TouchableOpacity
                      key={prod.id}
                      style={styles.suggestionCard}
                      onPress={() => (onOpenCustomizer ? onOpenCustomizer(prod) : onExploreMenu())}
                      activeOpacity={0.85}
                      testID={`suggested-product-${prod.id}`}
                    >
                      <Image
                        source={getProductImage(prod)}
                        style={styles.suggestionThumb}
                        resizeMode="cover"
                      />
                      <View style={styles.suggestionBody}>
                        <Text style={styles.suggestionName} numberOfLines={1}>
                          {prod.name}
                        </Text>
                        <Text style={styles.suggestionPrice}>
                          ₦{prod.basePrice.toLocaleString()}
                        </Text>
                      </View>
                      <View style={styles.suggestionAddBtn}>
                        <Text style={styles.suggestionAddBtnText}>+ Add</Text>
                      </View>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            )}
          </View>
        ) : (
          /* Active Cart State with Food-First Sequence */
          <>
            {/* 1. YOUR ORDER — FOOD ITEMS */}
            <View style={styles.card} testID="cart-items-card">
              <View style={styles.cartItemsHeader}>
                <Text style={styles.cardTitle}>1. Your Order</Text>
                <TouchableOpacity
                  onPress={handleClearCart}
                  accessibilityRole="button"
                  accessibilityLabel="Clear all items from cart"
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Text style={styles.clearBtnText}>Clear All</Text>
                </TouchableOpacity>
              </View>

              {cartState.items.map((item) => (
                <View key={item.id} style={styles.cartItemRow} testID={`cart-item-${item.id}`}>
                  <View style={styles.itemThumbContainer}>
                    <Image
                      source={getProductImage(item.productName)}
                      style={styles.itemThumb}
                      resizeMode="cover"
                    />
                  </View>
                  <View style={styles.itemMainInfo}>
                    {/* Header Row: Title & Size on left, Price on right */}
                    <View style={styles.itemHeaderRow}>
                      <View style={styles.itemNameBlock}>
                        <Text style={styles.itemTitle} numberOfLines={2}>
                          {item.productName}
                        </Text>
                        {item.sizeName && (
                          <View style={styles.sizePill}>
                            <Text style={styles.sizePillText}>{item.sizeName}</Text>
                          </View>
                        )}
                      </View>

                      <View style={styles.itemPriceColumn}>
                        <Text style={styles.itemPriceTotal}>
                          ₦{item.lineTotal.toLocaleString()}
                        </Text>
                        {item.quantity > 1 && (
                          <Text style={styles.itemPriceUnit}>
                            ₦{item.unitPrice.toLocaleString()} ea
                          </Text>
                        )}
                      </View>
                    </View>

                    {/* Invalid / Unavailable warning */}
                    {(item.isUnavailable || item.hasInvalidConfiguration) && (
                      <View style={styles.itemErrorBadge}>
                        <Text style={styles.itemErrorText}>
                          ⚠️ {item.validationError || 'Unavailable / Needs Reconfiguration'}
                        </Text>
                      </View>
                    )}

                    {/* Half & Half Breakdown */}
                    {item.halfSecondaryFlavor && (
                      <View style={styles.halfAndHalfTagContainer}>
                        <Text style={styles.halfAndHalfTagText}>
                          🍕 Half & Half: {item.productName} + {item.halfSecondaryFlavor}
                        </Text>
                      </View>
                    )}

                    {/* Flavors */}
                    {item.flavors && item.flavors.length > 0 && (
                      <Text style={styles.customizationTag}>
                        🍨 Flavors: {item.flavors.join(', ')}
                      </Text>
                    )}

                    {/* Toppings */}
                    {item.customizations
                      .filter((c) => !c.optionId.includes('half-and-half'))
                      .map((c, i) => (
                        <Text key={i} style={styles.customizationTag}>
                          + {c.optionName} (₦{c.price.toLocaleString()})
                        </Text>
                      ))}

                    {/* Special Instructions */}
                    {item.specialInstructions && (
                      <Text style={styles.instructionsText}>
                        {`📝 "${item.specialInstructions}"`}
                      </Text>
                    )}

                    {/* Stepper & Actions */}
                    <View style={styles.itemActionsRow}>
                      <View style={styles.stepper}>
                        <TouchableOpacity
                          style={styles.stepperBtn}
                          onPress={() => handleQuantityUpdate(item.id, item.quantity - 1)}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                          accessibilityLabel="Decrease quantity"
                          testID={`qty-minus-${item.id}`}
                        >
                          <Text style={styles.stepperBtnText}>−</Text>
                        </TouchableOpacity>
                        <Text style={styles.stepperQty} testID={`qty-value-${item.id}`}>
                          {item.quantity}
                        </Text>
                        <TouchableOpacity
                          style={styles.stepperBtn}
                          onPress={() => handleQuantityUpdate(item.id, item.quantity + 1)}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                          accessibilityLabel="Increase quantity"
                          testID={`qty-plus-${item.id}`}
                        >
                          <Text style={styles.stepperBtnText}>+</Text>
                        </TouchableOpacity>
                      </View>

                      <View style={styles.itemActionButtons}>
                        <TouchableOpacity
                          style={styles.editBtn}
                          onPress={() => onEditItem(item)}
                          activeOpacity={0.8}
                          hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                          accessibilityRole="button"
                          accessibilityLabel={`Edit ${item.productName}`}
                          testID={`edit-item-${item.id}`}
                        >
                          <Text style={styles.editBtnText}>Edit ⚙️</Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          style={styles.deleteBtn}
                          onPress={() => handleRemoveItem(item.id)}
                          activeOpacity={0.8}
                          hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                          accessibilityRole="button"
                          accessibilityLabel={`Remove ${item.productName}`}
                          testID={`remove-item-${item.id}`}
                        >
                          <Text style={styles.deleteBtnText}>Remove 🗑️</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  </View>
                </View>
              ))}
            </View>

            {/* 2. FULFILMENT — DELIVERY OR PICKUP */}
            <View style={styles.card} testID="cart-fulfillment-card">
              <Text style={styles.cardTitle}>2. Fulfilment Method</Text>
              <View style={styles.segmentedRow}>
                <TouchableOpacity
                  style={[styles.segmentBtn, isDelivery && styles.segmentBtnActive]}
                  onPress={() => cartStore.setFulfillmentType('delivery')}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="Campus Delivery fulfillment"
                  testID="cart-fulfillment-delivery-btn"
                >
                  <Text style={[styles.segmentText, isDelivery && styles.segmentTextActive]}>
                    🛵 Campus Delivery
                  </Text>
                  <Text style={[styles.segmentBadge, isDelivery && styles.segmentBadgeActive]}>
                    {cartState.deliveryFee > 0
                      ? `₦${cartState.deliveryFee.toLocaleString()}`
                      : 'Flat ₦500'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.segmentBtn, !isDelivery && styles.segmentBtnActive]}
                  onPress={() => cartStore.setFulfillmentType('pickup')}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="King Jaja Pickup fulfillment"
                  testID="cart-fulfillment-pickup-btn"
                >
                  <Text style={[styles.segmentText, !isDelivery && styles.segmentTextActive]}>
                    🏬 King Jaja Pickup
                  </Text>
                  <Text style={[styles.segmentBadge, !isDelivery && styles.segmentBadgeActive]}>
                    FREE
                  </Text>
                </TouchableOpacity>
              </View>

              {isDelivery ? (
                <View style={styles.deliveryDetailsSection}>
                  <Text style={styles.fieldLabel}>Delivery Landmark:</Text>
                  <TouchableOpacity
                    style={[
                      styles.landmarkSelectorBtn,
                      !cartState.selectedLandmark && styles.inputWarningBorder,
                    ]}
                    onPress={() => setLandmarkPickerVisible(true)}
                    activeOpacity={0.8}
                    testID="cart-landmark-selector-btn"
                  >
                    <View style={styles.landmarkBtnTextContainer}>
                      <Text style={styles.selectedLandmarkName}>
                        📍 {cartState.selectedLandmark ? cartState.selectedLandmark.name : 'Select Delivery Landmark'}
                      </Text>
                      <Text style={styles.selectedLandmarkFee}>
                        ₦{cartState.deliveryFee.toLocaleString()} (est.)
                      </Text>
                    </View>
                    <Text style={styles.changeTag}>Change ▾</Text>
                  </TouchableOpacity>

                  {!cartState.selectedLandmark && (
                    <Text style={styles.fieldErrorHint}>
                      ⚠️ Please select a UNILAG delivery landmark
                    </Text>
                  )}

                  <TouchableOpacity
                    style={styles.savedAddressesTriggerBtn}
                    onPress={() => setSavedAddressesVisible(true)}
                    activeOpacity={0.8}
                    testID="cart-saved-addresses-btn"
                  >
                    <Text style={styles.savedAddressesTriggerText}>
                      🏷️ Choose from Saved Addresses
                    </Text>
                  </TouchableOpacity>

                  <Text style={[styles.fieldLabel, { marginTop: 12 }]}>Room / Detailed Address:</Text>
                  <TextInput
                    style={[
                      styles.textInput,
                      !cartState.deliveryAddress.trim() && styles.inputWarningBorder,
                    ]}
                    placeholder="e.g. King Jaja Hall, Block A, Room 14"
                    placeholderTextColor={Colors.textSecondary}
                    selectionColor={Colors.primaryRed}
                    value={cartState.deliveryAddress}
                    onChangeText={(val) => cartStore.setDeliveryDetails(val, cartState.deliveryNotes)}
                    testID="cart-delivery-address-input"
                  />
                  {!cartState.deliveryAddress.trim() && (
                    <Text style={styles.fieldErrorHint}>
                      ⚠️ Room number or hostel block is required for delivery
                    </Text>
                  )}

                  <Text style={[styles.fieldLabel, { marginTop: 10 }]}>Delivery Instructions (Optional):</Text>
                  <TextInput
                    style={styles.textInput}
                    placeholder="e.g. Call when outside the hall gate"
                    placeholderTextColor={Colors.textSecondary}
                    selectionColor={Colors.primaryRed}
                    value={cartState.deliveryNotes}
                    onChangeText={(val) => cartStore.setDeliveryDetails(cartState.deliveryAddress, val)}
                    testID="cart-delivery-notes-input"
                  />
                </View>
              ) : (
                <View style={styles.pickupNotice} testID="cart-pickup-notice">
                  <Text style={styles.pickupNoticeTitle}>🏬 Free Pickup at AY Pizza Stand</Text>
                  <Text style={styles.pickupNoticeBody}>
                    Pick up directly from the kitchen opposite King Jaja Hall ({Brand.location.address}). Ready in ~15 mins. Delivery fee is strictly ₦0.
                  </Text>
                  <View style={styles.pickupBadgeRow}>
                    <View style={styles.pickupPill}>
                      <Text style={styles.pickupPillText}>⚡ Free Pickup (₦0)</Text>
                    </View>
                    <View style={styles.pickupPill}>
                      <Text style={styles.pickupPillText}>⏱️ Ready in ~15 mins</Text>
                    </View>
                  </View>
                </View>
              )}
            </View>

            {/* 3. COST BREAKDOWN */}
            <View style={styles.card} testID="cart-cost-card">
              <Text style={styles.cardTitle}>3. Cost Breakdown</Text>

              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Items Subtotal (est.):</Text>
                <Text style={styles.summaryValue}>₦{cartState.subtotal.toLocaleString()}</Text>
              </View>

              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>
                  {isDelivery ? 'Delivery Fee (est.):' : 'Pickup Fee:'}
                </Text>
                <Text
                  style={[
                    styles.summaryValue,
                    cartState.deliveryFee === 0 && styles.summaryFreeValue,
                  ]}
                >
                  {cartState.deliveryFee > 0
                    ? `₦${cartState.deliveryFee.toLocaleString()}`
                    : 'FREE'}
                </Text>
              </View>

              {cartState.discountAmount > 0 && (
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>Discount / Promotion:</Text>
                  <Text style={styles.summaryDiscountValue}>
                    -₦{cartState.discountAmount.toLocaleString()}
                  </Text>
                </View>
              )}

              <View style={[styles.summaryRow, styles.summaryRowTotal]}>
                <Text style={styles.summaryTotalLabel}>Estimated Order Total:</Text>
                <Text style={styles.summaryTotalValue}>
                  ₦{cartState.estimatedTotal.toLocaleString()}
                </Text>
              </View>

              {/* Campus Quality Notice */}
              <View style={styles.provisionalDisclaimer}>
                <Text style={styles.disclaimerTitle}>ℹ️ Freshly Baked on Campus</Text>
                <Text style={styles.disclaimerText}>
                  Every pizza is hand-stretched and baked hot opposite King Jaja Hall. Campus delivery fee is applied based on your selected UNILAG landmark. Order totals are verified server-side at checkout.
                </Text>
              </View>

              {/* Checkout Readiness Status Card */}
              <View
                style={cartState.isReadyForCheckout ? styles.readyCard : styles.blockerCard}
                testID="cart-readiness-card"
              >
                <Text style={cartState.isReadyForCheckout ? styles.readyTitle : styles.blockerTitle}>
                  {cartState.isReadyForCheckout ? '✅ Ready for Checkout' : '⚠️ Checkout Requirements'}
                </Text>
                {cartState.isReadyForCheckout ? (
                  <Text style={styles.readyText}>
                    All items and fulfillment details are verified. Ready to proceed to payment.
                  </Text>
                ) : (
                  <View style={styles.blockersList}>
                    {cartState.checkoutBlockers.map((b, idx) => (
                      <Text key={idx} style={styles.blockerItem}>• {b}</Text>
                    ))}
                  </View>
                )}
              </View>
            </View>
          </>
        )}
      </ScrollView>

      {/* 4. PERSISTENT CHECKOUT ACTION FOOTER */}
      {hasItems && (
        <View
          style={[
            styles.persistentFooter,
            { paddingBottom: Math.max(insets.bottom, 12) },
          ]}
          testID="cart-persistent-footer"
        >
          {/* Actionable Blocker Guidance */}
          {!cartState.isReadyForCheckout && blockerGuidance.length > 0 && (
            <View style={styles.footerBlockerCard} testID="checkout-blocker-guidance">
              <View style={styles.footerBlockerHeader}>
                <Text style={styles.footerBlockerIcon}>⚠️</Text>
                <Text style={styles.footerBlockerTitle}>
                  {blockerGuidance.length === 1
                    ? 'Required before checkout:'
                    : `${blockerGuidance.length} steps required before checkout:`}
                </Text>
              </View>
              <View style={styles.footerBlockerList}>
                {blockerGuidance.map((guide, idx) => (
                  <Text key={idx} style={styles.footerBlockerItem}>
                    • {guide}
                  </Text>
                ))}
              </View>
            </View>
          )}

          {/* Persistent CTA Button */}
          <TouchableOpacity
            style={[
              styles.checkoutBtn,
              !cartState.isReadyForCheckout && styles.checkoutBtnDisabled,
            ]}
            onPress={handleProceedToCheckout}
            activeOpacity={cartState.isReadyForCheckout ? 0.8 : 1}
            disabled={!cartState.isReadyForCheckout || isSubmittingCheckout}
            accessibilityRole="button"
            accessibilityState={{ disabled: !cartState.isReadyForCheckout }}
            accessibilityLabel={
              cartState.isReadyForCheckout
                ? `Proceed to Checkout, total ₦${cartState.estimatedTotal.toLocaleString()}`
                : `Checkout disabled. ${blockerGuidance.join(', ')}`
            }
            testID="cart-checkout-cta"
          >
            <Text
              style={[
                styles.checkoutBtnText,
                !cartState.isReadyForCheckout && styles.checkoutBtnTextDisabled,
              ]}
            >
              {cartState.isReadyForCheckout
                ? `Proceed to Checkout (₦${cartState.estimatedTotal.toLocaleString()}) 🛍️`
                : `Complete Details to Checkout • ₦${cartState.estimatedTotal.toLocaleString()}`}
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Landmark Selector Modal */}
      <LandmarkPickerModal
        visible={landmarkPickerVisible}
        selectedLandmark={cartState.selectedLandmark}
        onSelectLandmark={(landmark: DeliveryLandmark) => cartStore.setLandmark(landmark)}
        onClose={() => setLandmarkPickerVisible(false)}
      />

      {/* Saved Addresses Modal */}
      <SavedAddressesModal
        visible={savedAddressesVisible}
        userId={userId}
        onClose={() => setSavedAddressesVisible(false)}
        onSelectAddress={(addr) => {
          const lm = deliveryPricingEngine.findLandmark(addr.landmarkId);
          if (lm) {
            cartStore.setLandmark(lm);
          }
          cartStore.setDeliveryDetails(addr.detailedAddress, addr.deliveryNotes || '');
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Palette.canvasCream,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    padding: Spacing.lg,
  },
  navHeader: {
    marginBottom: Spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.xs,
    paddingRight: Spacing.md,
    minHeight: 44,
  },
  backBtnText: {
    ...Typography.body,
    fontSize: 14,
    fontWeight: '700',
    color: Palette.chocolateBrown,
  },
  header: {
    marginBottom: Spacing.lg,
  },
  headerTitle: {
    ...Typography.pageTitle,
    fontSize: 24,
    fontWeight: '900',
    color: Palette.brandCharcoal,
  },
  headerSubtitle: {
    fontSize: 13,
    color: Palette.textSecondary,
    marginTop: 2,
    fontWeight: '500',
  },
  staleBanner: {
    backgroundColor: Palette.statusDangerBg,
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderLeftWidth: 4,
    borderLeftColor: Palette.statusDanger,
    marginBottom: Spacing.lg,
  },
  staleText: {
    fontSize: 12,
    color: Palette.statusDanger,
    fontWeight: '700',
  },
  priceChangeBanner: {
    backgroundColor: Palette.surfaceCream,
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Palette.goldenOrange,
    marginBottom: Spacing.lg,
    ...Shadows.subtle,
  },
  priceChangeInfo: {
    marginBottom: 8,
  },
  priceChangeTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: Palette.brandCharcoal,
    marginBottom: 4,
  },
  priceChangeText: {
    fontSize: 12,
    color: Palette.brandCharcoal,
    lineHeight: 18,
  },
  acceptPriceBtn: {
    backgroundColor: Palette.primaryRed,
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: Radius.button,
    alignSelf: 'flex-start',
    ...Shadows.subtle,
  },
  acceptPriceBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },

  // EMPTY CART SCREEN
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
    paddingHorizontal: Spacing.lg,
  },
  emptyIconCircle: {
    width: 88,
    height: 88,
    borderRadius: Radius.pill,
    backgroundColor: Palette.surfaceCream,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: Palette.borderGold,
    marginBottom: Spacing.lg,
    ...Shadows.subtle,
  },
  emptyIcon: {
    fontSize: 42,
  },
  emptyTitle: {
    ...Typography.pageTitle,
    fontSize: 22,
    fontWeight: '900',
    color: Palette.brandCharcoal,
    marginBottom: 6,
  },
  emptySubtitle: {
    ...Typography.body,
    fontSize: 13,
    color: Palette.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: Spacing.xl,
    maxWidth: 310,
  },
  exploreBtn: {
    backgroundColor: Palette.primaryRed,
    paddingHorizontal: 28,
    paddingVertical: 14,
    borderRadius: Radius.md,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    ...Shadows.elevated,
    marginBottom: Spacing.xxxl,
  },
  exploreBtnText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#ffffff',
    letterSpacing: 0.3,
  },
  suggestionsContainer: {
    width: '100%',
    backgroundColor: Palette.cardWhite,
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    borderWidth: 1,
    borderColor: Palette.borderLight,
    ...Shadows.subtle,
  },
  suggestionsHeaderRow: {
    marginBottom: Spacing.md,
  },
  suggestionsTitle: {
    fontSize: 16,
    fontWeight: '900',
    color: Palette.brandCharcoal,
  },
  suggestionsSubtitle: {
    fontSize: 11,
    color: Palette.textMuted,
    marginTop: 2,
    fontWeight: '500',
  },
  suggestionsGrid: {
    gap: 10,
  },
  suggestionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.surfaceCream,
    borderRadius: Radius.md,
    padding: Spacing.sm,
    borderWidth: 1,
    borderColor: Palette.borderLight,
  },
  suggestionThumb: {
    width: 52,
    height: 52,
    borderRadius: Radius.sm,
    marginRight: 10,
  },
  suggestionBody: {
    flex: 1,
    minWidth: 0,
    marginRight: 8,
  },
  suggestionName: {
    fontSize: 13,
    fontWeight: '800',
    color: Palette.brandCharcoal,
  },
  suggestionPrice: {
    fontSize: 13,
    fontWeight: '900',
    color: Palette.primaryRed,
    marginTop: 2,
  },
  suggestionAddBtn: {
    backgroundColor: Palette.goldenOrange,
    paddingHorizontal: 14,
    paddingVertical: 8,
    minHeight: 36,
    borderRadius: Radius.button,
    justifyContent: 'center',
    alignItems: 'center',
  },
  suggestionAddBtnText: {
    fontSize: 12,
    fontWeight: '900',
    color: Palette.brandCharcoal,
  },

  // ACTIVE CART CARDS
  card: {
    backgroundColor: Palette.cardWhite,
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    marginBottom: Spacing.lg,
    borderWidth: 1,
    borderColor: Palette.borderLight,
    ...Shadows.subtle,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: Palette.brandCharcoal,
    marginBottom: Spacing.md,
  },
  cartItemsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.xs,
  },
  clearBtnText: {
    fontSize: 12,
    color: Palette.primaryRed,
    fontWeight: '800',
  },

  // CART ITEM ROWS (Anti-Collision 360dp Layout)
  cartItemRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Palette.borderLight,
  },
  itemThumbContainer: {
    width: 60,
    height: 60,
    borderRadius: Radius.md,
    overflow: 'hidden',
    backgroundColor: Palette.surfaceCream,
    marginRight: 12,
    borderWidth: 1,
    borderColor: Palette.borderLight,
    flexShrink: 0,
  },
  itemThumb: {
    width: '100%',
    height: '100%',
  },
  itemMainInfo: {
    flex: 1,
    minWidth: 0,
  },
  itemHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    minHeight: 28,
  },
  itemNameBlock: {
    flex: 1,
    alignItems: 'flex-start',
    marginRight: 8,
  },
  itemTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: Palette.brandCharcoal,
    lineHeight: 19,
  },
  sizePill: {
    backgroundColor: '#FFF1EF',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: Radius.xs,
    borderWidth: 1,
    borderColor: Palette.borderBrandRed,
    marginTop: 4,
    alignSelf: 'flex-start',
  },
  sizePillText: {
    fontSize: 10,
    fontWeight: '800',
    color: Palette.primaryRed,
  },
  itemPriceColumn: {
    alignItems: 'flex-end',
    justifyContent: 'flex-start',
    flexShrink: 0,
    paddingLeft: 4,
    minWidth: 64,
  },
  itemPriceTotal: {
    fontSize: 15,
    fontWeight: '900',
    color: Palette.primaryRed,
    textAlign: 'right',
  },
  itemPriceUnit: {
    fontSize: 11,
    color: Palette.textMuted,
    marginTop: 1,
    textAlign: 'right',
  },
  itemErrorBadge: {
    backgroundColor: Palette.statusDangerBg,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.xs,
    marginTop: 4,
  },
  itemErrorText: {
    fontSize: 11,
    color: Palette.statusDanger,
    fontWeight: '700',
  },
  halfAndHalfTagContainer: {
    backgroundColor: '#FFF8EC',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.xs,
    borderWidth: 1,
    borderColor: Palette.borderGold,
    marginTop: 4,
    alignSelf: 'flex-start',
  },
  halfAndHalfTagText: {
    fontSize: 11,
    color: Palette.brandCharcoal,
    fontWeight: '700',
  },
  customizationTag: {
    fontSize: 11,
    color: Palette.textSecondary,
    marginTop: 3,
    lineHeight: 16,
  },
  instructionsText: {
    fontSize: 11,
    fontStyle: 'italic',
    color: Palette.textMuted,
    marginTop: 3,
    lineHeight: 16,
  },
  itemActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    marginTop: 10,
    rowGap: 8,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.surfaceCream,
    borderRadius: Radius.pill,
    borderWidth: 1,
    borderColor: Palette.borderLight,
    height: 36,
  },
  stepperBtn: {
    width: 36,
    height: 36,
    justifyContent: 'center',
    alignItems: 'center',
  },
  stepperBtnText: {
    fontSize: 16,
    fontWeight: '800',
    color: Palette.brandCharcoal,
    lineHeight: 18,
  },
  stepperQty: {
    paddingHorizontal: 10,
    fontSize: 14,
    fontWeight: '900',
    color: Palette.brandCharcoal,
  },
  itemActionButtons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  editBtn: {
    backgroundColor: Palette.surfaceCream,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: Radius.button,
    borderWidth: 1,
    borderColor: Palette.borderLight,
    minHeight: 36,
    justifyContent: 'center',
    alignItems: 'center',
  },
  editBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: Palette.brandCharcoal,
  },
  deleteBtn: {
    backgroundColor: Palette.statusDangerBg,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: Radius.button,
    minHeight: 36,
    justifyContent: 'center',
    alignItems: 'center',
  },
  deleteBtnText: {
    fontSize: 11,
    fontWeight: '800',
    color: Palette.statusDanger,
  },

  // FULFILLMENT SECTION
  segmentedRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: Spacing.md,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 8,
    minHeight: 48,
    borderRadius: Radius.button,
    backgroundColor: Palette.surfaceCream,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Palette.borderLight,
  },
  segmentBtnActive: {
    backgroundColor: Palette.primaryRed,
    borderColor: Palette.primaryRed,
    ...Shadows.subtle,
  },
  segmentText: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.brandCharcoal,
  },
  segmentTextActive: {
    color: '#ffffff',
    fontWeight: '800',
  },
  segmentBadge: {
    fontSize: 10,
    color: Palette.textMuted,
    fontWeight: '700',
    marginTop: 2,
  },
  segmentBadgeActive: {
    color: '#FFE2DE',
    fontWeight: '800',
  },
  deliveryDetailsSection: {
    marginTop: 6,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: Palette.brandCharcoal,
    marginBottom: 6,
  },
  landmarkSelectorBtn: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: Palette.surfaceCream,
    padding: Spacing.md,
    minHeight: 48,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Palette.borderLight,
  },
  inputWarningBorder: {
    borderColor: Palette.goldenOrange,
    borderWidth: 1.5,
  },
  fieldErrorHint: {
    fontSize: 11,
    color: Palette.statusDanger,
    fontWeight: '600',
    marginTop: 4,
    marginBottom: 4,
  },
  landmarkBtnTextContainer: {
    flex: 1,
  },
  selectedLandmarkName: {
    fontSize: 13,
    fontWeight: '700',
    color: Palette.brandCharcoal,
  },
  selectedLandmarkFee: {
    fontSize: 11,
    color: Palette.primaryRed,
    fontWeight: '700',
    marginTop: 2,
  },
  changeTag: {
    fontSize: 12,
    fontWeight: '800',
    color: Palette.primaryRed,
  },
  savedAddressesTriggerBtn: {
    marginTop: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
    minHeight: 44,
    backgroundColor: Palette.cardWhite,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Palette.borderLight,
    alignSelf: 'flex-start',
    justifyContent: 'center',
  },
  savedAddressesTriggerText: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.chocolateBrown,
  },
  textInput: {
    backgroundColor: Palette.cardWhite,
    borderRadius: Radius.md,
    padding: 12,
    minHeight: 44,
    color: Palette.brandCharcoal,
    fontSize: 13,
    borderWidth: 1,
    borderColor: Palette.borderLight,
  },
  pickupNotice: {
    backgroundColor: Palette.surfaceCream,
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Palette.borderLight,
  },
  pickupNoticeTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: Palette.brandCharcoal,
    marginBottom: 4,
  },
  pickupNoticeBody: {
    fontSize: 12,
    color: Palette.textSecondary,
    lineHeight: 18,
  },
  pickupBadgeRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
    flexWrap: 'wrap',
  },
  pickupPill: {
    backgroundColor: '#EBF7EE',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.pill,
    borderWidth: 1,
    borderColor: 'rgba(40, 122, 75, 0.25)',
  },
  pickupPillText: {
    fontSize: 11,
    fontWeight: '800',
    color: Palette.statusSuccess,
  },

  // COST BREAKDOWN
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.sm,
  },
  summaryLabel: {
    fontSize: 13,
    color: Palette.textSecondary,
  },
  summaryValue: {
    fontSize: 13,
    fontWeight: '700',
    color: Palette.brandCharcoal,
  },
  summaryFreeValue: {
    color: Palette.statusSuccess,
    fontWeight: '800',
  },
  summaryDiscountValue: {
    fontSize: 13,
    fontWeight: '800',
    color: Palette.statusSuccess,
  },
  summaryRowTotal: {
    borderTopWidth: 1,
    borderTopColor: Palette.borderLight,
    paddingTop: Spacing.md,
    marginTop: Spacing.xs,
  },
  summaryTotalLabel: {
    fontSize: 16,
    fontWeight: '800',
    color: Palette.brandCharcoal,
  },
  summaryTotalValue: {
    fontSize: 22,
    fontWeight: '900',
    color: Palette.primaryRed,
  },
  provisionalDisclaimer: {
    backgroundColor: Palette.surfaceCream,
    padding: Spacing.md,
    borderRadius: Radius.md,
    marginTop: Spacing.md,
  },
  disclaimerTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: Palette.brandCharcoal,
    marginBottom: 2,
  },
  disclaimerText: {
    fontSize: 11,
    color: Palette.textSecondary,
    lineHeight: 16,
  },
  readyCard: {
    backgroundColor: Palette.statusSuccessBg,
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: 'rgba(40, 122, 75, 0.25)',
    marginTop: Spacing.md,
  },
  readyTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: Palette.statusSuccess,
    marginBottom: 2,
  },
  readyText: {
    fontSize: 11,
    color: Palette.statusSuccess,
  },
  blockerCard: {
    backgroundColor: Palette.statusDangerBg,
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Palette.borderBrandRed,
    marginTop: Spacing.md,
  },
  blockerTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: Palette.statusDanger,
    marginBottom: 4,
  },
  blockersList: {
    gap: 3,
  },
  blockerItem: {
    fontSize: 11,
    color: Palette.statusDanger,
    fontWeight: '600',
  },

  // PERSISTENT CHECKOUT ACTION FOOTER
  persistentFooter: {
    backgroundColor: Palette.cardWhite,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: Palette.borderLight,
    ...Shadows.elevated,
  },
  footerBlockerCard: {
    backgroundColor: '#FFF4EE',
    borderWidth: 1,
    borderColor: Palette.borderBrandRed,
    borderRadius: Radius.md,
    padding: 10,
    marginBottom: 10,
  },
  footerBlockerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  footerBlockerIcon: {
    fontSize: 13,
  },
  footerBlockerTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: Palette.brandCharcoal,
  },
  footerBlockerList: {
    gap: 2,
    paddingLeft: 4,
  },
  footerBlockerItem: {
    fontSize: 11,
    color: Palette.brandCharcoal,
    fontWeight: '600',
  },
  checkoutBtn: {
    backgroundColor: Palette.primaryRed,
    paddingVertical: 14,
    borderRadius: Radius.md,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    ...Shadows.elevated,
  },
  checkoutBtnDisabled: {
    backgroundColor: Palette.borderMedium,
    elevation: 0,
    shadowOpacity: 0,
  },
  checkoutBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  checkoutBtnTextDisabled: {
    color: Palette.brandCharcoal,
    opacity: 0.7,
  },
});
