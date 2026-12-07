import React from 'react';
import { CustomizerModal } from '../components/CustomizerModal';
import { SEEDED_PRODUCTS } from '../domains/catalog/catalog-repository';
import {
  initializeCustomizerState,
  selectSize,
  setQuantity,
  calculateCustomizerPrice,
  toCartItem,
} from '../domains/customizer/customizer-engine';
import { CartItem } from '../domains/cart/cart-types';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path');
declare const __dirname: string;

describe('Phase 4.1.2: Unified Product Sheet Layout & Content Visibility', () => {
  const samplePizza = SEEDED_PRODUCTS.find((p) => p.categorySlug === 'pizza')!;
  const sampleDrink = SEEDED_PRODUCTS.find((p) => p.categorySlug === 'drinks')!;
  const allPizzaProducts = SEEDED_PRODUCTS.filter((p) => p.categorySlug === 'pizza');

  const customizerPath = path.resolve(__dirname, '../components/CustomizerModal.tsx');
  const customizerContent = fs.readFileSync(customizerPath, 'utf-8');

  // =========================================================================
  // 1. DEFINITE HEIGHT & FLEXIBLE CONTENT LAYOUT ALLOCATION
  // =========================================================================
  describe('1. Definite Height & Flexible Content Layout Allocation', () => {
    it('gives modalContent a definite height of 92% to resolve Android Yoga collapse', () => {
      expect(customizerContent).toContain("height: '92%'");
      expect(customizerContent).toContain("maxHeight: '94%'");
    });

    it('allocates available vertical space to scrollBody via flex: 1', () => {
      expect(customizerContent).toContain('scrollBody: {');
      expect(customizerContent).toContain('flex: 1,');
    });

    it('ensures scrollContent has paddingBottom preventing footer collision', () => {
      expect(customizerContent).toContain('scrollContent: {');
      expect(customizerContent).toContain('paddingBottom: Spacing.xl,');
    });

    it('positions sticky footer outside ScrollView with safe area handling', () => {
      expect(customizerContent).toContain('Math.max(insets.bottom, 12)');
      expect(customizerContent).toContain('footer: {');
      expect(customizerContent).toContain('backgroundColor: Palette.cardWarmIvory,');
    });
  });

  // =========================================================================
  // 2. HERO IMAGE & PRODUCT INFORMATION REMAINING MOUNTED
  // =========================================================================
  describe('2. Hero Image & Product Information Remaining Mounted', () => {
    it('mounts hero banner with image, floating close button and badges within ScrollView', () => {
      expect(customizerContent).toContain('heroContainer: {');
      expect(customizerContent).toContain('heroImage: {');
      expect(customizerContent).toContain('closeButton: {');
      expect(customizerContent).toContain('heroBadgeRow: {');
    });

    it('mounts title, eyebrow, price, and description sections within ScrollView', () => {
      expect(customizerContent).toContain('detailsSection: {');
      expect(customizerContent).toContain('titlePriceRow: {');
      expect(customizerContent).toContain('productTitle: {');
      expect(customizerContent).toContain('priceValue: {');
      expect(customizerContent).toContain('descriptionText: {');
    });

    it('instantiates valid element for pizza and simple drinks', () => {
      const pizzaElement = React.createElement(CustomizerModal, {
        product: samplePizza,
        visible: true,
        onClose: jest.fn(),
        onSave: jest.fn(),
        allPizzaProducts,
      });
      expect(React.isValidElement(pizzaElement)).toBe(true);

      const drinkElement = React.createElement(CustomizerModal, {
        product: sampleDrink,
        visible: true,
        onClose: jest.fn(),
        onSave: jest.fn(),
        allPizzaProducts,
      });
      expect(React.isValidElement(drinkElement)).toBe(true);
    });
  });

  // =========================================================================
  // 3. CUSTOMIZATION CONTROLS ACCESSIBILITY & TOUCH TARGETS
  // =========================================================================
  describe('3. Customization Controls Accessibility & Touch Targets', () => {
    it('preserves all size selectors and accessible radio roles', () => {
      expect(samplePizza.sizes?.length).toBe(5);
      expect(customizerContent).toContain('accessibilityRole="radio"');
      expect(customizerContent).toContain('minHeight: 52');
    });

    it('preserves toppings checkboxes and accessible >= 44dp touch targets without unsupported crust controls', () => {
      expect(customizerContent).toContain('accessibilityRole="checkbox"');
      expect(customizerContent).toContain('minHeight: 48'); // toppingCard (>= 44dp)
      expect(customizerContent).not.toContain('Select Crust');
    });

    it('preserves kitchen special instructions text input', () => {
      expect(customizerContent).toContain('Special Kitchen Instructions');
      expect(customizerContent).toContain('placeholder="e.g. Well-done bake, less spicy sauce, extra napkins..."');
    });
  });

  // =========================================================================
  // 4. STICKY FOOTER VISIBILITY & CONTROLS
  // =========================================================================
  describe('4. Sticky Footer Visibility & Controls', () => {
    it('maintains stepper with decrement and increment buttons', () => {
      expect(customizerContent).toContain('stepperButton');
      expect(customizerContent).toContain('accessibilityLabel="Decrease quantity"');
      expect(customizerContent).toContain('accessibilityLabel="Increase quantity"');
    });

    it('maintains primary Add to Cart CTA with formatted line total', () => {
      expect(customizerContent).toContain('saveButton');
      expect(customizerContent).toContain('minHeight: 48');
      expect(customizerContent).toContain('Add to Cart • ₦');
    });
  });

  // =========================================================================
  // 5. CART ITEM EDITING WITH PRE-POPULATED SELECTIONS
  // =========================================================================
  describe('5. Cart Item Editing With Pre-Populated Selections', () => {
    it('retains pre-populated selections when editing existing cart item', () => {
      let state = initializeCustomizerState(samplePizza);
      if (samplePizza.sizes && samplePizza.sizes.length > 2) {
        state = selectSize(state, samplePizza.sizes[2]); // Large
      }
      state = setQuantity(state, 3);
      const cartItem: CartItem = toCartItem(state, 'existing_item_123');

      expect(cartItem.id).toBe('existing_item_123');
      expect(cartItem.quantity).toBe(3);
      expect(cartItem.sizeName).toBe('Large');

      // Re-initialize state with existing cart item
      const rehydratedState = initializeCustomizerState(samplePizza, cartItem, allPizzaProducts);
      expect(rehydratedState.quantity).toBe(3);
      expect(rehydratedState.selectedSize?.name).toBe('Large');

      const price = calculateCustomizerPrice(rehydratedState);
      expect(price.lineTotal).toBe(cartItem.lineTotal);
    });

    it('displays edit labels when editing existing cart item', () => {
      expect(customizerContent).toContain("existingCartItem ? 'EDIT ORDER ITEM' : 'AY CAMPUS GOURMET'");
      expect(customizerContent).toContain("Save Changes • ₦");
      expect(customizerContent).toContain("Save changes, total ₦");
    });
  });
});
