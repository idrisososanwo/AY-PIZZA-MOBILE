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
import { CustomizerState } from '../domains/customizer/customizer-types';
import { AYBadge } from './ui/AYBadge';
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
            {/* 1. Appetizing Hero Image Banner with Floating Close & Badges */}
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
                <AYBadge
                  label={product.categorySlug.toUpperCase()}
                  variant="culinary"
                />
                {culinaryBadge && (
                  <AYBadge
                    label={culinaryBadge.label}
                    icon={culinaryBadge.icon}
                    variant="culinary"
                  />
                )}
                {product.isAvailable && (
                  <AYBadge
                    label="🔥 Baked Fresh"
                    variant="promo"
                  />
                )}
              </View>
            </View>

            {/* 2. Unified Product Details Header & Description */}
            <View style={styles.detailsSection}>
              <View style={styles.titlePriceRow}>
                <View style={styles.titleColumn}>
                  <Text style={styles.eyebrow}>
                    {existingCartItem ? 'EDIT ORDER ITEM' : 'AY CAMPUS GOURMET'}
                  </Text>
                  <Text style={styles.productTitle}>
                    {product.name}
                  </Text>
                </View>
                <View style={styles.priceColumn}>
                  <Text style={styles.pricePrefix}>
                    {product.sizes && product.sizes.length > 0 ? 'Starting at' : 'Price'}
                  </Text>
                  <Text style={styles.priceValue}>
                    ₦{product.basePrice.toLocaleString()}
                  </Text>
                </View>
              </View>

              <Text style={styles.descriptionText}>{product.description}</Text>
            </View>

            {/* 3. SIZES SECTION (Compact Horizontal Segmented Chips) */}
            {product.sizes && product.sizes.length > 0 && (
              <View style={styles.section}>
                <View style={styles.sectionTitleRow}>
                  <Text style={styles.sectionTitle}>1. Select Size</Text>
                  <Text style={styles.requiredBadge}>REQUIRED</Text>
                </View>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.sizeOptionsContainer}
                >
                  {product.sizes.map((s) => {
                    const isSelected = state.selectedSize?.id === s.id;
                    return (
                      <TouchableOpacity
                        key={s.id}
                        style={[styles.sizeCard, isSelected && styles.sizeCardSelected]}
                        onPress={() => setState(selectSize(state, s))}
                        activeOpacity={0.8}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: isSelected }}
                        accessibilityLabel={`${s.name}, ${s.sizeMultiplierPrice > 0 ? `plus ₦${s.sizeMultiplierPrice.toLocaleString()}` : 'standard price'}`}
                      >
                        <View style={styles.radioOuter}>
                          {isSelected && <View style={styles.radioInner} />}
                        </View>
                        <View style={styles.sizeTextContainer}>
                          <Text style={[styles.sizeName, isSelected && styles.sizeNameSelected]}>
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
                </ScrollView>
              </View>
            )}

            {/* 4. HALF & HALF PIZZA BUILDER (Pizzas Only) */}
            {isPizza && (
              <View style={styles.section} testID="half-and-half-section">
                <View style={styles.halfAndHalfHeader}>
                  <View style={styles.halfAndHalfInfo}>
                    <Text style={styles.sectionTitle}>2. Half & Half Pizza?</Text>
                    <Text style={styles.sectionSubtitle}>
                      Combine two different pizza flavors on one pie
                    </Text>
                    <Text style={styles.surchargeNotice}>
                      Surcharge: +₦
                      {priceBreakdown.halfAndHalfSurcharge > 0
                        ? priceBreakdown.halfAndHalfSurcharge.toLocaleString()
                        : state.selectedSize?.name?.toLowerCase().includes('large') ||
                          state.selectedSize?.name?.toLowerCase().includes('queen') ||
                          state.selectedSize?.name?.toLowerCase().includes('king')
                        ? '1,500'
                        : '1,000'}
                    </Text>
                  </View>
                  <Switch
                    value={state.isHalfAndHalf}
                    onValueChange={(val) => setState(toggleHalfAndHalf(state, val))}
                    trackColor={{ false: Colors.borderLight, true: Colors.primaryRed }}
                    thumbColor={state.isHalfAndHalf ? Colors.goldenYellow : '#f4f3f4'}
                  />
                </View>

                {state.isHalfAndHalf && (
                  <View style={styles.halfAndHalfInteractiveContainer}>
                    {/* VISUAL PIZZA SPLIT PREVIEW */}
                    <View style={styles.splitVisualWrapper}>
                      <View style={styles.splitCircleContainer} testID="pizza-split-preview">
                        {/* Left Half (Primary Base Flavor) */}
                        <View style={styles.splitHalfLeft}>
                          <Image
                            source={getProductImage(product)}
                            style={styles.splitImageLeft}
                            resizeMode="cover"
                          />
                          <View style={styles.splitTagBadgeLeft}>
                            <Text style={styles.splitTagBadgeText}>Left 🍕</Text>
                          </View>
                        </View>

                        {/* Center Seam / Divider Line */}
                        <View style={styles.splitDividerLine} />

                        {/* Right Half (Secondary Flavor) */}
                        <View style={styles.splitHalfRight}>
                          {state.halfSecondaryProduct ? (
                            <>
                              <Image
                                source={getProductImage(state.halfSecondaryProduct)}
                                style={styles.splitImageRight}
                                resizeMode="cover"
                              />
                              <View style={styles.splitTagBadgeRight}>
                                <Text style={styles.splitTagBadgeText}>Right 🍕</Text>
                              </View>
                            </>
                          ) : (
                            <View style={styles.splitEmptyPlaceholder}>
                              <Text style={styles.splitEmptyIcon}>➕</Text>
                              <Text style={styles.splitEmptyText}>Pick 2nd Flavor</Text>
                            </View>
                          )}
                        </View>
                      </View>

                      {/* Two-Slot Label Cards */}
                      <View style={styles.twoSlotCardsRow}>
                        <View style={styles.slotCardLeft}>
                          <Text style={styles.slotTagLeft}>HALF 1 (LEFT)</Text>
                          <Text style={styles.slotName} numberOfLines={1}>{product.name}</Text>
                          <Text style={styles.slotStatus}>Base Flavor (Locked)</Text>
                        </View>

                        <View style={[styles.slotCardRight, !state.halfSecondaryProduct && styles.slotCardRightIncomplete]}>
                          <Text style={styles.slotTagRight}>HALF 2 (RIGHT)</Text>
                          <Text style={styles.slotName} numberOfLines={1}>
                            {state.halfSecondaryProduct ? state.halfSecondaryProduct.name : 'Not Selected'}
                          </Text>
                          <Text style={state.halfSecondaryProduct ? styles.slotStatusSelected : styles.slotStatusRequired}>
                            {state.halfSecondaryProduct ? '✓ Flavor Selected' : '⚠️ Pick Flavor Below'}
                          </Text>
                        </View>
                      </View>
                    </View>

                    {/* SECOND FLAVOR SELECTION TRAY */}
                    <View style={styles.halfAndHalfPicker}>
                      <View style={styles.pickerHeaderRow}>
                        <Text style={styles.pickerPrompt}>Choose Second Pizza Flavor:</Text>
                        {state.halfSecondaryProduct && (
                          <TouchableOpacity
                            onPress={() => setState(setHalfSecondaryProduct(state, null))}
                            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                            accessibilityRole="button"
                            accessibilityLabel="Clear second pizza flavor"
                          >
                            <Text style={styles.clearSecondFlavorText}>Clear ✕</Text>
                          </TouchableOpacity>
                        )}
                      </View>

                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={styles.flavorsScroll}
                      >
                        {allPizzaProducts
                          .filter((p) => p.id !== product.id && p.isAvailable)
                          .map((secProd) => {
                            const isSecSelected = state.halfSecondaryProduct?.id === secProd.id;
                            return (
                              <TouchableOpacity
                                key={secProd.id}
                                style={[
                                  styles.flavorPill,
                                  isSecSelected && styles.flavorPillSelected,
                                ]}
                                onPress={() =>
                                  setState(setHalfSecondaryProduct(state, secProd))
                                }
                                activeOpacity={0.8}
                                testID={`sec-flavor-${secProd.id}`}
                                accessibilityRole="button"
                                accessibilityLabel={`${secProd.name}, ${isSecSelected ? 'selected as second flavor' : 'select as second flavor'}`}
                              >
                                <View style={styles.flavorPillThumbContainer}>
                                  <Image
                                    source={getProductImage(secProd)}
                                    style={styles.flavorPillThumb}
                                    resizeMode="cover"
                                  />
                                </View>
                                <View style={styles.flavorPillTextColumn}>
                                  <Text
                                    style={[
                                      styles.flavorPillText,
                                      isSecSelected && styles.flavorPillTextSelected,
                                    ]}
                                    numberOfLines={1}
                                  >
                                    {secProd.name}
                                  </Text>
                                  <Text style={[styles.flavorPillStatus, isSecSelected && styles.flavorPillStatusSelected]}>
                                    {isSecSelected ? '✓ Selected' : '+ Select'}
                                  </Text>
                                </View>
                              </TouchableOpacity>
                            );
                          })}
                      </ScrollView>
                    </View>
                  </View>
                )}
              </View>
            )}

            {/* 5. FLAVOR SELECTION (Milkshake & Ice Cream) */}
            {isDessert && product.customizationGroups && (
              <View style={styles.section}>
                {product.customizationGroups
                  .filter((g) => g.name.toLowerCase().includes('flavor'))
                  .map((group) => (
                    <View key={group.id}>
                      <View style={styles.sectionTitleRow}>
                        <Text style={styles.sectionTitle}>Choose Flavors (Max 2)</Text>
                        <Text style={styles.countBadge}>
                          {state.selectedFlavors.length} / 2 Selected
                        </Text>
                      </View>

                      {/* Flavor Limit Feedback Banner */}
                      {flavorLimitNotice && (
                        <View style={styles.flavorLimitBanner} accessibilityLiveRegion="polite">
                          <Text style={styles.flavorLimitText}>⚠️ {flavorLimitNotice}</Text>
                        </View>
                      )}

                      <View style={styles.flavorGrid}>
                        {group.options.map((opt) => {
                          const isSelected = state.selectedFlavors.includes(opt.name);
                          const handleFlavorPress = () => {
                            if (isSelected) {
                              setFlavorLimitNotice(null);
                              setState(toggleFlavor(state, opt.name, 2));
                            } else {
                              if (state.selectedFlavors.length >= 2) {
                                setFlavorLimitNotice('You can choose up to 2 flavours. Remove one to select another.');
                              } else {
                                setFlavorLimitNotice(null);
                                setState(toggleFlavor(state, opt.name, 2));
                              }
                            }
                          };

                          return (
                            <TouchableOpacity
                              key={opt.id}
                              style={[
                                styles.flavorGridCard,
                                isSelected && styles.flavorGridCardSelected,
                              ]}
                              onPress={handleFlavorPress}
                              activeOpacity={0.8}
                              accessibilityRole="checkbox"
                              accessibilityState={{ checked: isSelected }}
                              accessibilityLabel={`${opt.name}, ${isSelected ? 'selected' : 'not selected'}`}
                            >
                              <Text
                                style={[
                                  styles.flavorGridCardText,
                                  isSelected && styles.flavorGridCardTextSelected,
                                ]}
                              >
                                {opt.name}
                              </Text>
                              {isSelected && <Text style={styles.checkMark}>✓</Text>}
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    </View>
                  ))}
              </View>
            )}

            {/* 6. EXTRA TOPPINGS (Pizza & Dessert Toppings) */}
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
                          const isSelected = selectedList.some((o) => o.id === opt.id);
                          return (
                            <TouchableOpacity
                              key={opt.id}
                              style={[
                                styles.toppingCard,
                                isSelected && styles.toppingCardSelected,
                              ]}
                              onPress={() => setState(toggleOption(state, group, opt))}
                              activeOpacity={0.8}
                              accessibilityRole="checkbox"
                              accessibilityState={{ checked: isSelected }}
                              accessibilityLabel={`${opt.name}, ${opt.price > 0 ? `plus ₦${opt.price.toLocaleString()}` : 'included'}`}
                            >
                              <View style={styles.toppingCheckbox}>
                                {isSelected && <Text style={styles.checkboxTick}>✓</Text>}
                              </View>
                              <View style={styles.toppingTextContainer}>
                                <Text
                                  style={[
                                    styles.toppingName,
                                    isSelected && styles.toppingNameSelected,
                                  ]}
                                >
                                  {opt.name}
                                </Text>
                                {opt.price > 0 && (
                                  <Text style={styles.toppingPrice}>
                                    +₦{opt.price.toLocaleString()}
                                  </Text>
                                )}
                              </View>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    </View>
                  );
                })}

            {/* 7. SPECIAL KITCHEN INSTRUCTIONS */}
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
                placeholder="e.g. Extra crispy crust, less spicy sauce..."
                placeholderTextColor={Colors.textMuted}
                selectionColor={Colors.primaryRed}
                multiline
                numberOfLines={2}
                maxLength={200}
                value={state.specialInstructions}
                onChangeText={(text) => setState(setSpecialInstructions(state, text.slice(0, 200)))}
              />
            </View>
          </ScrollView>

          {/* Validation Warnings */}
          {!validation.isValid && validation.errors.length > 0 && (
            <View style={styles.errorBanner}>
              <Text style={styles.errorText}>⚠️ {validation.errors[0]}</Text>
            </View>
          )}

          {/* 8. COMPACT STICKY FOOTER (Single-Row Layout) */}
          <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
            <View style={styles.footerRow}>
              {/* Quantity Stepper */}
              <View style={styles.stepperContainer}>
                <TouchableOpacity
                  style={styles.stepperButton}
                  onPress={() => setState(setQuantity(state, state.quantity - 1))}
                  disabled={state.quantity <= 1}
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  accessibilityRole="button"
                  accessibilityLabel="Decrease quantity"
                  accessibilityState={{ disabled: state.quantity <= 1 }}
                >
                  <Text style={styles.stepperButtonText}>−</Text>
                </TouchableOpacity>
                <Text style={styles.stepperValue}>{state.quantity}</Text>
                <TouchableOpacity
                  style={styles.stepperButton}
                  onPress={() => setState(setQuantity(state, state.quantity + 1))}
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  accessibilityRole="button"
                  accessibilityLabel="Increase quantity"
                >
                  <Text style={styles.stepperButtonText}>+</Text>
                </TouchableOpacity>
              </View>

              {/* Add to Cart CTA with Authoritative Total */}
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
              >
                <Text style={styles.saveButtonText} numberOfLines={1}>
                  {existingCartItem
                    ? `Save Changes • ₦${priceBreakdown.lineTotal.toLocaleString()} 💾`
                    : `Add to Cart • ₦${priceBreakdown.lineTotal.toLocaleString()} 🛒`}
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
    borderColor: Palette.borderLight,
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
    height: 200,
    position: 'relative',
    backgroundColor: Palette.surfaceCream,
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
  closeButtonText: {
    fontSize: 16,
    color: '#FFFFFF',
    fontWeight: '800',
  },
  heroBadgeRow: {
    position: 'absolute',
    bottom: 12,
    left: 14,
    flexDirection: 'row',
    gap: 6,
  },
  detailsSection: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.xs,
  },
  titlePriceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 4,
  },
  titleColumn: {
    flex: 1,
    marginRight: Spacing.sm,
  },
  eyebrow: {
    fontSize: 10,
    fontWeight: '800',
    color: Palette.primaryRed,
    letterSpacing: 1,
    marginBottom: 2,
  },
  productTitle: {
    ...Typography.cardTitle,
    fontSize: 20,
    fontWeight: '900',
    color: Palette.brandCharcoal,
  },
  priceColumn: {
    alignItems: 'flex-end',
  },
  pricePrefix: {
    fontSize: 9,
    fontWeight: '700',
    color: Palette.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  priceValue: {
    fontSize: 18,
    fontWeight: '900',
    color: Palette.primaryRed,
  },
  descriptionText: {
    ...Typography.body,
    fontSize: 13,
    lineHeight: 19,
    color: Palette.textSecondary,
    marginTop: 4,
    marginBottom: Spacing.sm,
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
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: Palette.brandCharcoal,
  },
  sectionSubtitle: {
    fontSize: 12,
    color: Palette.textSecondary,
    marginTop: 2,
  },
  surchargeNotice: {
    fontSize: 11,
    fontWeight: '700',
    color: Palette.primaryRed,
    marginTop: 4,
  },
  requiredBadge: {
    fontSize: 10,
    fontWeight: '800',
    color: Palette.primaryRed,
    letterSpacing: 0.5,
  },
  optionalBadge: {
    fontSize: 10,
    fontWeight: '700',
    color: Palette.textMuted,
  },
  countBadge: {
    fontSize: 11,
    fontWeight: '800',
    color: Palette.primaryRed,
  },
  sizeOptionsContainer: {
    flexDirection: 'row',
    gap: 8,
    paddingVertical: 4,
    paddingHorizontal: 2,
  },
  sizeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.cardWhite,
    paddingHorizontal: 14,
    paddingVertical: 8,
    minHeight: 52,
    borderRadius: Radius.button,
    borderWidth: 1.5,
    borderColor: Palette.borderLight,
    ...Shadows.subtle,
  },
  sizeCardSelected: {
    backgroundColor: '#FFF1EF',
    borderColor: Palette.primaryRed,
  },
  radioOuter: {
    width: 18,
    height: 18,
    borderRadius: Radius.pill,
    borderWidth: 2,
    borderColor: Palette.brandCharcoal,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 8,
  },
  radioInner: {
    width: 10,
    height: 10,
    borderRadius: Radius.pill,
    backgroundColor: Palette.primaryRed,
  },
  sizeTextContainer: {
    flexDirection: 'column',
  },
  sizeName: {
    fontSize: 13,
    fontWeight: '700',
    color: Palette.brandCharcoal,
  },
  sizeNameSelected: {
    color: Palette.brandCharcoal,
    fontWeight: '900',
  },
  sizePrice: {
    fontSize: 11,
    fontWeight: '700',
    color: Palette.textMuted,
    marginTop: 1,
  },
  sizePriceSelected: {
    color: Palette.primaryRed,
    fontWeight: '800',
  },
  halfAndHalfHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: Palette.cardWhite,
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Palette.borderLight,
    ...Shadows.subtle,
  },
  halfAndHalfInfo: {
    flex: 1,
    marginRight: Spacing.md,
  },
  halfAndHalfInteractiveContainer: {
    marginTop: Spacing.md,
    backgroundColor: Palette.cardWhite,
    borderRadius: Radius.lg,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Palette.borderLight,
    ...Shadows.subtle,
  },
  splitVisualWrapper: {
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  splitCircleContainer: {
    width: 120,
    height: 120,
    borderRadius: 60,
    overflow: 'hidden',
    flexDirection: 'row',
    borderWidth: 3,
    borderColor: Colors.primaryRed,
    backgroundColor: Colors.surfaceCream,
    marginBottom: 12,
    ...Shadows.card,
  },
  splitHalfLeft: {
    width: 60,
    height: 120,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: Colors.surfaceCream,
  },
  splitImageLeft: {
    width: 120,
    height: 120,
    position: 'absolute',
    left: 0,
    top: 0,
  },
  splitTagBadgeLeft: {
    position: 'absolute',
    top: 6,
    left: 4,
    backgroundColor: 'rgba(31, 31, 31, 0.85)',
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: Radius.xs,
    zIndex: 5,
  },
  splitTagBadgeRight: {
    position: 'absolute',
    top: 6,
    right: 4,
    backgroundColor: 'rgba(31, 31, 31, 0.85)',
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: Radius.xs,
    zIndex: 5,
  },
  splitTagBadgeText: {
    color: '#FFF8EC',
    fontSize: 8,
    fontWeight: '800',
  },
  splitDividerLine: {
    width: 2,
    height: '100%',
    backgroundColor: '#FFFFFF',
    zIndex: 10,
  },
  splitHalfRight: {
    width: 60,
    height: 120,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: Colors.warmCream,
    justifyContent: 'center',
    alignItems: 'center',
  },
  splitImageRight: {
    width: 120,
    height: 120,
    position: 'absolute',
    left: -60,
    top: 0,
  },
  splitEmptyPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 4,
  },
  splitEmptyIcon: {
    fontSize: 18,
    marginBottom: 2,
  },
  splitEmptyText: {
    fontSize: 8,
    color: Palette.textSecondary,
    fontWeight: '700',
    textAlign: 'center',
  },
  twoSlotCardsRow: {
    flexDirection: 'row',
    gap: 8,
    width: '100%',
  },
  slotCardLeft: {
    flex: 1,
    backgroundColor: Palette.surfaceCream,
    padding: 10,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Palette.borderLight,
  },
  slotCardRight: {
    flex: 1,
    backgroundColor: Palette.surfaceCream,
    padding: 10,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Palette.borderLight,
  },
  slotCardRightIncomplete: {
    borderColor: Palette.primaryRed,
    backgroundColor: '#FFF5F5',
  },
  slotTagLeft: {
    fontSize: 9,
    fontWeight: '900',
    color: Palette.brandCharcoal,
    letterSpacing: 0.5,
  },
  slotTagRight: {
    fontSize: 9,
    fontWeight: '900',
    color: Palette.primaryRed,
    letterSpacing: 0.5,
  },
  slotName: {
    fontSize: 12,
    fontWeight: '800',
    color: Palette.brandCharcoal,
    marginTop: 2,
  },
  slotStatus: {
    fontSize: 10,
    color: Palette.textSecondary,
    marginTop: 2,
    fontWeight: '600',
  },
  slotStatusSelected: {
    fontSize: 10,
    color: Palette.statusSuccess,
    marginTop: 2,
    fontWeight: '800',
  },
  slotStatusRequired: {
    fontSize: 10,
    color: Palette.primaryRed,
    marginTop: 2,
    fontWeight: '800',
  },
  halfAndHalfPicker: {
    marginTop: 8,
    backgroundColor: Palette.surfaceCream,
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Palette.borderLight,
  },
  pickerHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.sm,
  },
  clearSecondFlavorText: {
    fontSize: 11,
    fontWeight: '700',
    color: Palette.primaryRed,
  },
  pickerPrompt: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.brandCharcoal,
  },
  flavorsScroll: {
    gap: 8,
  },
  flavorPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 44,
    borderRadius: Radius.md,
    backgroundColor: Palette.cardWhite,
    borderWidth: 1,
    borderColor: Palette.borderLight,
    ...Shadows.subtle,
  },
  flavorPillSelected: {
    backgroundColor: '#FFF1EF',
    borderColor: Palette.primaryRed,
  },
  flavorPillThumbContainer: {
    width: 28,
    height: 28,
    borderRadius: Radius.xs,
    overflow: 'hidden',
    marginRight: 8,
    backgroundColor: Palette.surfaceCream,
  },
  flavorPillThumb: {
    width: '100%',
    height: '100%',
  },
  flavorPillTextColumn: {
    justifyContent: 'center',
  },
  flavorPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: Palette.brandCharcoal,
  },
  flavorPillTextSelected: {
    color: Palette.primaryRed,
    fontWeight: '800',
  },
  flavorPillStatus: {
    fontSize: 9,
    color: Palette.textMuted,
    fontWeight: '700',
    marginTop: 1,
  },
  flavorPillStatusSelected: {
    color: Palette.primaryRed,
    fontWeight: '800',
  },
  flavorLimitBanner: {
    backgroundColor: Palette.statusDangerBg,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    marginBottom: Spacing.sm,
    borderLeftWidth: 3,
    borderLeftColor: Palette.statusDanger,
  },
  flavorLimitText: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.statusDanger,
  },
  flavorGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  flavorGridCard: {
    width: '48%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: Palette.cardWhite,
    padding: Spacing.md,
    minHeight: 48,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Palette.borderLight,
    ...Shadows.subtle,
  },
  flavorGridCardSelected: {
    backgroundColor: '#FFF1EF',
    borderColor: Palette.primaryRed,
  },
  flavorGridCardText: {
    fontSize: 13,
    fontWeight: '600',
    color: Palette.brandCharcoal,
    flex: 1,
  },
  flavorGridCardTextSelected: {
    color: Palette.brandCharcoal,
    fontWeight: '800',
  },
  checkMark: {
    fontSize: 14,
    color: Palette.primaryRed,
    fontWeight: '800',
  },
  toppingsGrid: {
    gap: 8,
  },
  toppingCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.cardWhite,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 44,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Palette.borderLight,
    ...Shadows.subtle,
  },
  toppingCardSelected: {
    backgroundColor: '#FFF1EF',
    borderColor: Palette.primaryRed,
  },
  toppingCheckbox: {
    width: 20,
    height: 20,
    borderRadius: Radius.xs,
    borderWidth: 1.5,
    borderColor: Palette.brandCharcoal,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  checkboxTick: {
    fontSize: 12,
    color: Palette.primaryRed,
    fontWeight: '900',
  },
  toppingTextContainer: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  toppingName: {
    fontSize: 13,
    fontWeight: '600',
    color: Palette.brandCharcoal,
  },
  toppingNameSelected: {
    fontWeight: '800',
    color: Palette.brandCharcoal,
  },
  toppingPrice: {
    fontSize: 12,
    fontWeight: '800',
    color: Palette.primaryRed,
  },
  charCounterText: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.textMuted,
  },
  charCounterLimit: {
    color: Palette.statusDanger,
  },
  textInput: {
    backgroundColor: Palette.cardWhite,
    borderRadius: Radius.md,
    padding: 12,
    color: Palette.brandCharcoal,
    fontSize: 13,
    textAlignVertical: 'top',
    borderWidth: 1,
    borderColor: Palette.borderLight,
    minHeight: 60,
  },
  errorBanner: {
    backgroundColor: Palette.statusDangerBg,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    borderLeftWidth: 4,
    borderLeftColor: Palette.statusDanger,
  },
  errorText: {
    fontSize: 12,
    color: Palette.statusDanger,
    fontWeight: '700',
  },
  footer: {
    paddingHorizontal: Spacing.lg,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: Palette.borderLight,
    backgroundColor: Palette.cardWhite,
    ...Shadows.subtle,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  stepperContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.surfaceCream,
    borderRadius: Radius.pill,
    borderWidth: 1,
    borderColor: Palette.borderLight,
    overflow: 'hidden',
  },
  stepperButton: {
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  stepperButtonText: {
    fontSize: 18,
    color: Palette.brandCharcoal,
    fontWeight: '800',
  },
  stepperValue: {
    paddingHorizontal: 12,
    fontSize: 15,
    fontWeight: '900',
    color: Palette.brandCharcoal,
  },
  saveButton: {
    flex: 1,
    backgroundColor: Palette.primaryRed,
    borderRadius: Radius.md,
    minHeight: 48,
    paddingVertical: 12,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
    ...Shadows.elevated,
  },
  saveButtonDisabled: {
    backgroundColor: Palette.borderMedium,
    elevation: 0,
    shadowOpacity: 0,
  },
  saveButtonText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#ffffff',
    letterSpacing: 0.2,
  },
});
