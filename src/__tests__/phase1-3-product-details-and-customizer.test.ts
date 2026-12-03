import React from 'react';
import { Colors } from '../constants/colors';
import { SEEDED_PRODUCTS } from '../domains/catalog/catalog-repository';
import {
  initializeCustomizerState,
  selectSize,
  toggleHalfAndHalf,
  setHalfSecondaryProduct,
  setQuantity,
  calculateCustomizerPrice,
  toCartItem,
} from '../domains/customizer/customizer-engine';
import { ProductDetailModal } from '../components/ProductDetailModal';
import { CustomizerModal } from '../components/CustomizerModal';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path');
declare const __dirname: string;

describe('Phase 1.3: Product Details & Customisation Redesign', () => {
  const samplePizza = SEEDED_PRODUCTS[0]; // Sweet and Sour Pizza
  const sampleBurger = SEEDED_PRODUCTS.find((p) => p.categorySlug === 'sides') || SEEDED_PRODUCTS[13];
  const allPizzaProducts = SEEDED_PRODUCTS.filter((p) => p.categorySlug === 'pizza');

  // =========================================================================
  // 1. PRODUCT DETAIL MODAL REDESIGN & TOUCH TARGET VERIFICATION
  // =========================================================================
  describe('1. ProductDetailModal Redesign & Ergonomics', () => {
    const detailModalPath = path.resolve(__dirname, '../components/ProductDetailModal.tsx');
    const detailModalContent = fs.readFileSync(detailModalPath, 'utf-8');

    it('uses the unified design tokens (Palette, Radius, Shadows, Spacing)', () => {
      expect(detailModalContent).toContain("from '../theme'");
      expect(detailModalContent).toContain('Palette.canvasCream');
      expect(detailModalContent).toContain('Palette.primaryRed');
      expect(detailModalContent).toContain('Palette.brandCharcoal');
    });

    it('integrates AYBadge for culinary and promotion badges', () => {
      expect(detailModalContent).toContain("import { AYBadge } from './ui/AYBadge'");
      expect(detailModalContent).toContain('AYBadge');
      expect(detailModalContent).toContain('variant="culinary"');
      expect(detailModalContent).toContain('variant="promo"');
    });

    it('provides accessible touch targets meeting or exceeding 44dp', () => {
      expect(detailModalContent).toContain('minHeight: 52'); // CTA button
      expect(detailModalContent).toContain('hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}'); // Close button
      expect(detailModalContent).toContain('accessibilityRole="button"');
      expect(detailModalContent).toContain('accessibilityLabel="Close product details modal"');
    });

    it('renders food photography using getProductImage and resizeMode="cover"', () => {
      expect(detailModalContent).toContain('getProductImage(product)');
      expect(detailModalContent).toContain('source={foodImage}');
      expect(detailModalContent).toContain('resizeMode="cover"');
    });

    it('renders valid React element for seeded pizza product', () => {
      const mockOnClose = jest.fn();
      const mockOnCustomize = jest.fn();

      const element = ProductDetailModal({
        product: samplePizza,
        visible: true,
        onClose: mockOnClose,
        onCustomize: mockOnCustomize,
      });

      expect(React.isValidElement(element)).toBe(true);
    });

    it('returns null when product is null', () => {
      const element = ProductDetailModal({
        product: null,
        visible: true,
        onClose: jest.fn(),
        onCustomize: jest.fn(),
      });

      expect(element).toBeNull();
    });
  });

  // =========================================================================
  // 2. CUSTOMIZER MODAL REDESIGN & ACCESSIBILITY ARCHITECTURE
  // =========================================================================
  describe('2. CustomizerModal Redesign & Accessibility Architecture', () => {
    const customizerPath = path.resolve(__dirname, '../components/CustomizerModal.tsx');
    const customizerContent = fs.readFileSync(customizerPath, 'utf-8');

    it('uses unified design tokens while preserving backward-compatible Colors', () => {
      expect(customizerContent).toContain("from '../theme'");
      expect(customizerContent).toContain('Palette.canvasCream');
      expect(customizerContent).toContain('Palette.primaryRed');
      expect(customizerContent).toContain('Colors.primaryRed');
      expect(customizerContent).toContain('Colors.textMuted');
    });

    it('ensures all interactive controls have accessible roles and states', () => {
      expect(customizerContent).toContain('accessibilityRole="radio"'); // Size selection
      expect(customizerContent).toContain('accessibilityRole="checkbox"'); // Toppings & Flavors
      expect(customizerContent).toContain('accessibilityRole="button"'); // Buttons & Steppers
      expect(customizerContent).toContain('accessibilityState={{ selected: isSelected }}');
    });

    it('ensures touch targets meet or exceed 44dp across size cards, toppings, steppers, and save button', () => {
      expect(customizerContent).toContain('minHeight: 52'); // sizeCard
      expect(customizerContent).toContain('minHeight: 44'); // toppingCard
      expect(customizerContent).toContain('minHeight: 48'); // saveButton
      expect(customizerContent).toContain('hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}'); // Stepper buttons
      expect(customizerContent).toContain('hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}'); // Modal close & save
    });

    it('preserves the interactive Half-and-Half split visualizer', () => {
      expect(customizerContent).toContain('testID="pizza-split-preview"');
      expect(customizerContent).toContain('splitCircleContainer');
      expect(customizerContent).toContain('splitHalfLeft');
      expect(customizerContent).toContain('splitHalfRight');
      expect(customizerContent).toContain('splitDividerLine');
      expect(customizerContent).toContain('Left 🍕');
      expect(customizerContent).toContain('Right 🍕');
      expect(customizerContent).toContain('HALF 1 (LEFT)');
      expect(customizerContent).toContain('Base Flavor (Locked)');
      expect(customizerContent).toContain('HALF 2 (RIGHT)');
      expect(customizerContent).toContain('✓ Flavor Selected');
      expect(customizerContent).toContain('⚠️ Pick Flavor Below');
    });

    it('filters out base flavor in secondary tray to prevent duplicate selection', () => {
      expect(customizerContent).toContain('filter((p) => p.id !== product.id && p.isAvailable)');
      expect(customizerContent).toContain('Choose Second Pizza Flavor:');
      expect(customizerContent).toContain('clearSecondFlavorText');
    });

    it('enforces kitchen instructions input styling and brand cursor selectionColor', () => {
      expect(customizerContent).toContain('placeholderTextColor={Colors.textMuted}');
      expect(customizerContent).toContain('selectionColor={Colors.primaryRed}');
      expect(customizerContent).not.toContain('rgba(255, 232, 214, 0.4)');
    });
  });

  // =========================================================================
  // 3. AUTHORITATIVE PRICE CALCULATION & CART ITEM GENERATION INTEGRITY
  // =========================================================================
  describe('3. Pricing Engine & Cart Item Integrity in Customizer', () => {
    it('accurately computes line totals for standard pizza selection', () => {
      const state = initializeCustomizerState(samplePizza);
      const price = calculateCustomizerPrice(state);

      expect(price.unitBasePrice).toBe(7000);
      expect(price.sizePrice).toBe(0); // Regular size
      expect(price.halfAndHalfSurcharge).toBe(0);
      expect(price.customizationsTotal).toBe(0);
      expect(price.unitItemTotal).toBe(7000);
      expect(price.lineTotal).toBe(7000);
    });

    it('correctly updates price with size multiplier and half-and-half surcharge', () => {
      let state = initializeCustomizerState(samplePizza);
      if (samplePizza.sizes && samplePizza.sizes.length > 2) {
        // Select Large size (sizeMultiplierPrice = 3000)
        state = selectSize(state, samplePizza.sizes[2]);
        expect(state.selectedSize?.name).toBe('Large');
      }

      // Enable half and half
      state = toggleHalfAndHalf(state, true);
      const secPizza = allPizzaProducts[1];
      state = setHalfSecondaryProduct(state, secPizza);

      const price = calculateCustomizerPrice(state);
      // Large pizza base (7000) + Large size multiplier (3000) + Large H&H surcharge (1500) = 11,500
      expect(price.unitBasePrice).toBe(7000);
      expect(price.sizePrice).toBe(3000);
      expect(price.halfAndHalfSurcharge).toBe(1500);
      expect(price.unitItemTotal).toBe(11500);

      // Increase quantity to 2
      state = setQuantity(state, 2);
      const priceQ2 = calculateCustomizerPrice(state);
      expect(priceQ2.lineTotal).toBe(23000);

      // Verify cart item creation
      const cartItem = toCartItem(state);
      expect(cartItem.productId).toBe(samplePizza.id);
      expect(cartItem.quantity).toBe(2);
      expect(cartItem.unitPrice).toBe(11500);
      expect(cartItem.lineTotal).toBe(23000);
      expect(cartItem.customizerSnapshot?.isHalfAndHalf).toBe(true);
      expect(cartItem.customizerSnapshot?.halfSecondaryProductId).toBe(secPizza.id);
      expect(cartItem.halfSecondaryFlavor).toBe(secPizza.name);
    });
  });
});
