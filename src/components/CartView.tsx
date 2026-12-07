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
import { Palette, Radius, Shadows, Typography, Spacing, FontFamilies } from '../theme';
import { Brand } from '../constants/brand';
import { getProductImage } from '../constants/images';
import { CartState, CartItem } from '../domains/cart/cart-types';
import { cartStore } from '../domains/cart/cart-store';
import { DeliveryLandmark } from '../types/delivery';
import { Product } from '../types/catalog';
import { SEEDED_PRODUCTS, HALF_AND_HALF_OPTION_ID } from '../domains/catalog/catalog-repository';
import { LandmarkPickerModal } from './LandmarkPickerModal';
import { SavedAddressesModal } from './SavedAddressesModal';
import { deliveryPricingEngine } from '../domains/delivery/delivery-pricing-engine';
import { AYIcon, AYStatusBanner } from './ui';
import { HalfHalfSplitPreview } from './common/HalfHalfSplitPreview';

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
              hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
              accessibilityRole="button"
              accessibilityLabel="Back to Menu"
              testID="cart-back-to-menu-btn"
            >
              <View style={styles.backIconBox}>
                <AYIcon name="arrow_back" size={18} color={Palette.chocolateBrown} />
              </View>
              <Text style={styles.backBtnText}>Back to Menu</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Header Summary */}
        <View style={styles.header}>
          <Text style={styles.headerEyebrow}>AY PIZZA BAG</Text>
          <Text style={styles.headerTitle}>Your Cart</Text>
          <Text style={styles.headerSubtitle}>
            {cartState.itemCount} item{cartState.itemCount === 1 ? '' : 's'} selected
          </Text>
        </View>

        {/* Storage Error Banner */}
        {cartState.storageError && (
          <View style={styles.bannerWrapper}>
            <AYStatusBanner
              variant="error"
              title="Storage Notice"
              message={cartState.storageError}
            />
          </View>
        )}

        {/* Stale / Availability Warning */}
        {cartState.isStale && cartState.staleReason && (
          <View style={styles.bannerWrapper}>
            <AYStatusBanner
              variant="error"
              title="Catalog Sync Notice"
              message={cartState.staleReason}
            />
          </View>
        )}

        {/* Price Change Protection Banner */}
        {cartState.priceChangeNotice && (
          <View style={styles.priceChangeBanner}>
            <View style={styles.priceChangeInfo}>
              <View style={styles.inlineTitleRow}>
                <AYIcon name="notifications" size={16} color={Palette.tertiaryText} />
                <Text style={styles.priceChangeTitle}>Menu Price Update</Text>
              </View>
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
              accessibilityRole="button"
              accessibilityLabel="Accept and update menu prices"
            >
              <Text style={styles.acceptPriceBtnText}>Accept & Update</Text>
            </TouchableOpacity>
          </View>
        )}

        {!hasItems ? (
          /* Empty Cart State */
          <View style={styles.emptyContainer} testID="cart-empty-state">
            <View style={styles.emptyCard}>
              <View style={styles.emptyIconCircle}>
                <AYIcon name="shopping_bag" size={30} color={Palette.primaryRed} />
              </View>
              <Text style={styles.emptyTitle}>Your Cart is Empty</Text>
              <Text style={styles.emptySubtitle}>
                Hand-tossed pizzas proofed daily, thick shakes & soft-serve ice cream baked fresh at King Jaja stand.
              </Text>
              <TouchableOpacity
                style={styles.exploreBtn}
                onPress={onExploreMenu || onClose}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel="Back to Menu"
                testID="empty-cart-explore-btn"
              >
                <AYIcon name="restaurant_menu" size={18} color="#FFFFFF" />
                <Text style={styles.exploreBtnText}>Explore Full Menu</Text>
              </TouchableOpacity>
            </View>

            {/* CAMPUS POPULAR SUGGESTIONS SHELF */}
            {suggestedList.length > 0 && (
              <View style={styles.suggestionsContainer} testID="empty-cart-suggestions">
                <View style={styles.suggestionsHeaderRow}>
                  <View style={styles.inlineTitleRow}>
                    <AYIcon name="local_pizza" size={17} color={Palette.primaryRed} />
                    <Text style={styles.suggestionsTitle}>Popular on Campus</Text>
                  </View>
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
                        <Text style={styles.suggestionName} numberOfLines={2}>
                          {prod.name}
                        </Text>
                        <Text style={styles.suggestionPrice}>
                          ₦{prod.basePrice.toLocaleString()}
                        </Text>
                      </View>
                      <View style={styles.suggestionAddBtn}>
                        <AYIcon name="add" size={14} color={Palette.chocolateBrown} />
                        <Text style={styles.suggestionAddBtnText}>Add</Text>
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
                  style={styles.clearBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Clear all items from cart"
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Text style={styles.clearBtnText}>Clear All</Text>
                </TouchableOpacity>
              </View>

              {cartState.items.map((item, idx) => (
                <View
                  key={item.id}
                  style={[
                    styles.cartItemRow,
                    idx === cartState.items.length - 1 && styles.cartItemRowLast,
                  ]}
                  testID={`cart-item-${item.id}`}
                >
                  {item.halfSecondaryFlavor ? (
                    <HalfHalfSplitPreview
                      primaryName={item.productName}
                      primaryImage={getProductImage(item.productName)}
                      secondaryName={item.halfSecondaryFlavor}
                      secondaryImage={getProductImage(item.halfSecondaryFlavor)}
                      variant="thumb"
                      style={styles.itemThumbSplit}
                      testID={`cart-half-thumb-${item.id}`}
                    />
                  ) : (
                    <View style={styles.itemThumbContainer}>
                      <Image
                        source={getProductImage(item.productName)}
                        style={styles.itemThumb}
                        resizeMode="cover"
                      />
                    </View>
                  )}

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
                        <AYIcon name="error_outline" size={13} color={Palette.statusDanger} />
                        <Text style={styles.itemErrorText}>
                          {item.validationError || 'Unavailable / Needs Reconfiguration'}
                        </Text>
                      </View>
                    )}

                    {/* Half & Half Breakdown */}
                    {item.halfSecondaryFlavor && (
                      <View style={styles.halfAndHalfTagContainer}>
                        <AYIcon name="contrast" size={12} color={Palette.chocolateBrown} />
                        <Text style={styles.halfAndHalfTagText}>
                          Half & Half: {item.productName} + {item.halfSecondaryFlavor}
                        </Text>
                      </View>
                    )}

                    {/* Flavors */}
                    {item.flavors && item.flavors.length > 0 && (
                      <Text style={styles.customizationTag}>
                        Flavors: {item.flavors.join(', ')}
                      </Text>
                    )}

                    {/* Toppings */}
                    {item.customizations
                      .filter(
                        (c) =>
                          c.optionId !== HALF_AND_HALF_OPTION_ID &&
                          !c.optionId.includes('half-and-half') &&
                          !c.optionId.startsWith('half-')
                      )
                      .map((c, i) => (
                        <Text key={i} style={styles.customizationTag}>
                          + {c.optionName} (₦{c.price.toLocaleString()})
                        </Text>
                      ))}

                    {/* Special Instructions */}
                    {item.specialInstructions && (
                      <View style={styles.instructionsRow}>
                        <AYIcon name="edit" size={11} color={Palette.textSecondary} />
                        <Text style={styles.instructionsText}>
                          {`"${item.specialInstructions}"`}
                        </Text>
                      </View>
                    )}

                    {/* Stepper & Actions */}
                    <View style={styles.itemActionsRow}>
                      <View style={styles.stepper}>
                        <TouchableOpacity
                          style={styles.stepperBtn}
                          onPress={() => handleQuantityUpdate(item.id, item.quantity - 1)}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                          accessibilityRole="button"
                          accessibilityLabel="Decrease quantity"
                          testID={`qty-minus-${item.id}`}
                        >
                          <AYIcon name="remove" size={15} color={Palette.chocolateBrown} />
                        </TouchableOpacity>
                        <Text style={styles.stepperQty} testID={`qty-value-${item.id}`}>
                          {item.quantity}
                        </Text>
                        <TouchableOpacity
                          style={styles.stepperBtn}
                          onPress={() => handleQuantityUpdate(item.id, item.quantity + 1)}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                          accessibilityRole="button"
                          accessibilityLabel="Increase quantity"
                          testID={`qty-plus-${item.id}`}
                        >
                          <AYIcon name="add" size={15} color={Palette.chocolateBrown} />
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
                          <AYIcon name="edit" size={13} color={Palette.chocolateBrown} />
                          <Text style={styles.editBtnText}>Edit</Text>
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
                          <AYIcon name="delete_outline" size={13} color={Palette.statusDanger} />
                          <Text style={styles.deleteBtnText}>Remove</Text>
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
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel="Campus Delivery fulfillment"
                  testID="cart-fulfillment-delivery-btn"
                >
                  <View style={styles.segmentTopRow}>
                    <AYIcon
                      name="local_shipping"
                      size={16}
                      color={isDelivery ? Palette.goldenOrange : Palette.chocolateBrown}
                    />
                    <Text style={[styles.segmentText, isDelivery && styles.segmentTextActive]}>
                      Campus Delivery
                    </Text>
                  </View>
                  <Text style={[styles.segmentBadge, isDelivery && styles.segmentBadgeActive]}>
                    {cartState.deliveryFee > 0
                      ? `₦${cartState.deliveryFee.toLocaleString()}`
                      : 'Flat ₦500'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.segmentBtn, !isDelivery && styles.segmentBtnActive]}
                  onPress={() => cartStore.setFulfillmentType('pickup')}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel="King Jaja Pickup fulfillment"
                  testID="cart-fulfillment-pickup-btn"
                >
                  <View style={styles.segmentTopRow}>
                    <AYIcon
                      name="storefront"
                      size={16}
                      color={!isDelivery ? Palette.goldenOrange : Palette.chocolateBrown}
                    />
                    <Text style={[styles.segmentText, !isDelivery && styles.segmentTextActive]}>
                      King Jaja Pickup
                    </Text>
                  </View>
                  <Text style={[styles.segmentBadge, !isDelivery && styles.segmentBadgeActive]}>
                    FREE (₦0)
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
                    accessibilityRole="button"
                    accessibilityLabel="Select UNILAG delivery landmark"
                    testID="cart-landmark-selector-btn"
                  >
                    <View style={styles.landmarkLeftGroup}>
                      <View style={styles.landmarkIconBadge}>
                        <AYIcon name="location_on" size={16} color={Palette.primaryRed} />
                      </View>
                      <View style={styles.landmarkBtnTextContainer}>
                        <Text style={styles.selectedLandmarkName} numberOfLines={1}>
                          {cartState.selectedLandmark
                            ? cartState.selectedLandmark.name
                            : 'Select Delivery Landmark'}
                        </Text>
                        <Text style={styles.selectedLandmarkFee}>
                          ₦{cartState.deliveryFee.toLocaleString()} (est.)
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.changeTag}>Change</Text>
                  </TouchableOpacity>

                  {!cartState.selectedLandmark && (
                    <View style={styles.fieldErrorRow}>
                      <AYIcon name="error_outline" size={13} color={Palette.statusDanger} />
                      <Text style={styles.fieldErrorHint}>
                        Please select a UNILAG delivery landmark
                      </Text>
                    </View>
                  )}

                  <TouchableOpacity
                    style={styles.savedAddressesTriggerBtn}
                    onPress={() => setSavedAddressesVisible(true)}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel="Choose from Saved Addresses"
                    testID="cart-saved-addresses-btn"
                  >
                    <AYIcon name="location_on" size={14} color={Palette.chocolateBrown} />
                    <Text style={styles.savedAddressesTriggerText}>
                      Choose from Saved Addresses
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
                    <View style={styles.fieldErrorRow}>
                      <AYIcon name="error_outline" size={13} color={Palette.statusDanger} />
                      <Text style={styles.fieldErrorHint}>
                        Room number or hostel block is required for delivery
                      </Text>
                    </View>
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
                  <View style={styles.inlineTitleRow}>
                    <AYIcon name="storefront" size={16} color={Palette.chocolateBrown} />
                    <Text style={styles.pickupNoticeTitle}>Free Pickup at AY Pizza Stand</Text>
                  </View>
                  <Text style={styles.pickupNoticeBody}>
                    Pick up directly from the kitchen opposite King Jaja Hall ({Brand.location.address}). Ready in ~15 mins. Delivery fee is strictly ₦0.
                  </Text>
                  <View style={styles.pickupBadgeRow}>
                    <View style={styles.pickupPill}>
                      <Text style={styles.pickupPillText}>Free Pickup (₦0)</Text>
                    </View>
                    <View style={styles.pickupPill}>
                      <Text style={styles.pickupPillText}>Ready in ~15 mins</Text>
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
                    : 'FREE (₦0)'}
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
                <View style={styles.inlineTitleRow}>
                  <AYIcon name="info" size={14} color={Palette.tertiaryText} />
                  <Text style={styles.disclaimerTitle}>Freshly Baked on Campus</Text>
                </View>
                <Text style={styles.disclaimerText}>
                  Every pizza is hand-stretched and baked hot opposite King Jaja Hall. Campus delivery fee is applied based on your selected UNILAG landmark. Order totals are verified server-side at checkout.
                </Text>
              </View>

              {/* Checkout Readiness Status Card */}
              <View
                style={cartState.isReadyForCheckout ? styles.readyCard : styles.blockerCard}
                testID="cart-readiness-card"
              >
                <View style={styles.inlineTitleRow}>
                  <AYIcon
                    name={cartState.isReadyForCheckout ? 'check_circle' : 'error_outline'}
                    size={15}
                    color={cartState.isReadyForCheckout ? Palette.statusSuccess : Palette.statusDanger}
                  />
                  <Text style={cartState.isReadyForCheckout ? styles.readyTitle : styles.blockerTitle}>
                    {cartState.isReadyForCheckout ? 'Ready for Checkout' : 'Checkout Requirements'}
                  </Text>
                </View>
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
                <AYIcon name="error_outline" size={14} color={Palette.primaryRed} />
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
            activeOpacity={cartState.isReadyForCheckout ? 0.85 : 1}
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
            <View style={styles.checkoutBtnContent}>
              <Text
                style={[
                  styles.checkoutBtnText,
                  !cartState.isReadyForCheckout && styles.checkoutBtnTextDisabled,
                ]}
              >
                {cartState.isReadyForCheckout
                  ? `Proceed to Checkout (₦${cartState.estimatedTotal.toLocaleString()})`
                  : `Complete Details to Checkout • ₦${cartState.estimatedTotal.toLocaleString()}`}
              </Text>
              {cartState.isReadyForCheckout && (
                <AYIcon name="arrow_forward" size={17} color="#FFFFFF" />
              )}
            </View>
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
    gap: Spacing.sm,
    paddingVertical: Spacing.xs,
    paddingRight: Spacing.md,
    minHeight: 44,
  },
  backIconBox: {
    width: 36,
    height: 36,
    borderRadius: Radius.smTight,
    backgroundColor: Palette.cardWarmIvory,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backBtnText: {
    ...Typography.labelLg,
    fontSize: 13,
    fontWeight: '700',
    color: Palette.chocolateBrown,
  },
  header: {
    marginBottom: Spacing.lg,
  },
  headerEyebrow: {
    ...Typography.labelSm,
    color: Palette.primaryRed,
    marginBottom: 2,
  },
  headerTitle: {
    ...Typography.display,
    color: Palette.chocolateBrown,
  },
  headerSubtitle: {
    fontSize: 13,
    color: Palette.textSecondary,
    marginTop: 2,
    fontWeight: '500',
  },
  bannerWrapper: {
    marginBottom: Spacing.lg,
  },
  inlineTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  priceChangeBanner: {
    backgroundColor: Palette.successBannerBg,
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Palette.goldenOrange,
    marginBottom: Spacing.lg,
  },
  priceChangeInfo: {
    marginBottom: 8,
  },
  priceChangeTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: Palette.chocolateBrown,
  },
  priceChangeText: {
    fontSize: 12,
    color: Palette.brandCharcoal,
    lineHeight: 18,
    marginTop: 4,
  },
  acceptPriceBtn: {
    backgroundColor: Palette.primaryRed,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: Radius.button,
    alignSelf: 'flex-start',
    minHeight: 44,
    justifyContent: 'center',
  },
  acceptPriceBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },

  // EMPTY CART SCREEN
  emptyContainer: {
    paddingVertical: Spacing.xl,
  },
  emptyCard: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.cardWarmIvory,
    borderRadius: Radius.lg,
    paddingVertical: Spacing.xxxl,
    paddingHorizontal: Spacing.xl,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    marginBottom: Spacing.xl,
  },
  emptyIconCircle: {
    width: 68,
    height: 68,
    borderRadius: Radius.md,
    backgroundColor: Palette.primaryRedSoft,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Palette.borderBrandRed,
    marginBottom: Spacing.lg,
  },
  emptyTitle: {
    ...Typography.headlineMd,
    fontSize: 22,
    lineHeight: 28,
    color: Palette.chocolateBrown,
    marginBottom: 6,
    textAlign: 'center',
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
    paddingHorizontal: 24,
    paddingVertical: 14,
    borderRadius: Radius.md,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    ...Shadows.subtle,
  },
  exploreBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },
  suggestionsContainer: {
    width: '100%',
    backgroundColor: Palette.cardWarmIvory,
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
  },
  suggestionsHeaderRow: {
    marginBottom: Spacing.md,
  },
  suggestionsTitle: {
    ...Typography.headlineMd,
    fontSize: 18,
    lineHeight: 24,
    color: Palette.chocolateBrown,
  },
  suggestionsSubtitle: {
    fontSize: 12,
    color: Palette.textSecondary,
    marginTop: 2,
    fontWeight: '500',
  },
  suggestionsGrid: {
    gap: 10,
  },
  suggestionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.cardWhite,
    borderRadius: Radius.md,
    padding: Spacing.sm,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    minHeight: 68,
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
    fontWeight: '700',
    color: Palette.brandCharcoal,
  },
  suggestionPrice: {
    fontSize: 13,
    fontWeight: '800',
    color: Palette.primaryRed,
    marginTop: 2,
    fontVariant: FontFamilies.tabularVariant,
  },
  suggestionAddBtn: {
    backgroundColor: Palette.surfaceContainer,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 44,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    flexDirection: 'row',
    gap: 4,
    justifyContent: 'center',
    alignItems: 'center',
  },
  suggestionAddBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: Palette.chocolateBrown,
  },

  // ACTIVE CART CARDS
  card: {
    backgroundColor: Palette.cardWarmIvory,
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    marginBottom: Spacing.lg,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
  },
  cardTitle: {
    ...Typography.headlineMd,
    fontSize: 18,
    lineHeight: 24,
    color: Palette.chocolateBrown,
    marginBottom: Spacing.md,
  },
  cartItemsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.xs,
  },
  clearBtn: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  clearBtnText: {
    fontSize: 12,
    color: Palette.primaryRed,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },

  // CART ITEM ROWS (Anti-Collision 360dp Layout)
  cartItemRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Palette.hairlineWarm,
  },
  cartItemRowLast: {
    borderBottomWidth: 0,
    paddingBottom: 0,
  },
  itemThumbContainer: {
    width: 64,
    height: 64,
    borderRadius: Radius.md,
    overflow: 'hidden',
    backgroundColor: Palette.surfaceContainer,
    marginRight: 12,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    flexShrink: 0,
  },
  itemThumbSplit: {
    marginRight: 12,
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
    minWidth: 0,
    alignItems: 'flex-start',
    marginRight: 8,
  },
  itemTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: Palette.brandCharcoal,
    lineHeight: 19,
  },
  sizePill: {
    backgroundColor: Palette.primaryRedSoft,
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
    fontWeight: '700',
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
    fontWeight: '800',
    color: Palette.primaryRed,
    textAlign: 'right',
    fontVariant: FontFamilies.tabularVariant,
  },
  itemPriceUnit: {
    fontSize: 11,
    color: Palette.textSecondary,
    marginTop: 1,
    textAlign: 'right',
    fontVariant: FontFamilies.tabularVariant,
  },
  itemErrorBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Palette.primaryRedSoft,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: Radius.xs,
    borderWidth: 1,
    borderColor: Palette.borderBrandRed,
    marginTop: 4,
  },
  itemErrorText: {
    flex: 1,
    fontSize: 11,
    color: Palette.statusDanger,
    fontWeight: '700',
  },
  halfAndHalfTagContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Palette.amberSoft,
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
    color: Palette.chocolateBrown,
    fontWeight: '700',
    flexShrink: 1,
  },
  customizationTag: {
    fontSize: 11,
    color: Palette.textSecondary,
    marginTop: 3,
    lineHeight: 16,
  },
  instructionsRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 4,
    marginTop: 4,
  },
  instructionsText: {
    flex: 1,
    fontSize: 11,
    fontStyle: 'italic',
    color: Palette.textSecondary,
    lineHeight: 16,
  },
  itemActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    marginTop: 10,
    gap: 8,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.surfaceContainer,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    minHeight: 36,
  },
  stepperBtn: {
    width: 36,
    height: 36,
    justifyContent: 'center',
    alignItems: 'center',
  },
  stepperQty: {
    paddingHorizontal: 10,
    fontSize: 13,
    fontWeight: '800',
    color: Palette.chocolateBrown,
    fontVariant: FontFamilies.tabularVariant,
  },
  itemActionButtons: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  editBtn: {
    flexDirection: 'row',
    gap: 4,
    backgroundColor: Palette.surfaceContainer,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    minHeight: 36,
    justifyContent: 'center',
    alignItems: 'center',
  },
  editBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: Palette.chocolateBrown,
  },
  deleteBtn: {
    flexDirection: 'row',
    gap: 4,
    backgroundColor: Palette.primaryRedSoft,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Palette.borderBrandRed,
    minHeight: 36,
    justifyContent: 'center',
    alignItems: 'center',
  },
  deleteBtnText: {
    fontSize: 11,
    fontWeight: '700',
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
    paddingHorizontal: 10,
    minHeight: 54,
    borderRadius: Radius.md,
    backgroundColor: Palette.cardWhite,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
  },
  segmentBtnActive: {
    backgroundColor: Palette.chocolateBrown,
    borderColor: Palette.chocolateBrown,
    ...Shadows.subtle,
  },
  segmentTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  segmentText: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.chocolateBrown,
    textAlign: 'center',
  },
  segmentTextActive: {
    color: Palette.warmCream,
    fontWeight: '700',
  },
  segmentBadge: {
    fontSize: 11,
    color: Palette.textSecondary,
    fontWeight: '700',
    marginTop: 3,
    fontVariant: FontFamilies.tabularVariant,
  },
  segmentBadgeActive: {
    color: Palette.goldenOrange,
    fontWeight: '800',
  },
  deliveryDetailsSection: {
    marginTop: 4,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.chocolateBrown,
    marginBottom: 6,
  },
  landmarkSelectorBtn: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: Palette.surfaceContainer,
    padding: Spacing.md,
    minHeight: 52,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    gap: 8,
  },
  landmarkLeftGroup: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  landmarkIconBadge: {
    width: 30,
    height: 30,
    borderRadius: Radius.smTight,
    backgroundColor: Palette.primaryRedSoft,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  inputWarningBorder: {
    borderColor: Palette.goldenOrange,
    borderWidth: 1.5,
  },
  fieldErrorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 5,
    marginBottom: 2,
  },
  fieldErrorHint: {
    flex: 1,
    fontSize: 11,
    color: Palette.statusDanger,
    fontWeight: '600',
  },
  landmarkBtnTextContainer: {
    flex: 1,
    minWidth: 0,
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
    fontVariant: FontFamilies.tabularVariant,
  },
  changeTag: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.primaryRed,
    textDecorationLine: 'underline',
    flexShrink: 0,
  },
  savedAddressesTriggerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
    paddingVertical: 8,
    paddingHorizontal: 12,
    minHeight: 44,
    backgroundColor: Palette.cardWhite,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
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
    borderColor: Palette.hairlineWarm,
  },
  pickupNotice: {
    backgroundColor: Palette.amberSoft,
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
  },
  pickupNoticeTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: Palette.chocolateBrown,
  },
  pickupNoticeBody: {
    fontSize: 12,
    color: Palette.textSecondary,
    lineHeight: 18,
    marginTop: 4,
  },
  pickupBadgeRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
    flexWrap: 'wrap',
  },
  pickupPill: {
    backgroundColor: Palette.cardWarmIvory,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.smTight,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
  },
  pickupPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: Palette.statusSuccess,
  },

  // COST BREAKDOWN
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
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
    fontVariant: FontFamilies.tabularVariant,
  },
  summaryFreeValue: {
    color: Palette.statusSuccess,
    fontWeight: '800',
    fontVariant: FontFamilies.tabularVariant,
  },
  summaryDiscountValue: {
    fontSize: 13,
    fontWeight: '800',
    color: Palette.statusSuccess,
    fontVariant: FontFamilies.tabularVariant,
  },
  summaryRowTotal: {
    borderTopWidth: 1,
    borderTopColor: Palette.hairlineWarm,
    paddingTop: Spacing.md,
    marginTop: Spacing.xs,
  },
  summaryTotalLabel: {
    fontSize: 15,
    fontWeight: '800',
    color: Palette.chocolateBrown,
  },
  summaryTotalValue: {
    fontSize: 20,
    fontWeight: '800',
    color: Palette.primaryRed,
    fontVariant: FontFamilies.tabularVariant,
  },
  provisionalDisclaimer: {
    backgroundColor: Palette.amberSoft,
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    marginTop: Spacing.md,
  },
  disclaimerTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: Palette.tertiaryText,
  },
  disclaimerText: {
    fontSize: 11,
    color: Palette.textSecondary,
    lineHeight: 16,
    marginTop: 4,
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
  },
  readyText: {
    fontSize: 11,
    color: Palette.statusSuccess,
    marginTop: 3,
  },
  blockerCard: {
    backgroundColor: Palette.primaryRedSoft,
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
  },
  blockersList: {
    gap: 3,
    marginTop: 4,
  },
  blockerItem: {
    fontSize: 11,
    color: Palette.statusDanger,
    fontWeight: '600',
  },

  // PERSISTENT CHECKOUT ACTION FOOTER
  persistentFooter: {
    backgroundColor: Palette.cardWarmIvory,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: Palette.hairlineWarm,
    ...Shadows.elevated,
  },
  footerBlockerCard: {
    backgroundColor: Palette.primaryRedSoft,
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
  footerBlockerTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: Palette.onRedSoft,
  },
  footerBlockerList: {
    gap: 2,
    paddingLeft: 4,
  },
  footerBlockerItem: {
    fontSize: 11,
    color: Palette.onRedSoft,
    fontWeight: '600',
  },
  checkoutBtn: {
    backgroundColor: Palette.primaryRed,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: Radius.md,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    ...Shadows.subtle,
  },
  checkoutBtnDisabled: {
    backgroundColor: Palette.surfaceContainerHigh,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    elevation: 0,
    shadowOpacity: 0,
  },
  checkoutBtnContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  checkoutBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 0.2,
    textAlign: 'center',
    fontVariant: FontFamilies.tabularVariant,
  },
  checkoutBtnTextDisabled: {
    color: Palette.textSecondary,
  },
});
