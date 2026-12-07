import React, { useState, useMemo } from 'react';
import {
  StyleSheet,
  Text,
  View,
  Modal,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Switch,
  KeyboardAvoidingView,
  Platform,
  Image,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '../constants/colors';
import { Brand } from '../constants/brand';
import { Palette, Radius, Shadows, Spacing, Typography } from '../theme';
import { getProductImage } from '../constants/images';
import { Product } from '../types/catalog';
import { CartItem } from '../domains/cart/cart-types';
import {
  initializeCustomizerState,
  selectSize,
  toggleOption,
  toggleHalfAndHalf,
  setHalfSecondaryProduct,
  toggleFlavor,
  setSpecialInstructions,
  setQuantity,
  calculateCustomizerPrice,
  validateCustomizerState,
  toCartItem,
} from '../domains/customizer/customizer-engine';
import { calculateHalfAndHalfSurcharge } from '../domains/order/order-calculator';
import { CustomizerState } from '../domains/customizer/customizer-types';
import { AYBadge } from './ui/AYBadge';
import { AYIcon } from './ui/AYIcon';
import { AYStatusBanner } from './ui/AYStatusBanner';
import { HalfHalfSplitPreview } from './common/HalfHalfSplitPreview';
import { AYModalCloseButton } from './common/AYModalCloseButton';
import { getCulinaryBadge } from './ProductCard';

export interface CustomizerModalProps {
  product: Product | null;
  visible: boolean;
  onClose: () => void;
  onSave: (item: CartItem) => void;
  existingCartItem?: CartItem;
  allPizzaProducts: Product[];
}

interface CustomizerModalContentProps extends Omit<CustomizerModalProps, 'product'> {
  product: Product;
}

const CustomizerModalContent: React.FC<CustomizerModalContentProps> = ({
  product,
  visible,
  onClose,
  onSave,
  existingCartItem,
  allPizzaProducts,
}) => {
  const insets = useSafeAreaInsets();
  const [state, setState] = useState<CustomizerState>(() =>
    initializeCustomizerState(product, existingCartItem, allPizzaProducts)
  );

  const priceBreakdown = useMemo(() => calculateCustomizerPrice(state), [state]);
  const validation = useMemo(() => validateCustomizerState(state), [state]);

  const isPizza = product.categorySlug === 'pizza';
  const isDessert = ['icecream'].includes(product.categorySlug);
  const culinaryBadge = getCulinaryBadge(product);
  const [flavorLimitNotice, setFlavorLimitNotice] = useState<string | null>(null);

  const availableSecondaryPizzas = useMemo(
    () => allPizzaProducts.filter((p) => p.id !== product.id && p.isAvailable),
    [allPizzaProducts, product.id]
  );

  const selectedExtraOptions = useMemo(() => {
    const items: { id: string; name: string; price: number }[] = [];
    for (const group of product.customizationGroups || []) {
      const lower = group.name.toLowerCase();
      if (lower.includes('half and half') || lower.includes('flavor')) continue;
      for (const opt of state.selectedOptions[group.id] || []) {
        if (opt.isAvailable !== false) {
          items.push({ id: opt.id, name: opt.name, price: opt.price });
        }
      }
    }
    return items;
  }, [product.customizationGroups, state.selectedOptions]);

  const activeHalfSurchargeTier = calculateHalfAndHalfSurcharge(state.selectedSize?.name);
  const hasConfigurableOptions = Boolean(
    (product.sizes && product.sizes.length > 0) ||
      (product.customizationGroups && product.customizationGroups.length > 0)
  );

  const handleSave = () => {
    if (!validation.isValid) return;
    const cartItem = toCartItem(state, existingCartItem?.id);
    onSave(cartItem);
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" transparent={true} onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.modalOverlay}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.modalContent}>
          {/* Subtle Sheet Grab Handle */}
          <View style={styles.sheetHandleBar} />

          <ScrollView
            style={styles.scrollBody}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {/* 1. Framed Hero Food Imagery with Floating Close & Editorial Badges */}
            <View style={styles.heroContainer}>
              <Image
                source={getProductImage(product)}
                style={styles.heroImage}
                resizeMode="cover"
              />
              <AYModalCloseButton
                onPress={onClose}
                variant="overImage"
                accessibilityRole="button"
                accessibilityLabel="Close customizer modal"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                testID="customizer-close-btn"
                style={styles.closeButton}
              />

              <View style={styles.heroBadgeRow}>
                <AYBadge label={product.categorySlug.toUpperCase()} variant="culinary" />
                {culinaryBadge && (
                  <AYBadge
                    label={culinaryBadge.label}
                    icon={culinaryBadge.icon}
                    variant="culinary"
                  />
                )}
                <AYBadge
                  label={product.isAvailable ? 'Available' : 'Out of Stock'}
                  variant={product.isAvailable ? 'promo' : 'outOfStock'}
                />
              </View>
            </View>

            {/* 2. Product Header, Pricing & Verified Kitchen Details */}
            <View style={styles.detailsSection}>
              <View style={styles.titlePriceRow}>
                <View style={styles.titleColumn}>
                  <Text style={styles.eyebrow}>
                    {existingCartItem ? 'EDIT ORDER ITEM' : 'AY CAMPUS GOURMET'}
                  </Text>
                  <Text style={styles.productTitle}>{product.name}</Text>
                </View>
                <View style={styles.priceColumn}>
                  <Text style={styles.pricePrefix}>
                    {product.sizes && product.sizes.length > 0 ? 'Starting at' : 'Price'}
                  </Text>
                  <Text style={styles.priceValue}>₦{product.basePrice.toLocaleString()}</Text>
                </View>
              </View>

              <Text style={styles.descriptionText}>{product.description}</Text>

              {/* Supported Product Meta Strip (Strictly Catalog-Backed — No Crust/Allergens) */}
              <View style={styles.infoMetaCard}>
                <View style={[styles.infoMetaRow, styles.infoMetaRowDivider]}>
                  <Text style={styles.infoMetaLabel}>Preparation</Text>
                  <Text style={styles.infoMetaValue} numberOfLines={1}>
                    Made to order • {Brand.location.address}
                  </Text>
                </View>
                <View style={styles.infoMetaRow}>
                  <Text style={styles.infoMetaLabel}>Customisation</Text>
                  <Text style={styles.infoMetaValue}>
                    {hasConfigurableOptions
                      ? 'Supported for this item'
                      : 'Ready to order — kitchen notes optional'}
                  </Text>
                </View>
              </View>
            </View>

            {/* 3. SIZE SELECTION (Dark Chocolate #3E2723 Active + Gold #F59E0B Accent) */}
            {product.sizes && product.sizes.length > 0 && (
              <View style={styles.section}>
                <View style={styles.sectionTitleRow}>
                  <Text style={styles.sectionTitle}>Select Size</Text>
                  <View style={styles.requiredPill}>
                    <Text style={styles.requiredBadge}>REQUIRED</Text>
                  </View>
                </View>
                <View style={styles.sizeOptionsContainer} accessibilityRole="radiogroup">
                  {product.sizes.map((s) => {
                    const isSelected = state.selectedSize?.id === s.id;
                    return (
                      <TouchableOpacity
                        key={s.id}
                        style={[styles.sizeCard, isSelected && styles.sizeCardSelected]}
                        onPress={() => setState(selectSize(state, s))}
                        activeOpacity={0.82}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: isSelected }}
                        accessibilityLabel={`${s.name}, ${
                          s.sizeMultiplierPrice > 0
                            ? `plus ₦${s.sizeMultiplierPrice.toLocaleString()}`
                            : 'standard price'
                        }`}
                        testID={`size-option-${s.id}`}
                      >
                        <View style={styles.sizeRadioWrap}>
                          <AYIcon
                            name={isSelected ? 'radio_button_checked' : 'radio_button_unchecked'}
                            size={18}
                            color={isSelected ? Palette.goldenOrange : Palette.outline}
                          />
                        </View>
                        <View style={styles.sizeTextContainer}>
                          <Text
                            style={[styles.sizeName, isSelected && styles.sizeNameSelected]}
                            numberOfLines={1}
                          >
                            {s.name}
                          </Text>
                          <Text style={[styles.sizePrice, isSelected && styles.sizePriceSelected]}>
                            {s.sizeMultiplierPrice > 0
                              ? `+₦${s.sizeMultiplierPrice.toLocaleString()}`
                              : 'Standard'}
                          </Text>
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            )}

            {/* 4. HALF & HALF PIZZA BUILDER (Unified Flow — Preserves Size & Anchored Left Half) */}
            {isPizza && (
              <View style={styles.section} testID="half-and-half-section">
                <View style={styles.halfAndHalfHeader}>
                  <View style={styles.halfHeaderIconWrap}>
                    <AYIcon name="contrast" size={20} color={Palette.primaryRed} />
                  </View>
                  <View style={styles.halfAndHalfInfo}>
                    <Text style={styles.sectionTitle}>Half & Half Pizza?</Text>
                    <Text style={styles.sectionSubtitle}>
                      Pair a second pizza flavour on the right half
                    </Text>
                    <Text style={styles.surchargeNotice}>
                      Surcharge for {state.selectedSize?.name || 'Regular'}: +₦
                      {activeHalfSurchargeTier.toLocaleString()}
                    </Text>
                  </View>
                  <Switch
                    value={state.isHalfAndHalf}
                    onValueChange={(val) => setState(toggleHalfAndHalf(state, val))}
                    trackColor={{
                      false: Palette.surfaceContainerHigh,
                      true: Palette.primaryRed,
                    }}
                    thumbColor={state.isHalfAndHalf ? Palette.goldenOrange : Palette.cardWarmIvory}
                    accessibilityLabel="Toggle Half and Half pizza"
                    testID="half-and-half-toggle"
                  />
                </View>

                {state.isHalfAndHalf && (
                  <View style={styles.halfAndHalfInteractiveContainer}>
                    {/* Stitch 2-Pane Split Preview via Phase 1 HalfHalfSplitPreview */}
                    <HalfHalfSplitPreview
                      primaryName={product.name}
                      primaryImage={getProductImage(product)}
                      secondaryName={state.halfSecondaryProduct?.name ?? null}
                      secondaryImage={
                        state.halfSecondaryProduct
                          ? getProductImage(state.halfSecondaryProduct)
                          : null
                      }
                      surchargeAmount={priceBreakdown.halfAndHalfSurcharge}
                      sizeLabel={state.selectedSize?.name || 'Regular'}
                      variant="lg"
                      testID="pizza-split-preview"
                      style={styles.splitPreviewCard}
                    />

                    {/* Anchored Half 1 vs Selectable Half 2 Summary Cards */}
                    <View style={styles.twoSlotCardsRow}>
                      <View style={styles.slotCardLeft}>
                        <Text style={styles.slotTagLeft}>1. LEFT HALF (ANCHORED)</Text>
                        <Text style={styles.slotName} numberOfLines={1}>
                          {product.name}
                        </Text>
                        <Text style={styles.slotStatus}>Primary base flavour</Text>
                      </View>

                      <View
                        style={[
                          styles.slotCardRight,
                          !state.halfSecondaryProduct && styles.slotCardRightIncomplete,
                        ]}
                      >
                        <Text style={styles.slotTagRight}>2. RIGHT HALF</Text>
                        <Text style={styles.slotName} numberOfLines={1}>
                          {state.halfSecondaryProduct
                            ? state.halfSecondaryProduct.name
                            : 'Not Selected'}
                        </Text>
                        <Text
                          style={
                            state.halfSecondaryProduct
                              ? styles.slotStatusSelected
                              : styles.slotStatusRequired
                          }
                        >
                          {state.halfSecondaryProduct ? 'Flavour selected' : 'Choose flavour below'}
                        </Text>
                      </View>
                    </View>

                    {/* Stitch 48x48 Thumbnail Selector List for Right Half */}
                    <View style={styles.halfAndHalfPicker}>
                      <View style={styles.pickerHeaderRow}>
                        <Text style={styles.pickerPrompt}>Choose Right Half Flavour:</Text>
                        {state.halfSecondaryProduct && (
                          <TouchableOpacity
                            style={styles.clearSecondFlavorBtn}
                            onPress={() => setState(setHalfSecondaryProduct(state, null))}
                            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                            accessibilityRole="button"
                            accessibilityLabel="Clear second pizza flavor"
                            testID="clear-second-flavor-btn"
                          >
                            <AYIcon name="close" size={13} color={Palette.primaryRed} />
                            <Text style={styles.clearSecondFlavorText}>Clear</Text>
                          </TouchableOpacity>
                        )}
                      </View>

                      <View style={styles.halfFlavorsList}>
                        {availableSecondaryPizzas.map((secProd) => {
                          const isSecSelected = state.halfSecondaryProduct?.id === secProd.id;
                          return (
                            <TouchableOpacity
                              key={secProd.id}
                              style={[
                                styles.flavorThumbRow,
                                isSecSelected && styles.flavorThumbRowSelected,
                              ]}
                              onPress={() => setState(setHalfSecondaryProduct(state, secProd))}
                              activeOpacity={0.82}
                              testID={`sec-flavor-${secProd.id}`}
                              accessibilityRole="radio"
                              accessibilityState={{ selected: isSecSelected }}
                              accessibilityLabel={`${secProd.name}, ${
                                isSecSelected
                                  ? 'selected as right half flavour'
                                  : 'select as right half flavour'
                              }`}
                            >
                              <View style={styles.flavorThumbLeft}>
                                <Image
                                  source={getProductImage(secProd)}
                                  style={styles.flavorThumbImage}
                                  resizeMode="cover"
                                />
                                <View style={styles.flavorThumbTextCol}>
                                  <Text
                                    style={[
                                      styles.flavorThumbTitle,
                                      isSecSelected && styles.flavorThumbTitleSelected,
                                    ]}
                                    numberOfLines={1}
                                  >
                                    {secProd.name}
                                  </Text>
                                  <Text style={styles.flavorThumbMeta} numberOfLines={1}>
                                    {isSecSelected
                                      ? 'Selected for Right Half'
                                      : 'Pair on Right Half'}
                                  </Text>
                                </View>
                              </View>
                              <View style={styles.flavorThumbRight}>
                                <Text
                                  style={[
                                    styles.flavorThumbPrice,
                                    isSecSelected && styles.flavorThumbPriceSelected,
                                  ]}
                                >
                                  +₦{activeHalfSurchargeTier.toLocaleString()}
                                </Text>
                                <AYIcon
                                  name={
                                    isSecSelected ? 'radio_button_checked' : 'radio_button_unchecked'
                                  }
                                  size={18}
                                  color={isSecSelected ? Palette.primaryRed : Palette.outline}
                                />
                              </View>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    </View>
                  </View>
                )}
              </View>
            )}

            {/* 5. FLAVOUR SELECTION (Milkshake & Ice Cream — Preserved Required 1-2 Bounds + Availability Guard) */}
            {isDessert && product.customizationGroups && (
              <View style={styles.section}>
                {product.customizationGroups
                  .filter((g) => g.name.toLowerCase().includes('flavor'))
                  .map((group) => (
                    <View key={group.id}>
                      <View style={styles.sectionTitleRow}>
                        <Text style={styles.sectionTitle}>Choose Flavors (Max 2)</Text>
                        <View style={styles.countPill}>
                          <Text style={styles.countBadge}>
                            {state.selectedFlavors.length} / 2 Selected
                          </Text>
                        </View>
                      </View>

                      {flavorLimitNotice && (
                        <AYStatusBanner
                          variant="warning"
                          icon="error_outline"
                          message={flavorLimitNotice}
                          style={styles.flavorLimitBanner}
                          testID="flavor-limit-banner"
                        />
                      )}

                      <View style={styles.flavorGrid}>
                        {group.options.map((opt) => {
                          const isOptionAvailable = opt.isAvailable !== false;
                          const isSelected =
                            isOptionAvailable && state.selectedFlavors.includes(opt.name);

                          const handleFlavorPress = () => {
                            if (!isOptionAvailable) return;
                            if (isSelected) {
                              setFlavorLimitNotice(null);
                              setState(toggleFlavor(state, opt.name, 2));
                            } else if (state.selectedFlavors.length >= 2) {
                              setFlavorLimitNotice(
                                'You can choose up to 2 flavours. Remove one to select another.'
                              );
                            } else {
                              setFlavorLimitNotice(null);
                              setState(toggleFlavor(state, opt.name, 2));
                            }
                          };

                          return (
                            <TouchableOpacity
                              key={opt.id}
                              style={[
                                styles.flavorGridCard,
                                isSelected && styles.flavorGridCardSelected,
                                !isOptionAvailable && styles.optionCardDisabled,
                              ]}
                              onPress={handleFlavorPress}
                              disabled={!isOptionAvailable}
                              activeOpacity={0.82}
                              accessibilityRole="checkbox"
                              accessibilityState={{
                                checked: isSelected,
                                disabled: !isOptionAvailable,
                              }}
                              accessibilityLabel={
                                !isOptionAvailable
                                  ? `${opt.name}, unavailable`
                                  : `${opt.name}, ${isSelected ? 'selected' : 'not selected'}`
                              }
                              testID={`flavor-option-${opt.id}`}
                            >
                              <View style={styles.flavorGridCopy}>
                                <Text
                                  style={[
                                    styles.flavorGridCardText,
                                    isSelected && styles.flavorGridCardTextSelected,
                                    !isOptionAvailable && styles.optionTextDisabled,
                                  ]}
                                  numberOfLines={2}
                                >
                                  {opt.name}
                                </Text>
                                {!isOptionAvailable && (
                                  <Text style={styles.unavailableTag}>Unavailable</Text>
                                )}
                              </View>
                              {!isOptionAvailable ? (
                                <AYIcon name="block" size={16} color={Palette.textSecondary} />
                              ) : isSelected ? (
                                <AYIcon name="check" size={16} color={Palette.primaryRed} />
                              ) : (
                                <AYIcon
                                  name="radio_button_unchecked"
                                  size={16}
                                  color={Palette.outline}
                                />
                              )}
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    </View>
                  ))}
              </View>
            )}

            {/* 6. EXTRA TOPPINGS & ADD-ONS (Excluding Half & Half + Flavors — With Stitch Unavailable State) */}
            {product.customizationGroups &&
              product.customizationGroups
                .filter(
                  (g) =>
                    !g.name.toLowerCase().includes('half and half') &&
                    !g.name.toLowerCase().includes('flavor')
                )
                .map((group) => {
                  const selectedList = state.selectedOptions[group.id] || [];
                  return (
                    <View key={group.id} style={styles.section}>
                      <View style={styles.sectionTitleRow}>
                        <Text style={styles.sectionTitle}>{group.name}</Text>
                        <Text style={styles.optionalBadge}>
                          {group.minSelections > 0
                            ? `SELECT MIN ${group.minSelections}`
                            : `OPTIONAL (MAX ${group.maxSelections})`}
                        </Text>
                      </View>
                      <View style={styles.toppingsGrid}>
                        {group.options.map((opt) => {
                          const isOptionAvailable = opt.isAvailable !== false;
                          const isSelected =
                            isOptionAvailable && selectedList.some((o) => o.id === opt.id);

                          return (
                            <TouchableOpacity
                              key={opt.id}
                              style={[
                                styles.toppingCard,
                                isSelected && styles.toppingCardSelected,
                                !isOptionAvailable && styles.optionCardDisabled,
                              ]}
                              onPress={() => {
                                if (!isOptionAvailable) return;
                                setState(toggleOption(state, group, opt));
                              }}
                              disabled={!isOptionAvailable}
                              activeOpacity={0.82}
                              accessibilityRole="checkbox"
                              accessibilityState={{
                                checked: isSelected,
                                disabled: !isOptionAvailable,
                              }}
                              accessibilityLabel={
                                !isOptionAvailable
                                  ? `${opt.name}, unavailable`
                                  : `${opt.name}, ${
                                      opt.price > 0
                                        ? `plus ₦${opt.price.toLocaleString()}`
                                        : 'included'
                                    }`
                              }
                              testID={`topping-option-${opt.id}`}
                            >
                              {!isOptionAvailable ? (
                                <View style={styles.toppingUnavailableIcon}>
                                  <AYIcon name="block" size={16} color={Palette.textSecondary} />
                                </View>
                              ) : (
                                <View
                                  style={[
                                    styles.toppingCheckbox,
                                    isSelected && styles.toppingCheckboxSelected,
                                  ]}
                                >
                                  {isSelected && (
                                    <AYIcon name="check" size={13} color="#FFFFFF" />
                                  )}
                                </View>
                              )}

                              <View style={styles.toppingTextContainer}>
                                <Text
                                  style={[
                                    styles.toppingName,
                                    isSelected && styles.toppingNameSelected,
                                    !isOptionAvailable && styles.optionTextDisabled,
                                  ]}
                                >
                                  {opt.name}
                                </Text>
                                {!isOptionAvailable ? (
                                  <Text style={styles.unavailableTag}>Unavailable</Text>
                                ) : opt.price > 0 ? (
                                  <Text style={styles.toppingPrice}>
                                    +₦{opt.price.toLocaleString()}
                                  </Text>
                                ) : null}
                              </View>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    </View>
                  );
                })}

            {/* 7. SPECIAL KITCHEN INSTRUCTIONS (200-Char Constraint Preserved) */}
            <View style={styles.section}>
              <View style={styles.sectionTitleRow}>
                <Text style={styles.sectionTitle}>Special Kitchen Instructions</Text>
                <Text
                  style={[
                    styles.charCounterText,
                    (state.specialInstructions?.length || 0) >= 200 && styles.charCounterLimit,
                  ]}
                >
                  {state.specialInstructions?.length || 0}/200
                </Text>
              </View>
              <TextInput
                style={styles.textInput}
                placeholder="e.g. Well-done bake, less spicy sauce, extra napkins..."
                placeholderTextColor={Colors.textMuted}
                selectionColor={Colors.primaryRed}
                multiline
                numberOfLines={2}
                maxLength={200}
                value={state.specialInstructions}
                onChangeText={(text) => setState(setSpecialInstructions(state, text.slice(0, 200)))}
                accessibilityLabel="Special kitchen instructions"
                testID="special-instructions-input"
              />
            </View>

            {/* 8. INLINE PRICE BREAKDOWN (Stitch Review Summary Inside Unified Sheet) */}
            <View style={styles.section}>
              <View style={styles.breakdownCard} testID="customizer-price-breakdown">
                <View style={styles.breakdownHeader}>
                  <View style={styles.breakdownHeaderLeft}>
                    <AYIcon name="tune" size={16} color={Palette.goldenOrange} />
                    <Text style={styles.breakdownHeaderTitle}>Order Summary</Text>
                  </View>
                  <Text style={styles.breakdownHeaderMeta}>
                    Qty {priceBreakdown.quantity}
                  </Text>
                </View>

                <View style={styles.breakdownBody}>
                  {state.selectedSize && (
                    <View style={styles.breakdownSummaryRow}>
                      <Text style={styles.breakdownSummaryLabel}>Selected Size</Text>
                      <Text style={styles.breakdownSummaryValue}>{state.selectedSize.name}</Text>
                    </View>
                  )}

                  {state.isHalfAndHalf && (
                    <View style={styles.breakdownSummaryRow}>
                      <Text style={styles.breakdownSummaryLabel}>Half & Half</Text>
                      <Text style={styles.breakdownSummaryValue} numberOfLines={1}>
                        {product.name} + {state.halfSecondaryProduct?.name || 'Pick Right Half'}
                      </Text>
                    </View>
                  )}

                  {state.selectedFlavors.length > 0 && (
                    <View style={styles.breakdownSummaryRow}>
                      <Text style={styles.breakdownSummaryLabel}>Flavours</Text>
                      <Text style={styles.breakdownSummaryValue} numberOfLines={1}>
                        {state.selectedFlavors.join(', ')}
                      </Text>
                    </View>
                  )}

                  {selectedExtraOptions.length > 0 && (
                    <View style={styles.breakdownSummaryRow}>
                      <Text style={styles.breakdownSummaryLabel}>Extras</Text>
                      <Text style={styles.breakdownSummaryValue} numberOfLines={2}>
                        {selectedExtraOptions.map((o) => o.name).join(', ')}
                      </Text>
                    </View>
                  )}

                  <View style={styles.breakdownDivider} />

                  <View style={styles.breakdownPriceRow}>
                    <Text style={styles.breakdownPriceLabel}>Base Item</Text>
                    <Text style={styles.breakdownPriceValue}>
                      ₦{priceBreakdown.unitBasePrice.toLocaleString()}
                    </Text>
                  </View>

                  {priceBreakdown.sizePrice > 0 && (
                    <View style={styles.breakdownPriceRow}>
                      <Text style={styles.breakdownPriceLabel}>
                        Size Upgrade ({state.selectedSize?.name})
                      </Text>
                      <Text style={styles.breakdownPriceValue}>
                        +₦{priceBreakdown.sizePrice.toLocaleString()}
                      </Text>
                    </View>
                  )}

                  {priceBreakdown.halfAndHalfSurcharge > 0 && (
                    <View style={styles.breakdownPriceRow}>
                      <Text style={styles.breakdownPriceLabel}>Half & Half Surcharge</Text>
                      <Text style={styles.breakdownPriceValue}>
                        +₦{priceBreakdown.halfAndHalfSurcharge.toLocaleString()}
                      </Text>
                    </View>
                  )}

                  {priceBreakdown.customizationsTotal > 0 && (
                    <View style={styles.breakdownPriceRow}>
                      <Text style={styles.breakdownPriceLabel}>Selected Extras</Text>
                      <Text style={styles.breakdownPriceValue}>
                        +₦{priceBreakdown.customizationsTotal.toLocaleString()}
                      </Text>
                    </View>
                  )}

                  {priceBreakdown.quantity > 1 && (
                    <View style={styles.breakdownPriceRow}>
                      <Text style={styles.breakdownPriceLabel}>Unit Total</Text>
                      <Text style={styles.breakdownPriceValue}>
                        ₦{priceBreakdown.unitItemTotal.toLocaleString()} × {priceBreakdown.quantity}
                      </Text>
                    </View>
                  )}

                  <View style={[styles.breakdownPriceRow, styles.breakdownTotalRow]}>
                    <Text style={styles.breakdownTotalLabel}>Item Total</Text>
                    <Text style={styles.breakdownTotalValue}>
                      ₦{priceBreakdown.lineTotal.toLocaleString()}
                    </Text>
                  </View>
                </View>
              </View>
            </View>
          </ScrollView>

          {/* Validation Warnings */}
          {!validation.isValid && validation.errors.length > 0 && (
            <View style={styles.errorBannerWrap}>
              <AYStatusBanner
                variant="error"
                message={validation.errors[0]}
                testID="customizer-validation-banner"
              />
            </View>
          )}

          {/* 9. STICKY ORDERING FOOTER (Safe-Area Aware, 44dp+ Steppers & 48dp+ Primary CTA) */}
          <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
            <View style={styles.footerRow}>
              <View style={styles.stepperContainer}>
                <TouchableOpacity
                  style={styles.stepperButton}
                  onPress={() => setState(setQuantity(state, state.quantity - 1))}
                  disabled={state.quantity <= 1}
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  accessibilityRole="button"
                  accessibilityLabel="Decrease quantity"
                  accessibilityState={{ disabled: state.quantity <= 1 }}
                  testID="customizer-qty-minus"
                >
                  <AYIcon
                    name="remove"
                    size={17}
                    color={state.quantity <= 1 ? Palette.outline : Palette.chocolateBrown}
                  />
                </TouchableOpacity>
                <Text style={styles.stepperValue} testID="customizer-qty-value">
                  {state.quantity}
                </Text>
                <TouchableOpacity
                  style={styles.stepperButton}
                  onPress={() => setState(setQuantity(state, state.quantity + 1))}
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  accessibilityRole="button"
                  accessibilityLabel="Increase quantity"
                  testID="customizer-qty-plus"
                >
                  <AYIcon name="add" size={17} color={Palette.chocolateBrown} />
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                style={[styles.saveButton, !validation.isValid && styles.saveButtonDisabled]}
                onPress={handleSave}
                disabled={!validation.isValid}
                activeOpacity={0.85}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityRole="button"
                accessibilityLabel={
                  existingCartItem
                    ? `Save changes, total ₦${priceBreakdown.lineTotal.toLocaleString()}`
                    : `Add to cart, total ₦${priceBreakdown.lineTotal.toLocaleString()}`
                }
                accessibilityState={{ disabled: !validation.isValid }}
                testID="customizer-save-btn"
              >
                <AYIcon
                  name={existingCartItem ? 'check' : 'shopping_bag'}
                  size={17}
                  color="#FFFFFF"
                />
                <Text style={styles.saveButtonText} numberOfLines={1}>
                  {existingCartItem
                    ? `Save Changes • ₦${priceBreakdown.lineTotal.toLocaleString()}`
                    : `Add to Cart • ₦${priceBreakdown.lineTotal.toLocaleString()}`}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

export const CustomizerModal: React.FC<CustomizerModalProps> = (props) => {
  if (!props.product || !props.visible) return null;
  return (
    <CustomizerModalContent
      key={`${props.product.id}_${props.existingCartItem?.id || 'new'}`}
      {...props}
      product={props.product}
    />
  );
};

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(31, 31, 31, 0.72)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: Palette.canvasCream,
    borderTopLeftRadius: Radius.xxl,
    borderTopRightRadius: Radius.xxl,
    height: '92%',
    maxHeight: '94%',
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    overflow: 'hidden',
    ...Shadows.modal,
  },
  sheetHandleBar: {
    width: 40,
    height: 4,
    borderRadius: Radius.xs,
    backgroundColor: 'rgba(62, 39, 35, 0.22)',
    alignSelf: 'center',
    marginTop: Spacing.sm,
    marginBottom: Spacing.xs,
  },
  scrollBody: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: Spacing.xl,
  },
  heroContainer: {
    width: '100%',
    height: 184,
    position: 'relative',
    backgroundColor: Palette.surfaceContainer,
    borderBottomWidth: 1,
    borderBottomColor: Palette.hairlineWarm,
  },
  heroImage: {
    width: '100%',
    height: '100%',
  },
  closeButton: {
    position: 'absolute',
    top: 8,
    right: 8,
    zIndex: 10,
    ...Shadows.subtle,
  },
  heroBadgeRow: {
    position: 'absolute',
    bottom: 12,
    left: 14,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  detailsSection: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.md,
  },
  titlePriceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 4,
  },
  titleColumn: {
    flex: 1,
    minWidth: 0,
    marginRight: Spacing.sm,
  },
  eyebrow: {
    ...Typography.labelSm,
    color: Palette.primaryRed,
    letterSpacing: 0.8,
    marginBottom: 2,
  },
  productTitle: {
    ...Typography.headlineMd,
    fontSize: 22,
    lineHeight: 28,
    color: Palette.chocolateBrown,
  },
  priceColumn: {
    alignItems: 'flex-end',
    flexShrink: 0,
  },
  pricePrefix: {
    ...Typography.pricePrefix,
    color: Palette.textMuted,
    letterSpacing: 0.5,
  },
  priceValue: {
    ...Typography.pricePrimary,
    fontSize: 18,
    fontWeight: '700',
    color: Palette.chocolateBrown,
  },
  descriptionText: {
    ...Typography.body,
    fontSize: 13,
    lineHeight: 19,
    color: Palette.textSecondary,
    marginTop: 6,
    marginBottom: Spacing.md,
  },
  infoMetaCard: {
    backgroundColor: Palette.cardWarmIvory,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  infoMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.xs + 2,
  },
  infoMetaRowDivider: {
    borderBottomWidth: 1,
    borderBottomColor: Palette.hairlineWarm,
  },
  infoMetaLabel: {
    ...Typography.labelMd,
    color: Palette.textSecondary,
  },
  infoMetaValue: {
    ...Typography.bodySm,
    fontSize: 11.5,
    fontWeight: '600',
    color: Palette.chocolateBrown,
    flexShrink: 1,
    textAlign: 'right',
  },
  section: {
    paddingHorizontal: Spacing.lg,
    marginBottom: Spacing.lg,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.sm,
    gap: Spacing.sm,
  },
  sectionTitle: {
    ...Typography.headlineMd,
    fontSize: 18,
    lineHeight: 24,
    color: Palette.chocolateBrown,
    flexShrink: 1,
  },
  sectionSubtitle: {
    ...Typography.bodySm,
    fontSize: 12,
    color: Palette.textSecondary,
    marginTop: 2,
  },
  surchargeNotice: {
    ...Typography.monoSm,
    fontWeight: '700',
    color: Palette.primaryRed,
    marginTop: 4,
  },
  requiredPill: {
    backgroundColor: Palette.primaryRedSoft,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 3,
    borderRadius: Radius.xs,
    borderWidth: 1,
    borderColor: Palette.borderBrandRed,
  },
  requiredBadge: {
    ...Typography.labelSm,
    color: Palette.primaryRed,
  },
  optionalBadge: {
    ...Typography.labelSm,
    color: Palette.textSecondary,
  },
  countPill: {
    backgroundColor: Palette.primaryRedSoft,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 3,
    borderRadius: Radius.xs,
  },
  countBadge: {
    ...Typography.monoSm,
    fontWeight: '700',
    color: Palette.primaryRed,
  },
  sizeOptionsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  sizeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.cardWarmIvory,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm + 2,
    minHeight: 52,
    minWidth: '47%',
    flexGrow: 1,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
  },
  sizeCardSelected: {
    backgroundColor: Palette.chocolateBrown,
    borderColor: Palette.chocolateBrown,
  },
  sizeRadioWrap: {
    marginRight: Spacing.sm,
    flexShrink: 0,
  },
  sizeTextContainer: {
    flex: 1,
    minWidth: 0,
  },
  sizeName: {
    ...Typography.labelLg,
    fontSize: 13,
    fontWeight: '700',
    color: Palette.chocolateBrown,
  },
  sizeNameSelected: {
    color: Palette.canvasCream,
  },
  sizePrice: {
    ...Typography.monoSm,
    fontSize: 11.5,
    fontWeight: '700',
    color: Palette.textSecondary,
    marginTop: 1,
  },
  sizePriceSelected: {
    color: Palette.goldenOrange,
  },
  halfAndHalfHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: Palette.cardWarmIvory,
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    gap: Spacing.sm,
  },
  halfHeaderIconWrap: {
    width: 36,
    height: 36,
    borderRadius: Radius.smTight,
    backgroundColor: Palette.primaryRedSoft,
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
  },
  halfAndHalfInfo: {
    flex: 1,
    minWidth: 0,
  },
  halfAndHalfInteractiveContainer: {
    marginTop: Spacing.md,
    backgroundColor: Palette.cardWarmIvory,
    borderRadius: Radius.lg,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    gap: Spacing.md,
  },
  splitPreviewCard: {
    width: '100%',
  },
  twoSlotCardsRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    width: '100%',
  },
  slotCardLeft: {
    flex: 1,
    backgroundColor: Palette.surfaceContainer,
    padding: Spacing.sm + 2,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
  },
  slotCardRight: {
    flex: 1,
    backgroundColor: Palette.surfaceContainer,
    padding: Spacing.sm + 2,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
  },
  slotCardRightIncomplete: {
    borderColor: Palette.primaryRed,
    backgroundColor: Palette.primaryRedSoft,
  },
  slotTagLeft: {
    ...Typography.labelSm,
    fontSize: 9,
    color: Palette.chocolateBrown,
  },
  slotTagRight: {
    ...Typography.labelSm,
    fontSize: 9,
    color: Palette.primaryRed,
  },
  slotName: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.chocolateBrown,
    marginTop: 2,
  },
  slotStatus: {
    fontSize: 10.5,
    color: Palette.textSecondary,
    marginTop: 2,
    fontWeight: '500',
  },
  slotStatusSelected: {
    fontSize: 10.5,
    color: Palette.statusSuccess,
    marginTop: 2,
    fontWeight: '700',
  },
  slotStatusRequired: {
    fontSize: 10.5,
    color: Palette.primaryRed,
    marginTop: 2,
    fontWeight: '700',
  },
  halfAndHalfPicker: {
    gap: Spacing.sm,
  },
  pickerHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  clearSecondFlavorBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 36,
    paddingHorizontal: Spacing.sm,
    justifyContent: 'center',
  },
  clearSecondFlavorText: {
    ...Typography.labelMd,
    fontWeight: '700',
    color: Palette.primaryRed,
  },
  pickerPrompt: {
    ...Typography.labelLg,
    fontSize: 13,
    color: Palette.chocolateBrown,
  },
  halfFlavorsList: {
    gap: Spacing.sm,
  },
  flavorThumbRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Spacing.sm,
    minHeight: 64,
    borderRadius: Radius.md,
    backgroundColor: Palette.cardWarmIvory,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    gap: Spacing.sm,
  },
  flavorThumbRowSelected: {
    borderColor: Palette.primaryRed,
    backgroundColor: Palette.primaryRedSoft,
  },
  flavorThumbLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    minWidth: 0,
    gap: Spacing.md,
  },
  flavorThumbImage: {
    width: 48,
    height: 48,
    borderRadius: Radius.smTight,
    backgroundColor: Palette.surfaceContainer,
    flexShrink: 0,
  },
  flavorThumbTextCol: {
    flex: 1,
    minWidth: 0,
  },
  flavorThumbTitle: {
    ...Typography.labelLg,
    fontSize: 13,
    fontWeight: '700',
    color: Palette.chocolateBrown,
  },
  flavorThumbTitleSelected: {
    color: Palette.primaryRed,
  },
  flavorThumbMeta: {
    ...Typography.bodySm,
    fontSize: 11,
    color: Palette.textSecondary,
    marginTop: 1,
  },
  flavorThumbRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    flexShrink: 0,
  },
  flavorThumbPrice: {
    ...Typography.monoSm,
    fontWeight: '700',
    color: Palette.chocolateBrown,
  },
  flavorThumbPriceSelected: {
    color: Palette.primaryRed,
  },
  flavorLimitBanner: {
    marginBottom: Spacing.sm,
  },
  flavorGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  flavorGridCard: {
    width: '48%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: Palette.cardWarmIvory,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm + 2,
    minHeight: 48,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    gap: Spacing.xs,
  },
  flavorGridCardSelected: {
    backgroundColor: Palette.primaryRedSoft,
    borderColor: Palette.primaryRed,
  },
  flavorGridCopy: {
    flex: 1,
    minWidth: 0,
  },
  flavorGridCardText: {
    fontSize: 13,
    fontWeight: '600',
    color: Palette.chocolateBrown,
  },
  flavorGridCardTextSelected: {
    fontWeight: '700',
    color: Palette.primaryRed,
  },
  toppingsGrid: {
    gap: Spacing.sm,
  },
  toppingCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.cardWarmIvory,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm + 2,
    minHeight: 48,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
  },
  toppingCardSelected: {
    backgroundColor: Palette.primaryRedSoft,
    borderColor: Palette.primaryRed,
  },
  optionCardDisabled: {
    backgroundColor: Palette.surfaceContainer,
    borderColor: Palette.hairlineWarm,
    opacity: 0.72,
  },
  optionTextDisabled: {
    color: Palette.textSecondary,
  },
  unavailableTag: {
    ...Typography.labelSm,
    color: Palette.primaryRed,
    marginTop: 2,
  },
  toppingUnavailableIcon: {
    width: 22,
    height: 22,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  toppingCheckbox: {
    width: 22,
    height: 22,
    borderRadius: Radius.xs,
    borderWidth: 1.5,
    borderColor: Palette.outline,
    backgroundColor: Palette.cardWhite,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  toppingCheckboxSelected: {
    backgroundColor: Palette.primaryRed,
    borderColor: Palette.primaryRed,
  },
  toppingTextContainer: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  toppingName: {
    fontSize: 13,
    fontWeight: '600',
    color: Palette.chocolateBrown,
    flexShrink: 1,
  },
  toppingNameSelected: {
    fontWeight: '700',
    color: Palette.chocolateBrown,
  },
  toppingPrice: {
    ...Typography.monoSm,
    fontSize: 12,
    fontWeight: '700',
    color: Palette.chocolateBrown,
    flexShrink: 0,
  },
  charCounterText: {
    ...Typography.monoSm,
    fontSize: 12,
    fontWeight: '700',
    color: Palette.textMuted,
  },
  charCounterLimit: {
    color: Palette.statusDanger,
  },
  textInput: {
    backgroundColor: Palette.cardWarmIvory,
    borderRadius: Radius.md,
    padding: Spacing.md,
    color: Palette.brandCharcoal,
    fontSize: 13,
    textAlignVertical: 'top',
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    minHeight: 68,
  },
  breakdownCard: {
    backgroundColor: Palette.cardWarmIvory,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    overflow: 'hidden',
  },
  breakdownHeader: {
    backgroundColor: Palette.chocolateBrown,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm + 2,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  breakdownHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  breakdownHeaderTitle: {
    ...Typography.labelLg,
    color: Palette.canvasCream,
    fontWeight: '700',
  },
  breakdownHeaderMeta: {
    ...Typography.monoSm,
    color: Palette.goldenOrange,
    fontWeight: '700',
  },
  breakdownBody: {
    padding: Spacing.md,
    gap: Spacing.xs + 2,
  },
  breakdownSummaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: Spacing.md,
  },
  breakdownSummaryLabel: {
    ...Typography.labelMd,
    color: Palette.textSecondary,
    flexShrink: 0,
  },
  breakdownSummaryValue: {
    ...Typography.bodySm,
    fontSize: 12,
    fontWeight: '600',
    color: Palette.chocolateBrown,
    flex: 1,
    textAlign: 'right',
  },
  breakdownDivider: {
    height: 1,
    backgroundColor: Palette.hairlineWarm,
    marginVertical: Spacing.xs,
  },
  breakdownPriceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  breakdownPriceLabel: {
    ...Typography.body,
    fontSize: 12.5,
    color: Palette.textSecondary,
    flex: 1,
  },
  breakdownPriceValue: {
    ...Typography.monoAmount,
    fontSize: 12.5,
    color: Palette.chocolateBrown,
  },
  breakdownTotalRow: {
    borderTopWidth: 1,
    borderTopColor: Palette.hairlineWarm,
    paddingTop: Spacing.sm,
    marginTop: Spacing.xs,
  },
  breakdownTotalLabel: {
    ...Typography.labelLg,
    fontSize: 14,
    fontWeight: '700',
    color: Palette.chocolateBrown,
  },
  breakdownTotalValue: {
    ...Typography.pricePrimary,
    fontSize: 16,
    fontWeight: '700',
    color: Palette.primaryRed,
  },
  errorBannerWrap: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.xs,
  },
  footer: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.sm + 2,
    borderTopWidth: 1,
    borderTopColor: Palette.hairlineWarm,
    backgroundColor: Palette.cardWarmIvory,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  stepperContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.canvasCream,
    borderRadius: Radius.button,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    overflow: 'hidden',
  },
  stepperButton: {
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  stepperValue: {
    ...Typography.monoAmount,
    paddingHorizontal: 10,
    fontSize: 15,
    fontWeight: '800',
    color: Palette.chocolateBrown,
  },
  saveButton: {
    flex: 1,
    flexDirection: 'row',
    gap: Spacing.sm,
    backgroundColor: Palette.primaryRed,
    borderRadius: Radius.button,
    minHeight: 48,
    paddingVertical: 12,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
    ...Shadows.elevated,
  },
  saveButtonDisabled: {
    backgroundColor: Palette.surfaceContainerHigh,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    elevation: 0,
    shadowOpacity: 0,
  },
  saveButtonText: {
    ...Typography.button,
    fontVariant: ['tabular-nums'],
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },
});
