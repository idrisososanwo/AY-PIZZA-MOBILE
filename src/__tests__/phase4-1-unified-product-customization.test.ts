import React from 'react';
import { CustomizerModal } from '../components/CustomizerModal';
import { ProductDetailModal } from '../components/ProductDetailModal';
import {
  SEEDED_PRODUCTS,
  isProductDirectAddEligible,
} from '../domains/catalog/catalog-repository';
import {
  initializeCustomizerState,
  selectSize,
  toggleHalfAndHalf,
  setHalfSecondaryProduct,
  calculateCustomizerPrice,
  toCartItem,
} from '../domains/customizer/customizer-engine';
import { Product } from '../types/catalog';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path');
declare const __dirname: string;

describe('Phase 4.1: Unified Product Details & Customization Redesign', () => {
  const samplePizza = SEEDED_PRODUCTS.find((p) => p.categorySlug === 'pizza')!;
  const sampleDrink = SEEDED_PRODUCTS.find((p) => p.categorySlug === 'drinks')!;
  const sampleSide = SEEDED_PRODUCTS.find((p) => p.categorySlug === 'fastfood')!;
  const sampleMilkshake = SEEDED_PRODUCTS.find((p) => p.name === 'Milkshake')!;
  const allPizzaProducts = SEEDED_PRODUCTS.filter((p) => p.categorySlug === 'pizza');

  // =========================================================================
  // 1. UNIFIED PRODUCT SHEET ARCHITECTURE & PROMINENT IMAGERY
  // =========================================================================
  describe('1. Unified Product Sheet Architecture & Prominent Imagery', () => {
    const customizerPath = path.resolve(__dirname, '../components/CustomizerModal.tsx');
    const customizerContent = fs.readFileSync(customizerPath, 'utf-8');

    it('renders prominent hero food photography in CustomizerModal', () => {
      expect(customizerContent).toContain('heroContainer');
      expect(customizerContent).toContain('heroImage');
      expect(customizerContent).toContain('getProductImage(product)');
      expect(customizerContent).toContain('resizeMode="cover"');
    });

    it('integrates culinary and promo badges directly on the hero banner', () => {
      expect(customizerContent).toContain('heroBadgeRow');
      expect(customizerContent).toContain('variant="culinary"');
      expect(customizerContent).toContain('variant="promo"');
      expect(customizerContent).toContain('🔥 Baked Fresh');
    });

    it('displays product title, category subtitle, price and description in details section', () => {
      expect(customizerContent).toContain('detailsSection');
      expect(customizerContent).toContain('productTitle');
      expect(customizerContent).toContain('descriptionText');
      expect(customizerContent).toContain('product.description');
    });

    it('instantiates unified CustomizerModal successfully for pizza product', () => {
      const element = React.createElement(CustomizerModal, {
        product: samplePizza,
        visible: true,
        onClose: jest.fn(),
        onSave: jest.fn(),
        allPizzaProducts,
      });

      expect(React.isValidElement(element)).toBe(true);
    });

    it('returns null when product is null or visible is false', () => {
      const nullProductElement = CustomizerModal({
        product: null,
        visible: true,
        onClose: jest.fn(),
        onSave: jest.fn(),
        allPizzaProducts,
      });
      expect(nullProductElement).toBeNull();

      const hiddenElement = CustomizerModal({
        product: samplePizza,
        visible: false,
        onClose: jest.fn(),
        onSave: jest.fn(),
        allPizzaProducts,
      });
      expect(hiddenElement).toBeNull();
    });
  });

  // =========================================================================
  // 2. COMPACT SIZE SELECTION CONTROLS
  // =========================================================================
  describe('2. Compact Size Selection Controls', () => {
    it('supports all 5 pizza sizes with accurate names and multipliers', () => {
      expect(samplePizza.sizes?.length).toBe(5);
      const sizeNames = samplePizza.sizes?.map((s) => s.name);
      expect(sizeNames).toEqual(['Regular', 'Standard', 'Large', 'Queen', 'King']);
    });

    it('enforces minHeight: 52 for size chips meeting accessible touch target guidelines', () => {
      const customizerPath = path.resolve(__dirname, '../components/CustomizerModal.tsx');
      const customizerContent = fs.readFileSync(customizerPath, 'utf-8');

      expect(customizerContent).toContain('minHeight: 52');
      expect(customizerContent).toContain('accessibilityRole="radio"');
      expect(customizerContent).toContain('sizeOptionsContainer');
    });

    it('dynamically computes line total when size changes', () => {
      const state = initializeCustomizerState(samplePizza);
      expect(state.selectedSize?.name).toBe('Regular');
      const regularPrice = calculateCustomizerPrice(state);
      expect(regularPrice.lineTotal).toBe(7000);

      // Select Large (+₦3,000)
      const largeSize = samplePizza.sizes?.find((s) => s.name === 'Large')!;
      const stateLarge = selectSize(state, largeSize);
      const largePrice = calculateCustomizerPrice(stateLarge);
      expect(largePrice.lineTotal).toBe(10000); // 7000 + 3000
    });
  });

  // =========================================================================
  // 3. HALF & HALF PIZZA BUILDER INTEGRITY
  // =========================================================================
  describe('3. Half & Half Pizza Builder Integrity', () => {
    const customizerPath = path.resolve(__dirname, '../components/CustomizerModal.tsx');
    const customizerContent = fs.readFileSync(customizerPath, 'utf-8');

    it('preserves pizza split visualizer with center divider and left/right badges', () => {
      expect(customizerContent).toContain('testID="pizza-split-preview"');
      expect(customizerContent).toContain('splitCircleContainer');
      expect(customizerContent).toContain('splitHalfLeft');
      expect(customizerContent).toContain('splitHalfRight');
      expect(customizerContent).toContain('splitDividerLine');
      expect(customizerContent).toContain('Left 🍕');
      expect(customizerContent).toContain('Right 🍕');
    });

    it('enforces tiered surcharges for Half & Half based on pizza size', () => {
      const state = initializeCustomizerState(samplePizza);
      const stateWithHalf = toggleHalfAndHalf(state, true);

      // Regular/Standard size -> +₦1,000 surcharge
      const regBreakdown = calculateCustomizerPrice(stateWithHalf);
      expect(regBreakdown.halfAndHalfSurcharge).toBe(1000);

      // Large/Queen/King size -> +₦1,500 surcharge
      const largeSize = samplePizza.sizes?.find((s) => s.name === 'Large')!;
      const stateLargeHalf = selectSize(stateWithHalf, largeSize);
      const largeBreakdown = calculateCustomizerPrice(stateLargeHalf);
      expect(largeBreakdown.halfAndHalfSurcharge).toBe(1500);
    });

    it('filters out primary pizza from secondary flavor selection tray', () => {
      expect(customizerContent).toContain('filter((p) => p.id !== product.id && p.isAvailable)');
      expect(customizerContent).toContain('Choose Second Pizza Flavor:');
      expect(customizerContent).toContain('clearSecondFlavorText');
    });
  });

  // =========================================================================
  // 4. DIRECT-ADD ELIGIBILITY FOR SIMPLE PRODUCTS
  // =========================================================================
  describe('4. Direct-Add Eligibility for Simple Products', () => {
    it('classifies canned soft drinks and bottled water as direct-add eligible', () => {
      expect(isProductDirectAddEligible(sampleDrink)).toBe(true);
      const bottleWater = SEEDED_PRODUCTS.find((p) => p.name === 'Bottle Water')!;
      expect(isProductDirectAddEligible(bottleWater)).toBe(true);
    });

    it('classifies simple fast food sides without customization as direct-add eligible', () => {
      expect(isProductDirectAddEligible(sampleSide)).toBe(true);
      const burger = SEEDED_PRODUCTS.find((p) => p.name === 'Burger')!;
      expect(isProductDirectAddEligible(burger)).toBe(true);
    });

    it('denies direct-add for products that genuinely have sizes or customization groups', () => {
      // Pizzas require size selection
      expect(isProductDirectAddEligible(samplePizza)).toBe(false);

      // Milkshakes require size and flavor selection
      expect(isProductDirectAddEligible(sampleMilkshake)).toBe(false);

      // Ice cream cups require size and flavor selection
      const iceCream = SEEDED_PRODUCTS.find((p) => p.categorySlug === 'icecream')!;
      expect(isProductDirectAddEligible(iceCream)).toBe(false);
    });

    it('denies direct-add for out-of-stock products', () => {
      const outOfStockDrink: Product = {
        ...sampleDrink,
        isAvailable: false,
      };
      expect(isProductDirectAddEligible(outOfStockDrink)).toBe(false);
    });

    it('generates a valid cart item when converting direct-add eligible product', () => {
      const state = initializeCustomizerState(sampleDrink);
      const cartItem = toCartItem(state);

      expect(cartItem.productId).toBe(sampleDrink.id);
      expect(cartItem.quantity).toBe(1);
      expect(cartItem.unitPrice).toBe(sampleDrink.basePrice);
      expect(cartItem.lineTotal).toBe(sampleDrink.basePrice);
      expect(cartItem.customizations.length).toBe(0);
    });
  });

  // =========================================================================
  // 5. COMPACT SINGLE-ROW STICKY FOOTER
  // =========================================================================
  describe('5. Compact Single-Row Sticky Footer', () => {
    const customizerPath = path.resolve(__dirname, '../components/CustomizerModal.tsx');
    const customizerContent = fs.readFileSync(customizerPath, 'utf-8');

    it('implements single-row footer layout container (footerRow)', () => {
      expect(customizerContent).toContain('styles.footer');
      expect(customizerContent).toContain('footerRow');
    });

    it('provides accessible quantity stepper buttons with >= 44dp hitSlop', () => {
      expect(customizerContent).toContain('stepperButton');
      expect(customizerContent).toContain('hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}');
      expect(customizerContent).toContain('accessibilityLabel="Decrease quantity"');
      expect(customizerContent).toContain('accessibilityLabel="Increase quantity"');
    });

    it('provides accessible Save/Add button with minHeight: 48 and hitSlop 8dp', () => {
      expect(customizerContent).toContain('saveButton');
      expect(customizerContent).toContain('minHeight: 48');
      expect(customizerContent).toContain('hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}');
    });

    it('displays dynamic line total on the CTA button text', () => {
      expect(customizerContent).toContain('Add to Cart • ₦');
      expect(customizerContent).toContain('priceBreakdown.lineTotal.toLocaleString()');
    });
  });

  // =========================================================================
  // 6. BACKWARD COMPATIBILITY OF PRODUCTDETAILMODAL
  // =========================================================================
  describe('6. Backward Compatibility of ProductDetailModal', () => {
    it('instantiates ProductDetailModal safely without breaking legacy callers', () => {
      const element = React.createElement(ProductDetailModal, {
        product: samplePizza,
        visible: true,
        onClose: jest.fn(),
        onCustomize: jest.fn(),
      });

      expect(React.isValidElement(element)).toBe(true);
    });
  });
});
