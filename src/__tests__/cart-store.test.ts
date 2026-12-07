/**
 * Automated Tests: Local Cart Engine & Persistence
 */

import { CartStore, INITIAL_CART_STATE, CART_STORAGE_KEY } from '../domains/cart/cart-store';
import {
  SEEDED_PRODUCTS,
  PIZZA_SIZES,
  EXTRA_PIZZA_TOPPINGS,
  HALF_AND_HALF_OPTION_ID,
} from '../domains/catalog/catalog-repository';
import {
  initializeCustomizerState,
  selectSize,
  toggleOption,
  toggleHalfAndHalf,
  setHalfSecondaryProduct,
  setQuantity,
  toCartItem,
} from '../domains/customizer/customizer-engine';
import { PROVISIONAL_LANDMARKS } from '../domains/delivery/delivery-service';
import { orderService } from '../domains/order/order-service';
import { supabase } from '../config/supabase';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Product } from '../types/catalog';

describe('Local Cart Engine: Item Operations & Differentiation', () => {
  let cart: CartStore;
  const pizza = SEEDED_PRODUCTS[0]; // Sweet and Sour Pizza (₦7,000 base)
  const toppingsGroup = pizza.customizationGroups![0];

  beforeEach(async () => {
    await AsyncStorage.clear();
    cart = new CartStore();
    await cart.clearCart();
  });

  it('adds customized item to cart and calculates subtotal and estimated total', async () => {
    let state = initializeCustomizerState(pizza);
    state = selectSize(state, PIZZA_SIZES[2]); // Large (+₦3,000) -> ₦10,000
    state = toggleOption(state, toppingsGroup, EXTRA_PIZZA_TOPPINGS[0]); // Extra Beef (+₦1,000) -> ₦11,000
    state = setQuantity(state, 2); // 2x ₦11,000 = ₦22,000

    const item = toCartItem(state);
    await cart.addItem(item);

    const snapshot = cart.getState();
    expect(snapshot.items.length).toBe(1);
    expect(snapshot.itemCount).toBe(2);
    expect(snapshot.subtotal).toBe(22000);
    // Campus delivery fee: ₦500
    expect(snapshot.deliveryFee).toBe(500);
    expect(snapshot.estimatedTotal).toBe(22500);
  });

  it('increments quantity when identical configuration is added', async () => {
    let state = initializeCustomizerState(pizza);
    state = selectSize(state, PIZZA_SIZES[1]); // Standard
    const item1 = toCartItem(state);

    await cart.addItem(item1);
    expect(cart.getState().items.length).toBe(1);
    expect(cart.getState().items[0].quantity).toBe(1);

    // Add identical item again
    const item2 = toCartItem(state);
    await cart.addItem(item2);

    expect(cart.getState().items.length).toBe(1);
    expect(cart.getState().items[0].quantity).toBe(2);
    expect(cart.getState().subtotal).toBe(8500 * 2);
  });

  it('distinguishes different configurations of the same product', async () => {
    // Config A: Regular with Extra Beef
    let stateA = initializeCustomizerState(pizza);
    stateA = selectSize(stateA, PIZZA_SIZES[0]);
    stateA = toggleOption(stateA, toppingsGroup, EXTRA_PIZZA_TOPPINGS[0]);
    const itemA = toCartItem(stateA);

    // Config B: Large with Extra Cheese
    let stateB = initializeCustomizerState(pizza);
    stateB = selectSize(stateB, PIZZA_SIZES[2]);
    stateB = toggleOption(stateB, toppingsGroup, EXTRA_PIZZA_TOPPINGS[1]);
    const itemB = toCartItem(stateB);

    await cart.addItem(itemA);
    await cart.addItem(itemB);

    const snapshot = cart.getState();
    expect(snapshot.items.length).toBe(2);
    expect(snapshot.items[0].itemHash).not.toBe(snapshot.items[1].itemHash);
  });

  it('edits an existing cart item in-place', async () => {
    let state = initializeCustomizerState(pizza);
    state = selectSize(state, PIZZA_SIZES[0]); // Regular (₦7,000)
    const originalItem = toCartItem(state);
    await cart.addItem(originalItem);

    // Edit item to Large (+₦3,000) and Extra Chicken (+₦1,000)
    let updatedState = initializeCustomizerState(pizza, originalItem);
    updatedState = selectSize(updatedState, PIZZA_SIZES[2]); // Large
    updatedState = toggleOption(updatedState, toppingsGroup, EXTRA_PIZZA_TOPPINGS[2]); // Extra Chicken
    const updatedItem = toCartItem(updatedState, originalItem.id);

    await cart.updateItem(originalItem.id, updatedItem);

    const snapshot = cart.getState();
    expect(snapshot.items.length).toBe(1);
    expect(snapshot.items[0].id).toBe(originalItem.id);
    expect(snapshot.items[0].sizeName).toBe('Large');
    expect(snapshot.items[0].unitPrice).toBe(11000); // 7000 + 3000 + 1000
    expect(snapshot.subtotal).toBe(11000);
  });

  it('updates quantity and removes item when quantity reaches zero', async () => {
    const item = toCartItem(initializeCustomizerState(pizza));
    await cart.addItem(item);

    expect(cart.getState().items[0].quantity).toBe(1);

    await cart.updateQuantity(item.id, 5);
    expect(cart.getState().items[0].quantity).toBe(5);

    // Decrement to zero triggers removal
    await cart.updateQuantity(item.id, 0);
    expect(cart.getState().items.length).toBe(0);
    expect(cart.getState().subtotal).toBe(0);
  });

  it('removes item directly by ID', async () => {
    const item = toCartItem(initializeCustomizerState(pizza));
    await cart.addItem(item);
    expect(cart.getState().items.length).toBe(1);

    await cart.removeItem(item.id);
    expect(cart.getState().items.length).toBe(0);
  });
});

describe('Local Cart Engine: Fulfillment & Landmark Fees', () => {
  let cart: CartStore;
  const pizza = SEEDED_PRODUCTS[0];

  beforeEach(async () => {
    cart = new CartStore();
    await cart.clearCart();
    await cart.addItem(toCartItem(initializeCustomizerState(pizza)));
  });

  it('sets delivery fee to ₦0 when switching to pickup', async () => {
    await cart.setFulfillmentType('pickup');
    const snapshot = cart.getState();
    expect(snapshot.fulfillmentType).toBe('pickup');
    expect(snapshot.deliveryFee).toBe(0);
    expect(snapshot.estimatedTotal).toBe(snapshot.subtotal);
  });

  it('updates delivery fee based on selected UNILAG / Mainland landmark', async () => {
    await cart.setFulfillmentType('delivery');

    // UNILAG Campus (₦500)
    await cart.setLandmark(PROVISIONAL_LANDMARKS[0]);
    expect(cart.getState().deliveryFee).toBe(500);

    // Yaba (₦2,000)
    const yabaLandmark = PROVISIONAL_LANDMARKS.find((l) => l.name === 'Yaba')!;
    await cart.setLandmark(yabaLandmark);
    expect(cart.getState().deliveryFee).toBe(2000);
    expect(cart.getState().estimatedTotal).toBe(cart.getState().subtotal + 2000);

    // Surulere (₦3,500)
    const surulereLandmark = PROVISIONAL_LANDMARKS.find((l) => l.name === 'Surulere')!;
    await cart.setLandmark(surulereLandmark);
    expect(cart.getState().deliveryFee).toBe(3500);
  });
});

describe('Local Cart Engine: Catalog Reconciliation & Stale Data', () => {
  let cart: CartStore;
  const pizza = SEEDED_PRODUCTS[0];

  beforeEach(async () => {
    await AsyncStorage.clear();
    cart = new CartStore();
    await cart.clearCart();
    await cart.addItem(toCartItem(initializeCustomizerState(pizza)));
  });

  it('flags cart as stale when a cart item becomes out of stock in fresh catalog', async () => {
    const updatedCatalog: Product[] = [
      {
        ...pizza,
        isAvailable: false, // Discontinued / out of stock
      },
    ];

    const result = await cart.reconcileWithCatalog(updatedCatalog);
    expect(result.hasChanges).toBe(true);
    expect(result.unavailableItems).toContain(pizza.name);

    const snapshot = cart.getState();
    expect(snapshot.isStale).toBe(true);
    expect(snapshot.staleReason).toContain('out of stock');
  });

  it('updates unit prices gracefully if catalog base price changes', async () => {
    const updatedCatalog: Product[] = [
      {
        ...pizza,
        basePrice: 8000, // Price updated from 7,000 to 8,000
      },
    ];

    const result = await cart.reconcileWithCatalog(updatedCatalog);
    expect(result.hasChanges).toBe(true);

    const snapshot = cart.getState();
    expect(snapshot.items[0].basePrice).toBe(8000);
    expect(snapshot.items[0].unitPrice).toBe(8000);
    expect(snapshot.subtotal).toBe(8000);
  });
});

describe('Local Cart Engine: Persistence', () => {
  it('persists cart state to AsyncStorage', async () => {
    const cart = new CartStore();
    await cart.clearCart();
    const item = toCartItem(initializeCustomizerState(SEEDED_PRODUCTS[0]));
    await cart.addItem(item);

    const storedData = await AsyncStorage.getItem(CART_STORAGE_KEY);
    expect(storedData).not.toBeNull();

    const parsed = JSON.parse(storedData!);
    expect(parsed.items.length).toBe(1);
    expect(parsed.items[0].productId).toBe(SEEDED_PRODUCTS[0].id);
  });
});

describe('Local Cart Engine: Legacy Half & Half Hydration & M1 Hardening', () => {
  const cheesePepperoni = SEEDED_PRODUCTS.find((p) => p.name === 'Cheese Pepperoni Pizza')!;
  const bbqChicken = SEEDED_PRODUCTS.find((p) => p.name === 'BBQ Chicken Pizza')!;
  const margherita = SEEDED_PRODUCTS.find((p) => p.name === 'Margherita Pizza')!;
  const burger = SEEDED_PRODUCTS.find((p) => p.name === 'Burger')!;
  const milkshake = SEEDED_PRODUCTS.find((p) => p.name === 'Milkshake')!;
  const largeSize = PIZZA_SIZES.find((s) => s.name === 'Large')!;
  const regularSize = PIZZA_SIZES.find((s) => s.name === 'Regular')!;
  const standardSize = PIZZA_SIZES.find((s) => s.name === 'Standard')!;
  const extraCheese = EXTRA_PIZZA_TOPPINGS.find((t) => t.name === 'Extra Cheese')!;

  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('deduplicates legacy HALF_AND_HALF_OPTION_ID + half-and-half-surcharge during offline loadFromStorage before catalog reconciliation', async () => {
    // Seed legacy persisted payload BEFORE M1 fix: mixed HALF_AND_HALF_OPTION_ID + half-and-half-surcharge
    // with inflated unitPrice/lineTotal (14,000 * 2 = 28,000 instead of 12,500 * 2 = 25,000)
    const legacyCartPayload = {
      ...INITIAL_CART_STATE,
      schemaVersion: 1,
      fulfillmentType: 'delivery',
      items: [
        {
          id: 'legacy-hh-item-1',
          itemHash: `${cheesePepperoni.id}|size:${largeSize.id}|opts:${extraCheese.id}|half:${bbqChicken.id}`,
          productId: cheesePepperoni.id,
          productName: cheesePepperoni.name,
          categorySlug: 'pizza',
          imageUrl: null,
          basePrice: cheesePepperoni.basePrice, // 7,000
          sizeId: largeSize.id,
          sizeName: largeSize.name, // Large -> +3,000 size, +1,500 Half & Half surcharge
          sizePrice: largeSize.sizeMultiplierPrice,
          customizations: [
            {
              optionId: HALF_AND_HALF_OPTION_ID,
              optionName: 'Half & Half Pizza',
              price: 1000,
            },
            {
              optionId: 'half-and-half-surcharge',
              optionName: `Half & Half (${bbqChicken.name})`,
              price: 1500,
            },
            {
              optionId: extraCheese.id,
              optionName: extraCheese.name,
              price: extraCheese.price, // 1,000
            },
          ],
          halfSecondaryFlavor: bbqChicken.name,
          quantity: 2,
          unitPrice: 14000, // Stale double-counted unitPrice
          lineTotal: 28000, // Stale double-counted lineTotal
        },
      ],
    };

    await AsyncStorage.setItem(CART_STORAGE_KEY, JSON.stringify(legacyCartPayload));

    // Offline cold start: instantiate fresh CartStore WITHOUT calling reconcileWithCatalog
    const coldCart = new CartStore();
    await coldCart.ensureLoaded();

    const state = coldCart.getState();
    expect(state.items).toHaveLength(1);
    const hydrated = state.items[0];

    // No double surcharge in unitPrice, lineTotal, subtotal, or estimatedTotal
    // Expected unit total: 7,000 + 3,000 + 1,000 + 1,500 = 12,500 -> lineTotal = 25,000
    expect(hydrated.unitPrice).toBe(12500);
    expect(hydrated.lineTotal).toBe(25000);
    expect(state.subtotal).toBe(25000);
    expect(state.estimatedTotal).toBe(25500); // +₦500 default UNILAG landmark

    // Exactly 1 Half & Half customization + Extra Cheese remain
    const hhEntries = hydrated.customizations.filter(
      (c) => c.optionId === HALF_AND_HALF_OPTION_ID || c.optionId.includes('half-and-half')
    );
    expect(hhEntries).toHaveLength(1);
    expect(hhEntries[0].price).toBe(1500);
    expect(hydrated.customizations.some((c) => c.optionId === extraCheese.id)).toBe(true);

    // Subsequent online reconciliation detects zero discrepancy
    const reconciliation = await coldCart.reconcileWithCatalog(SEEDED_PRODUCTS);
    expect(reconciliation.priceDifference).toBe(0);
    expect(reconciliation.hasChanges).toBe(false);
  });

  it('preserves primary and secondary Half & Half flavors and customizer round-trip state after hydration', async () => {
    const persisted = {
      schemaVersion: 2,
      state: {
        ...INITIAL_CART_STATE,
        items: [
          {
            id: 'hh-preserve-1',
            itemHash: 'hh-preserve-hash',
            productId: cheesePepperoni.id,
            productName: cheesePepperoni.name,
            categorySlug: 'pizza',
            imageUrl: null,
            basePrice: cheesePepperoni.basePrice,
            sizeId: largeSize.id,
            sizeName: 'Large',
            sizePrice: 3000,
            customizations: [
              { optionId: HALF_AND_HALF_OPTION_ID, optionName: 'Half & Half Pizza', price: 1500 },
              { optionId: 'half-and-half-surcharge', optionName: `Half & Half (${bbqChicken.name})`, price: 1500 },
            ],
            halfSecondaryFlavor: bbqChicken.name,
            quantity: 1,
            unitPrice: 13000,
            lineTotal: 13000,
            customizerSnapshot: {
              sizeId: largeSize.id,
              selectedOptionIds: [],
              isHalfAndHalf: true,
              halfSecondaryProductId: bbqChicken.id,
              halfSecondaryFlavor: bbqChicken.name,
            },
          },
        ],
      },
    };

    await AsyncStorage.setItem(CART_STORAGE_KEY, JSON.stringify(persisted));
    const cart = new CartStore();
    await cart.ensureLoaded();

    const item = cart.getState().items[0];
    expect(item.productName).toBe(cheesePepperoni.name);
    expect(item.halfSecondaryFlavor).toBe(bbqChicken.name);
    expect(item.customizerSnapshot?.isHalfAndHalf).toBe(true);
    expect(item.customizerSnapshot?.halfSecondaryProductId).toBe(bbqChicken.id);
    expect(item.unitPrice).toBe(11500);

    // Restoring in Customizer preserves isHalfAndHalf and resolves halfSecondaryProduct
    const restoredCustomizer = initializeCustomizerState(cheesePepperoni, item, SEEDED_PRODUCTS);
    expect(restoredCustomizer.isHalfAndHalf).toBe(true);
    expect(restoredCustomizer.halfSecondaryProduct?.id).toBe(bbqChicken.id);
    expect(restoredCustomizer.halfSecondaryProduct?.name).toBe(bbqChicken.name);
  });

  it('applies exact size-based Half & Half surcharges after hydration for Regular (+₦1,000), Standard (+₦1,000), and Large (+₦1,500)', async () => {
    const persisted = {
      schemaVersion: 1,
      items: [
        {
          id: 'hh-reg',
          productId: cheesePepperoni.id,
          productName: cheesePepperoni.name,
          basePrice: cheesePepperoni.basePrice,
          sizeId: regularSize.id,
          sizeName: 'Regular',
          sizePrice: 0,
          customizations: [
            { optionId: HALF_AND_HALF_OPTION_ID, optionName: 'Half & Half Pizza', price: 1500 }, // Wrong stale price for Regular
            { optionId: 'half-and-half-surcharge', optionName: `Half & Half (${margherita.name})`, price: 1000 },
          ],
          halfSecondaryFlavor: margherita.name,
          quantity: 1,
          unitPrice: 9500,
          lineTotal: 9500,
        },
        {
          id: 'hh-std',
          productId: cheesePepperoni.id,
          productName: cheesePepperoni.name,
          basePrice: cheesePepperoni.basePrice,
          sizeId: standardSize.id,
          sizeName: 'Standard',
          sizePrice: 1500,
          customizations: [
            { optionId: 'half-and-half-surcharge', optionName: `Half & Half (${bbqChicken.name})`, price: 1000 },
          ],
          halfSecondaryFlavor: bbqChicken.name,
          quantity: 1,
          unitPrice: 9500,
          lineTotal: 9500,
        },
        {
          id: 'hh-lrg',
          productId: cheesePepperoni.id,
          productName: cheesePepperoni.name,
          basePrice: cheesePepperoni.basePrice,
          sizeId: largeSize.id,
          sizeName: 'Large',
          sizePrice: 3000,
          customizations: [
            { optionId: HALF_AND_HALF_OPTION_ID, optionName: 'Half & Half Pizza', price: 1000 }, // Under-priced stale entry
          ],
          halfSecondaryFlavor: bbqChicken.name,
          quantity: 1,
          unitPrice: 11000,
          lineTotal: 11000,
        },
      ],
    };

    await AsyncStorage.setItem(CART_STORAGE_KEY, JSON.stringify(persisted));
    const cart = new CartStore();
    await cart.ensureLoaded();

    const items = cart.getState().items;
    expect(items[0].unitPrice).toBe(8000); // 7,000 + 0 + 1,000
    expect(items[1].unitPrice).toBe(9500); // 7,000 + 1,500 + 1,000
    expect(items[2].unitPrice).toBe(11500); // 7,000 + 3,000 + 1,500
    expect(cart.getState().subtotal).toBe(8000 + 9500 + 11500);
  });

  it('safely hydrates legacy persisted entries with malformed or missing optional fields without crashing or losing valid Half & Half data', async () => {
    const legacyMalformedPayload = {
      schemaVersion: 1,
      fulfillmentType: 'invalid_mode',
      deliveryAddress: 12345,
      items: [
        // 1. Missing top-level halfSecondaryFlavor + malformed null/bad customization entries,
        //    recoverable via customizerSnapshot & duplicate Half entries
        {
          productId: cheesePepperoni.id,
          productName: cheesePepperoni.name,
          basePrice: cheesePepperoni.basePrice,
          sizeId: largeSize.id,
          sizeName: 'Large',
          sizePrice: 3000,
          customizations: [
            null,
            { optionName: 'Missing ID entry', price: 999 },
            { optionId: HALF_AND_HALF_OPTION_ID, optionName: 'Half & Half Pizza', price: NaN },
            { optionId: 'half-and-half-surcharge', optionName: `Half & Half (${margherita.name})`, price: 1500 },
            { optionId: extraCheese.id, optionName: extraCheese.name, price: 1000 },
          ],
          flavors: 'not-an-array-corrupt-string',
          quantity: 1,
          unitPrice: 15000,
          customizerSnapshot: {
            isHalfAndHalf: true,
            halfSecondaryFlavor: margherita.name,
          },
        },
        // 2. Missing BOTH halfSecondaryFlavor AND customizerSnapshot, only HALF_AND_HALF_OPTION_ID + flavor in parentheses
        {
          id: 'legacy-label-only',
          productId: cheesePepperoni.id,
          productName: cheesePepperoni.name,
          basePrice: cheesePepperoni.basePrice,
          sizeName: 'Regular',
          sizePrice: 0,
          customizations: [
            { optionId: HALF_AND_HALF_OPTION_ID, optionName: `Half & Half (${bbqChicken.name})`, price: 1000 },
          ],
          quantity: 1,
        },
        // 3. HALF_AND_HALF_OPTION_ID only without any secondary flavor anywhere -> preserves single UUID cleanly
        {
          id: 'legacy-uuid-only',
          productId: cheesePepperoni.id,
          productName: cheesePepperoni.name,
          basePrice: cheesePepperoni.basePrice,
          sizeName: 'Regular',
          sizePrice: 0,
          customizations: [
            { optionId: HALF_AND_HALF_OPTION_ID, optionName: 'Half & Half Pizza', price: 1000 },
            { optionId: 'half-and-half-duplicate', optionName: 'Half & Half Pizza', price: 1000 },
          ],
          quantity: 1,
        },
        // 4. Item missing customizations field entirely
        {
          id: 'missing-customizations',
          productId: burger.id,
          productName: burger.name,
          basePrice: burger.basePrice,
          quantity: 2,
        },
      ],
    };

    await AsyncStorage.setItem(CART_STORAGE_KEY, JSON.stringify(legacyMalformedPayload));
    const cart = new CartStore();
    await cart.ensureLoaded();

    const state = cart.getState();
    expect(state.fulfillmentType).toBe('delivery'); // Safe fallback
    expect(state.items).toHaveLength(4);

    // Item 1: recovered secondary flavor + stripped null/corrupt customization + deduped surcharge
    expect(state.items[0].id).toBeTruthy();
    expect(state.items[0].halfSecondaryFlavor).toBe(margherita.name);
    expect(state.items[0].flavors).toBeUndefined();
    expect(state.items[0].unitPrice).toBe(12500); // 7000 + 3000 + 1000 + 1500
    expect(state.items[0].customizations).toHaveLength(2);

    // Item 2: recovered flavor from parenthesized label
    expect(state.items[1].halfSecondaryFlavor).toBe(bbqChicken.name);
    expect(state.items[1].unitPrice).toBe(8000);

    // Item 3: kept strictly one HALF_AND_HALF_OPTION_ID entry without wiping item or double charging
    const uuidOnlyEntries = state.items[2].customizations.filter((c) => c.optionId === HALF_AND_HALF_OPTION_ID);
    expect(uuidOnlyEntries).toHaveLength(1);
    expect(state.items[2].customizations).toHaveLength(1);
    expect(state.items[2].unitPrice).toBe(8000);

    // Item 4: safely hydrated normal item without customizations array
    expect(state.items[3].customizations).toEqual([]);
    expect(state.items[3].lineTotal).toBe(7000);
  });

  it('hydrates normal products without altering prices, quantities, flavors, or options', async () => {
    const burgerItem = toCartItem(setQuantity(initializeCustomizerState(burger), 3));
    const milkshakeState = initializeCustomizerState(milkshake);
    const milkshakeItem = toCartItem({ ...milkshakeState, selectedFlavors: ['Vanilla', 'Strawberry'] });

    let pizzaState = initializeCustomizerState(cheesePepperoni);
    pizzaState = selectSize(pizzaState, standardSize);
    pizzaState = toggleOption(pizzaState, cheesePepperoni.customizationGroups![0], extraCheese);
    const normalPizzaItem = toCartItem(pizzaState);

    const payload = {
      ...INITIAL_CART_STATE,
      schemaVersion: 2,
      fulfillmentType: 'pickup',
      items: [burgerItem, milkshakeItem, normalPizzaItem],
    };

    await AsyncStorage.setItem(CART_STORAGE_KEY, JSON.stringify(payload));
    const cart = new CartStore();
    await cart.ensureLoaded();

    const state = cart.getState();
    expect(state.items).toHaveLength(3);
    expect(state.items[0].unitPrice).toBe(burgerItem.unitPrice);
    expect(state.items[0].lineTotal).toBe(burgerItem.lineTotal);
    expect(state.items[1].flavors).toEqual(['Vanilla', 'Strawberry']);
    expect(state.items[1].unitPrice).toBe(milkshakeItem.unitPrice);
    expect(state.items[2].customizations).toHaveLength(1);
    expect(state.items[2].unitPrice).toBe(normalPizzaItem.unitPrice);
    expect(state.subtotal).toBe(burgerItem.lineTotal + milkshakeItem.lineTotal + normalPizzaItem.lineTotal);
  });

  it('deduplicates and recalculates Half & Half options correctly on updateItem and re-hydration', async () => {
    const cart = new CartStore();
    await cart.clearCart();

    let state = initializeCustomizerState(cheesePepperoni);
    state = selectSize(state, regularSize);
    state = toggleHalfAndHalf(state, true);
    state = setHalfSecondaryProduct(state, margherita);
    const original = toCartItem(state);
    await cart.addItem(original);
    expect(cart.getState().items[0].unitPrice).toBe(8000);

    // Edit in-place to Large with Extra Cheese AND mixed duplicate Half & Half entries
    let editedState = initializeCustomizerState(cheesePepperoni, original, SEEDED_PRODUCTS);
    editedState = selectSize(editedState, largeSize);
    editedState = toggleOption(editedState, cheesePepperoni.customizationGroups![0], extraCheese);
    editedState = setHalfSecondaryProduct(editedState, bbqChicken);
    const edited = toCartItem(editedState, original.id);
    const editedWithDuplicate = {
      ...edited,
      customizations: [
        { optionId: HALF_AND_HALF_OPTION_ID, optionName: 'Half & Half Pizza', price: 1000 },
        ...edited.customizations,
      ],
      unitPrice: 14000, // Caller passes stale/inflated unitPrice
      lineTotal: 14000,
    };

    await cart.updateItem(original.id, editedWithDuplicate);

    const updated = cart.getState().items[0];
    expect(updated.id).toBe(original.id);
    expect(updated.halfSecondaryFlavor).toBe(bbqChicken.name);
    expect(updated.unitPrice).toBe(12500);
    expect(updated.lineTotal).toBe(12500);
    expect(cart.getState().subtotal).toBe(12500);

    // Verify idempotency when reloaded from AsyncStorage on subsequent cold boot
    const rebootedCart = new CartStore();
    await rebootedCart.ensureLoaded();
    expect(rebootedCart.getState().items[0].unitPrice).toBe(12500);
    expect(rebootedCart.getState().subtotal).toBe(12500);
  });

  it('submits clean single HALF_AND_HALF_OPTION_ID RPC payload and exact authoritative total from offline-hydrated cart', async () => {
    const persistedLegacy = {
      ...INITIAL_CART_STATE,
      schemaVersion: 1,
      fulfillmentType: 'delivery',
      deliveryAddress: 'Moremi Hall, Room 204',
      items: [
        {
          id: 'hh-rpc-1',
          itemHash: 'hh-rpc-hash',
          productId: cheesePepperoni.id,
          productName: cheesePepperoni.name,
          categorySlug: 'pizza',
          basePrice: cheesePepperoni.basePrice, // 7,000
          sizeId: largeSize.id,
          sizeName: 'Large',
          sizePrice: largeSize.sizeMultiplierPrice, // 3,000
          customizations: [
            { optionId: HALF_AND_HALF_OPTION_ID, optionName: 'Half & Half Pizza', price: 1500 },
            { optionId: 'half-and-half-surcharge', optionName: `Half & Half (${bbqChicken.name})`, price: 1500 },
            { optionId: extraCheese.id, optionName: extraCheese.name, price: extraCheese.price }, // 1,000
          ],
          halfSecondaryFlavor: bbqChicken.name,
          quantity: 2,
          unitPrice: 14000, // Inflated legacy persisted unitPrice
          lineTotal: 28000,
        },
      ],
    };

    await AsyncStorage.setItem(CART_STORAGE_KEY, JSON.stringify(persistedLegacy));
    const hydratedCart = new CartStore();
    await hydratedCart.ensureLoaded();

    const snapshot = hydratedCart.getState();
    // 2 * (7,000 + 3,000 + 1,000 + 1,500) = 25,000 subtotal + 500 delivery = 25,500
    expect(snapshot.estimatedTotal).toBe(25500);

    const rpcSpy = jest.spyOn(supabase, 'rpc').mockResolvedValueOnce({
      data: {
        success: true,
        order_id: 'ord-hydrated-hh-1',
        order_number: 'AYP-20261205-1001',
        receipt_token: 'rcpt-hydrated-hh-1',
        subtotal: 25000,
        delivery_fee: 500,
        total: 25500,
        total_in_kobo: 2550000,
        status: 'PENDING_PAYMENT',
      },
      error: null,
    } as any);

    const result = await orderService.createAuthoritativeOrder(snapshot, {
      customerName: 'Tunde Adebayo',
      customerPhone: '08012345678',
      customerEmail: 'tunde@unilag.edu.ng',
    });

    expect(result.success).toBe(true);
    expect(result.total).toBe(25500);
    expect(result.totalInKobo).toBe(2550000);
    expect(rpcSpy).toHaveBeenCalledTimes(1);

    const rpcPayload = rpcSpy.mock.calls[0][1] as any;
    expect(rpcPayload.p_items).toHaveLength(1);
    expect(rpcPayload.p_items[0].half_secondary_flavor).toBe(bbqChicken.name);
    // Must contain extraCheese + strictly ONE HALF_AND_HALF_OPTION_ID (55555555-5555-5555-5555-555555555505)
    expect(rpcPayload.p_items[0].customizations).toHaveLength(2);
    expect(rpcPayload.p_items[0].customizations).toContainEqual({ option_id: extraCheese.id });
    expect(rpcPayload.p_items[0].customizations).toContainEqual({ option_id: HALF_AND_HALF_OPTION_ID });
  });
});
