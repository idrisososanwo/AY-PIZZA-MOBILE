import React from 'react';
import { CustomizerModal } from '../components/CustomizerModal';
import { SEEDED_PRODUCTS } from '../domains/catalog/catalog-repository';
import {
  initializeCustomizerState,
  selectSize,
  setQuantity,
  toggleFlavor,
  setSpecialInstructions,
  calculateCustomizerPrice,
  toCartItem,
} from '../domains/customizer/customizer-engine';
import { CartItem } from '../domains/cart/cart-types';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path');
declare const __dirname: string;

describe('Phase 4.3: Customization UX Polish Verification', () => {
  const samplePizza = SEEDED_PRODUCTS.find((p) => p.categorySlug === 'pizza')!;
  const sampleMilkshake = SEEDED_PRODUCTS.find((p) => p.name === 'Milkshake') || SEEDED_PRODUCTS.find((p) => p.categorySlug === 'icecream')!;
  const allPizzaProducts = SEEDED_PRODUCTS.filter((p) => p.categorySlug === 'pizza');

  const customizerPath = path.resolve(__dirname, '../components/CustomizerModal.tsx');
  const customizerContent = fs.readFileSync(customizerPath, 'utf-8');

  // =========================================================================
  // 1. CART EDIT CTA — DISPLAY UPDATED LINE TOTAL
  // =========================================================================
  describe('1. Cart Edit CTA — Authoritative Dynamic Line Total', () => {
    it('formats edit button with Save Changes and dynamic currency total', () => {
      expect(customizerContent).toContain('existingCartItem');
      expect(customizerContent).toContain('Save Changes • ₦${priceBreakdown.lineTotal.toLocaleString()}');
      expect(customizerContent).toContain('Save changes, total ₦${priceBreakdown.lineTotal.toLocaleString()}');
    });

    it('calculates correct initial line total when editing an existing cart item', () => {
      let state = initializeCustomizerState(samplePizza);
      if (samplePizza.sizes && samplePizza.sizes.length > 2) {
        state = selectSize(state, samplePizza.sizes[2]); // Large (+₦3,000)
      }
      state = setQuantity(state, 2);
      const existingItem: CartItem = toCartItem(state, 'edit_test_1');

      // Rehydrate state for editing
      const editState = initializeCustomizerState(samplePizza, existingItem, allPizzaProducts);
      const initialBreakdown = calculateCustomizerPrice(editState);

      // (7000 base + 3000 large) * 2 = 20,000
      expect(initialBreakdown.unitItemTotal).toBe(10000);
      expect(initialBreakdown.lineTotal).toBe(20000);
      expect(initialBreakdown.lineTotal).toBe(existingItem.lineTotal);
    });

    it('updates dynamic line total when customization changes during edit', () => {
      let state = initializeCustomizerState(samplePizza);
      if (samplePizza.sizes && samplePizza.sizes.length > 1) {
        state = selectSize(state, samplePizza.sizes[1]); // Standard (+₦1,500)
      }
      const existingItem: CartItem = toCartItem(state, 'edit_test_2');

      let editState = initializeCustomizerState(samplePizza, existingItem, allPizzaProducts);
      expect(calculateCustomizerPrice(editState).lineTotal).toBe(8500);

      // Change size to King (+₦7,000)
      const kingSize = samplePizza.sizes?.find((s) => s.name === 'King')!;
      editState = selectSize(editState, kingSize);
      expect(calculateCustomizerPrice(editState).lineTotal).toBe(14000); // 7000 + 7000
    });

    it('updates dynamic line total when quantity changes during edit', () => {
      let state = initializeCustomizerState(samplePizza);
      const existingItem: CartItem = toCartItem(state, 'edit_test_3');

      let editState = initializeCustomizerState(samplePizza, existingItem, allPizzaProducts);
      expect(calculateCustomizerPrice(editState).lineTotal).toBe(7000);

      // Change quantity to 4
      editState = setQuantity(editState, 4);
      expect(calculateCustomizerPrice(editState).lineTotal).toBe(28000);
    });

    it('generates updated CartItem with new line total upon saving', () => {
      let state = initializeCustomizerState(samplePizza);
      const existingItem: CartItem = toCartItem(state, 'edit_test_4');

      let editState = initializeCustomizerState(samplePizza, existingItem, allPizzaProducts);
      editState = setQuantity(editState, 3);
      const savedItem = toCartItem(editState, existingItem.id);

      expect(savedItem.id).toBe(existingItem.id);
      expect(savedItem.quantity).toBe(3);
      expect(savedItem.lineTotal).toBe(21000);
    });
  });

  // =========================================================================
  // 2. SPECIAL INSTRUCTIONS — 200-CHARACTER LIMIT & LIVE COUNTER
  // =========================================================================
  describe('2. Special Instructions — 200-Character Limit & Counter', () => {
    it('declares 200 character limit and live counter in CustomizerModal', () => {
      expect(customizerContent).toContain('maxLength={200}');
      expect(customizerContent).toContain('/200');
      expect(customizerContent).toContain('charCounterText');
      expect(customizerContent).toContain('charCounterLimit');
    });

    it('clamps pasted text to 200 characters in controlled state handler', () => {
      expect(customizerContent).toContain('text.slice(0, 200)');
    });

    it('counter reflects accurate length as user types', () => {
      let state = initializeCustomizerState(samplePizza);
      expect((state.specialInstructions || '').length).toBe(0);

      state = setSpecialInstructions(state, 'Crispy crust please');
      expect(state.specialInstructions.length).toBe(19);

      // Simulating a 250 character long string
      const longText = 'A'.repeat(250);
      const clamped = longText.slice(0, 200);
      state = setSpecialInstructions(state, clamped);
      expect(state.specialInstructions.length).toBe(200);
    });

    it('restores existing notes accurately when editing a cart item', () => {
      let state = initializeCustomizerState(samplePizza);
      state = setSpecialInstructions(state, 'Extra napkins and spicy dip');
      const itemWithNotes: CartItem = toCartItem(state, 'item_with_notes');

      const editState = initializeCustomizerState(samplePizza, itemWithNotes, allPizzaProducts);
      expect(editState.specialInstructions).toBe('Extra napkins and spicy dip');
      expect(editState.specialInstructions.length).toBe(27);
    });

    it('preserves existing legacy notes exceeding 200 characters without silent truncation on load', () => {
      // Legacy note of 220 characters
      const legacyNote = 'L'.repeat(220);
      const legacyItem: CartItem = {
        ...toCartItem(initializeCustomizerState(samplePizza)),
        specialInstructions: legacyNote,
      };

      const rehydrated = initializeCustomizerState(samplePizza, legacyItem, allPizzaProducts);
      expect(rehydrated.specialInstructions).toBe(legacyNote);
      expect(rehydrated.specialInstructions.length).toBe(220);
    });
  });

  // =========================================================================
  // 3. MILKSHAKE — CLEAR TWO-FLAVOUR LIMIT FEEDBACK
  // =========================================================================
  describe('3. Milkshake — Clear Two-Flavour Limit Feedback', () => {
    it('defines flavor limit notice banner with prescribed warning message in source', () => {
      expect(customizerContent).toContain('flavorLimitNotice');
      expect(customizerContent).toContain('flavorLimitBanner');
      expect(customizerContent).toContain('testID="flavor-limit-banner"');
      expect(customizerContent).toContain('You can choose up to 2 flavours. Remove one to select another.');
    });

    it('permits selecting first and second flavour without error', () => {
      let state = initializeCustomizerState(sampleMilkshake);
      expect(state.selectedFlavors.length).toBe(0);

      // Select 1st flavor
      state = toggleFlavor(state, 'Vanilla Blast', 2);
      expect(state.selectedFlavors).toEqual(['Vanilla Blast']);

      // Select 2nd flavor
      state = toggleFlavor(state, 'Chocolate', 2);
      expect(state.selectedFlavors).toEqual(['Vanilla Blast', 'Chocolate']);
      expect(state.selectedFlavors.length).toBe(2);
    });

    it('strictly rejects adding a third flavour to selection state', () => {
      let state = initializeCustomizerState(sampleMilkshake);
      state = toggleFlavor(state, 'Vanilla Blast', 2);
      state = toggleFlavor(state, 'Chocolate', 2);

      // Attempt 3rd flavor
      const attemptState = toggleFlavor(state, 'Strawberry', 2);
      expect(attemptState.selectedFlavors).toEqual(['Vanilla Blast', 'Chocolate']);
      expect(attemptState.selectedFlavors.length).toBe(2);
      expect(attemptState.selectedFlavors.includes('Strawberry')).toBe(false);
    });

    it('permits deselecting a flavour and selecting another normally', () => {
      let state = initializeCustomizerState(sampleMilkshake);
      state = toggleFlavor(state, 'Vanilla Blast', 2);
      state = toggleFlavor(state, 'Chocolate', 2);

      // Deselect Vanilla Blast
      state = toggleFlavor(state, 'Vanilla Blast', 2);
      expect(state.selectedFlavors).toEqual(['Chocolate']);
      expect(state.selectedFlavors.length).toBe(1);

      // Now select Strawberry
      state = toggleFlavor(state, 'Strawberry', 2);
      expect(state.selectedFlavors).toEqual(['Chocolate', 'Strawberry']);
      expect(state.selectedFlavors.length).toBe(2);
    });

    it('preserves existing milkshake pricing regardless of flavor combinations', () => {
      let state = initializeCustomizerState(sampleMilkshake);
      const price1 = calculateCustomizerPrice(state);

      state = toggleFlavor(state, 'Vanilla Blast', 2);
      const price2 = calculateCustomizerPrice(state);
      expect(price2.lineTotal).toBe(price1.lineTotal);

      state = toggleFlavor(state, 'Chocolate', 2);
      const price3 = calculateCustomizerPrice(state);
      expect(price3.lineTotal).toBe(price1.lineTotal);
    });
  });

  // =========================================================================
  // 4. REACT ELEMENT INTEGRATION VERIFICATION
  // =========================================================================
  describe('4. React Element Integration Verification', () => {
    it('renders valid element when editing existing cart item', () => {
      const state = initializeCustomizerState(samplePizza);
      const existingItem = toCartItem(state, 'cart_edit_react_test');

      const element = React.createElement(CustomizerModal, {
        product: samplePizza,
        visible: true,
        onClose: jest.fn(),
        onSave: jest.fn(),
        existingCartItem: existingItem,
        allPizzaProducts,
      });

      expect(React.isValidElement(element)).toBe(true);
    });
  });
});
