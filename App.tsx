import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Platform,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts } from 'expo-font';
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

// Keep native splash screen visible until initial app data is ready
SplashScreen.preventAutoHideAsync().catch(() => {
  /* Ignore unhandled rejection in web/test environments */
});
import { Colors } from './src/constants/colors';
import { Brand } from './src/constants/brand';
import { FoodImages } from './src/constants/images';
import { Product, ProductCategory, isProductInCategory, normalizeCategorySlug } from './src/types/catalog';
import { catalogRepository } from './src/domains/catalog/catalog-repository';
import { cartStore, INITIAL_CART_STATE } from './src/domains/cart/cart-store';
import { CartState, CartItem } from './src/domains/cart/cart-types';
import { CustomerProfile } from './src/domains/customer/customer-types';
import { CategoryBar } from './src/components/CategoryBar';
import { ProductCard } from './src/components/ProductCard';
import { ProductDetailModal } from './src/components/ProductDetailModal';
import { CustomizerModal } from './src/components/CustomizerModal';
import { CartView } from './src/components/CartView';
import { CheckoutModal } from './src/components/CheckoutModal';
import { PaystackPaymentModal } from './src/components/PaystackPaymentModal';
import { orderService } from './src/domains/order/order-service';
import { isPaidOrderStatus } from './src/domains/order/order-status';
import { Order, OrderStatus } from './src/types/order';
import { KitchenDisplaySystem } from './src/components/KitchenDisplaySystem';
import { OrderTrackingModal } from './src/components/OrderTrackingModal';
import { BottomTabBar, CustomerTab } from './src/components/BottomTabBar';
import { HomeScreen } from './src/components/HomeScreen';
import { DEFAULT_PROMOTIONAL_BENEFITS } from './src/components/PromotionalCarousel';
import { MenuScreen } from './src/components/MenuScreen';
import { AccountScreen } from './src/components/AccountScreen';
import { OrdersScreen } from './src/components/OrdersScreen';
import { LandmarkPickerModal } from './src/components/LandmarkPickerModal';
import { NavigationDrawer } from './src/components/NavigationDrawer';
import { AuthModal } from './src/components/AuthModal';
import { SavedAddressesModal } from './src/components/SavedAddressesModal';
import { SupportModal } from './src/components/SupportModal';
import { PromotionsModal } from './src/components/PromotionsModal';
import { BrandedLaunchScreen } from './src/components/BrandedLaunchScreen';
import { FontFamilies, Palette, Radius, Shadows, Spacing, Typography } from './src/theme';
import { AYIcon } from './src/components/ui';
import { isProductDirectAddEligible } from './src/domains/catalog/catalog-repository';
import { initializeCustomizerState, toCartItem } from './src/domains/customizer/customizer-engine';
import {
  GuestReceiptStore,
  GuestReceiptRecord,
  ReceiptOwnershipMetadata,
  ReceiptOwnershipScope,
  buildReceiptSessionContext,
  filterReceiptsForSession,
  validateReceiptOwnership,
} from './src/domains/order/guest-receipt-store';
import {
  fetchAuthenticatedRole,
  fetchCurrentCustomerProfile,
  isStaffRole,
  signOutUser,
  subscribeAuthState,
  subscribeCustomerProfile,
  createPasswordRecoveryDeduplicator,
  completePasswordRecoveryFromUrl,
  hasActiveCustomerAuthSession,
  abandonTemporaryRecoverySession,
  subscribePasswordRecovery,
} from './src/domains/auth/auth-service';
import { createPasswordRecoveryFlowCoordinator } from './src/domains/auth/password-recovery';
import { UserRole } from './src/types/auth';
import { DeliveryLandmark } from './src/types/delivery';
import { deliveryPricingEngine } from './src/domains/delivery/delivery-pricing-engine';
import { notificationService } from './src/domains/notifications/notification-service';
import { isOperationsApp } from './src/config/app-variant';
import { validateEnvironmentConfig } from './src/config/env';
import { OperationsApp } from './src/components/ops/OperationsApp';
import { filterProducts } from './src/utils/productSearch';
import {
  clearPendingPaymentContext,
  createPaystackCallbackDeduplicator,
  doesActiveCheckoutMatchCallback,
  handleExternalPaystackCallbackUrl,
  type ActiveCheckoutPaymentContext,
} from './src/domains/payment/paystack-deep-link';

const BrandLogo = require('./assets/brand-logo.png');

export const BOTTOM_TAB_BAR_BASE_HEIGHT = 65; // paddingTop (8dp) + tab stack (~57dp incl. label & indicator)
export const FLOATING_CART_BAR_CLEARANCE = 8; // visual clearance above BottomTabBar top border

/**
 * Computes the dynamic `bottom` offset for the docked cart bar inside SafeAreaView
 * (whose bottom edge is excluded so BottomTabBar owns Math.max(insets.bottom, 12)).
 * Prevents double-counting safe-area padding while ensuring zero overlap on Android
 * gesture bars and deep home-indicator devices.
 */
export function getFloatingCartBarBottom(bottomInset: number): number {
  const safeBottomInset = Number.isFinite(bottomInset) ? Math.max(0, bottomInset) : 0;
  const tabBarHeight = BOTTOM_TAB_BAR_BASE_HEIGHT + Math.max(safeBottomInset, 12);
  return tabBarHeight + FLOATING_CART_BAR_CLEARANCE;
}

export interface DockedFloatingCartBarProps {
  itemCount: number;
  estimatedTotal: number;
  onPress: () => void;
}

export const DockedFloatingCartBar: React.FC<DockedFloatingCartBarProps> = ({
  itemCount,
  estimatedTotal,
  onPress,
}) => {
  const insets = useSafeAreaInsets();
  const bottomOffset = getFloatingCartBarBottom(insets.bottom);

  return (
    <View
      style={[styles.floatingCartBarContainer, { bottom: bottomOffset }]}
      pointerEvents="box-none"
      testID="floating-cart-bar-container"
    >
      <TouchableOpacity
        style={styles.floatingCartBar}
        onPress={onPress}
        activeOpacity={0.9}
        accessibilityRole="button"
        accessibilityLabel={`View cart with ${itemCount} items, total ₦${estimatedTotal.toLocaleString()}`}
        testID="floating-cart-bar"
      >
        <View style={styles.floatingCartLeft}>
          <View style={styles.floatingCartBadge}>
            <Text style={styles.floatingCartBadgeText}>
              {itemCount}
            </Text>
          </View>
          <Text style={styles.floatingCartLabel}>View Cart</Text>
        </View>
        <View style={styles.floatingCartRight}>
          <Text style={styles.floatingCartTotal}>
            ₦{estimatedTotal.toLocaleString()}
          </Text>
          <AYIcon name="arrow_forward" size={16} color={Palette.goldenOrange} />
        </View>
      </TouchableOpacity>
    </View>
  );
};

export function resolveRuntimeFontsReady(
  fontsLoaded: boolean,
  fontError: Error | null | undefined,
  fontLoadTimedOut: boolean
): boolean {
  return Boolean(fontsLoaded || fontError || fontLoadTimedOut);
}

export function CustomerApp() {
  const envValidation = validateEnvironmentConfig();
  if (!envValidation.valid) {
    return <EnvironmentConfigurationErrorScreen errors={envValidation.errors} />;
  }
  return <CustomerAppContent />;
}

function CustomerAppContent() {
  const [fontsLoaded, fontError] = useFonts({
    [FontFamilies.displaySemiBold]: require('./assets/fonts/PlayfairDisplay-SemiBold.ttf'),
  });
  const [fontLoadTimedOut, setFontLoadTimedOut] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<CustomerTab>('home');
  const [searchFocusRequestId, setSearchFocusRequestId] = useState<number>(0);
  const [isCartOpen, setIsCartOpen] = useState<boolean>(false);
  const [isKitchenMode, setIsKitchenMode] = useState<boolean>(
    () => typeof window !== 'undefined' && window.location?.pathname === '/kitchen'
  );
  const [authenticatedRole, setAuthenticatedRole] = useState<UserRole | null>(null);
  const [customerProfile, setCustomerProfile] = useState<CustomerProfile | null>(null);
  const [guestOrders, setGuestOrders] = useState<GuestReceiptRecord[]>([]);
  const [categories, setCategories] = useState<ProductCategory[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [isLaunchScreenActive, setIsLaunchScreenActive] = useState<boolean>(true);
  const [isAppReady, setIsAppReady] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategorySlug, setSelectedCategorySlug] = useState('all');
  const [landmarkPickerVisible, setLandmarkPickerVisible] = useState(false);
  const [homePromoSlideIndex, setHomePromoSlideIndex] = useState<number>(0);
  const [homePromoBenefitIndex, setHomePromoBenefitIndex] = useState<number>(0);
  const [isDrawerOpen, setIsDrawerOpen] = useState<boolean>(false);
  const [savedAddressesVisible, setSavedAddressesVisible] = useState<boolean>(false);
  const [supportModalVisible, setSupportModalVisible] = useState<boolean>(false);
  const [promotionsModalVisible, setPromotionsModalVisible] = useState<boolean>(false);
  const [authModalVisible, setAuthModalVisible] = useState<boolean>(false);
  const [authModalMode, setAuthModalMode] = useState<'signin' | 'signup' | 'recovery'>('signin');
  const [authModalSessionKey, setAuthModalSessionKey] = useState<number>(0);
  const [hasRecoverySession, setHasRecoverySession] = useState<boolean>(false);
  const [recoveryErrorBanner, setRecoveryErrorBanner] = useState<string | null>(null);
  const passwordRecoveryDeduplicatorRef = useRef(createPasswordRecoveryDeduplicator());
  const passwordRecoveryCoordinatorRef = useRef(createPasswordRecoveryFlowCoordinator());
  const authModalVisibleRef = useRef(false);
  const authModalModeRef = useRef<'signin' | 'signup' | 'recovery'>('signin');
  const menuScrollViewRef = useRef<any>(null);
  const menuSearchInputRef = useRef<any>(null);
  const lastHandledSearchFocusIdRef = useRef<number>(0);

  // Fail-open runtime font timeout so splash transition never stalls if font loading errors/hangs
  useEffect(() => {
    if (fontsLoaded || fontError) return;
    const timer = setTimeout(() => {
      setFontLoadTimedOut(true);
    }, 2500);
    return () => clearTimeout(timer);
  }, [fontsLoaded, fontError]);

  const areFontsReady = resolveRuntimeFontsReady(fontsLoaded, fontError, fontLoadTimedOut);

  // Focus Menu search input only when explicitly triggered from a Search entry interaction
  useEffect(() => {
    if (
      activeTab !== 'menu' ||
      isCartOpen ||
      searchFocusRequestId === 0 ||
      searchFocusRequestId === lastHandledSearchFocusIdRef.current
    ) {
      return;
    }

    lastHandledSearchFocusIdRef.current = searchFocusRequestId;
    const focusTimer = setTimeout(
      () => {
        menuSearchInputRef.current?.focus?.();
      },
      Platform.OS === 'android' ? 80 : 40
    );

    return () => clearTimeout(focusTimer);
  }, [activeTab, isCartOpen, searchFocusRequestId]);

  // Auto-advance homepage promotional hero banner (Carousel A) every 5 seconds when active on Home tab
  useEffect(() => {
    if (activeTab !== 'home' || isCartOpen || !isAppReady) return;
    const interval = setInterval(() => {
      setHomePromoSlideIndex((prev) => (prev + 1) % 3);
    }, 5000);
    return () => clearInterval(interval);
  }, [activeTab, isCartOpen, isAppReady, homePromoSlideIndex]);

  // Auto-advance homepage promotional offers carousel (Carousel B) every 6 seconds when active on Home tab
  useEffect(() => {
    if (activeTab !== 'home' || isCartOpen || !isAppReady) return;
    const interval = setInterval(() => {
      setHomePromoBenefitIndex((prev) => (prev + 1) % DEFAULT_PROMOTIONAL_BENEFITS.length);
    }, 6000);
    return () => clearInterval(interval);
  }, [activeTab, isCartOpen, isAppReady, homePromoBenefitIndex]);

  // Modals state
  const [selectedProductForDetail, setSelectedProductForDetail] = useState<Product | null>(null);
  const [customizerProduct, setCustomizerProduct] = useState<Product | null>(null);
  const [editingCartItem, setEditingCartItem] = useState<CartItem | undefined>(undefined);
  const [checkoutVisible, setCheckoutVisible] = useState(false);
  const [paystackParams, setPaystackParams] = useState<{
    orderId: string;
    orderNumber: string;
    receiptToken: string;
    ownershipScope?: ReceiptOwnershipScope;
    ownerCustomerId?: string | null;
    amount: number;
    amountInKobo: number;
    email: string;
    customerName: string;
    customerPhone: string;
  } | null>(null);
  const [selectedOrderForTracking, setSelectedOrderForTracking] = useState<{
    orderId: string;
    receiptToken: string;
  } | null>(null);
  const trackingTransitioningOrderIdRef = useRef<string | null>(null);
  const completedTrackingOrderIdsRef = useRef<Set<string>>(new Set());
  const [externalPaymentCallback, setExternalPaymentCallback] = useState<{
    nonce: number;
    reference: string | null;
  } | null>(null);
  const paystackCallbackDeduplicatorRef = useRef(createPaystackCallbackDeduplicator());
  const checkoutVisibleRef = useRef(false);
  const activeCheckoutPaymentRef = useRef<ActiveCheckoutPaymentContext | null>(null);
  const hasAuthenticatedSessionRef = useRef(false);
  const hasRecoverySessionRef = useRef(false);
  const isTemporaryRecoverySessionRef = useRef(false);
  const handlePaymentSuccessRef = useRef<
    ((result: {
      orderId: string;
      orderNumber: string;
      paymentReference: string;
      receiptToken?: string;
    }) => Promise<boolean>) | null
  >(null);

  // Cart subscription state
  const [cartState, setCartState] = useState<CartState>(INITIAL_CART_STATE);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Refresh profile
  const refreshCustomer = useCallback(async (): Promise<CustomerProfile | null> => {
    const prof = await fetchCurrentCustomerProfile();
    setCustomerProfile(prof);
    const role = await fetchAuthenticatedRole();
    setAuthenticatedRole(role);
    if (prof) {
      notificationService.syncTokenOnAuth();
    }
    return prof;
  }, []);

  // Ensure customer profile is refreshed whenever navigating to Account tab
  useEffect(() => {
    if (activeTab === 'account') {
      refreshCustomer();
    }
  }, [activeTab, refreshCustomer]);

  // Load catalog and session on mount
  useEffect(() => {
    let isMounted = true;

    // Safety timeout: guarantee launch screen always transitions even on network hang/outage (10s max)
    const safetyTimer = setTimeout(() => {
      if (isMounted) {
        setIsAppReady(true);
        setLoading(false);
      }
    }, 10000);

    async function loadCatalog() {
      try {
        setLoading(true);
        const [cats, prods] = await Promise.all([
          catalogRepository.getCategories(),
          catalogRepository.getProducts({ includeUnavailable: true }),
          deliveryPricingEngine.initialize().catch((err) => {
            console.warn('Failed to sync delivery pricing from DB:', err);
            return null;
          }),
        ]);

        if (isMounted) {
          setCategories(cats);
          setProducts(prods);
          await cartStore.reconcileWithCatalog(prods);
        }
      } catch (err) {
        console.warn('Error loading catalog:', err);
      } finally {
        if (isMounted) {
          setLoading(false);
          setIsAppReady(true);
        }
      }
    }

    loadCatalog();

    // Load session-scoped receipts on mount (fail-closed for legacy/cross-session records)
    GuestReceiptStore.getVisibleReceiptsForSession(null).then((records: GuestReceiptRecord[]) => {
      if (isMounted) setGuestOrders(records);
    });

    // Subscribe to auth state changes and fetch profile
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refreshCustomer();

    const authSub = subscribeAuthState((role) => {
      if (isMounted) {
        setAuthenticatedRole(role);
        refreshCustomer();
        if (!isStaffRole(role)) {
          setIsKitchenMode(false);
          if (typeof window !== 'undefined' && window.location?.pathname === '/kitchen' && window.history?.pushState) {
            window.history.pushState({}, '', '/');
          }
        }
      }
    });

    const profSub = subscribeCustomerProfile((prof) => {
      if (isMounted) {
        setCustomerProfile(prof);
      }
    });

    // Track raw auth session independently of CustomerProfile loading state (P427)
    hasActiveCustomerAuthSession().then((hasSession) => {
      if (isMounted && hasSession) {
        hasAuthenticatedSessionRef.current = true;
      }
    });

    const recoverySub = subscribePasswordRecovery({
      onRecoveryEvent: () => {
        if (!isMounted) return;
        const isRecoveryUiActive =
          hasRecoverySessionRef.current &&
          authModalVisibleRef.current &&
          authModalModeRef.current === 'recovery';
        const decision = passwordRecoveryCoordinatorRef.current.shouldProcessAuthRecoveryEvent(
          isRecoveryUiActive
        );
        if (!decision.accept) return;
        isTemporaryRecoverySessionRef.current = !hasAuthenticatedSessionRef.current;
        hasRecoverySessionRef.current = true;
        setHasRecoverySession(true);
        setRecoveryErrorBanner(null);
        setAuthModalMode('recovery');
        if (decision.shouldRemountModal) {
          setAuthModalSessionKey((k) => k + 1);
        }
        setAuthModalVisible(true);
      },
      onSignedOut: () => {
        if (!isMounted) return;
        hasAuthenticatedSessionRef.current = false;
        hasRecoverySessionRef.current = false;
        isTemporaryRecoverySessionRef.current = false;
        passwordRecoveryCoordinatorRef.current.markSignedOut();
        setHasRecoverySession(false);
        setRecoveryErrorBanner(null);
      },
      onSessionStateChange: (hasSession) => {
        if (isMounted) {
          hasAuthenticatedSessionRef.current = hasSession;
        }
      },
    });

    // Subscribe to persistent cart store
    const unsubscribeCart = cartStore.subscribe((newState) => {
      if (isMounted) {
        setCartState(newState);
      }
    });

    return () => {
      isMounted = false;
      clearTimeout(safetyTimer);
      unsubscribeCart();
      authSub.unsubscribe();
      profSub.unsubscribe();
      recoverySub.unsubscribe();
    };
  }, [refreshCustomer]);

  // Filter products by selected category and search term with expanded multi-token discovery
  const filteredProducts = useMemo(() => {
    return filterProducts(products, selectedCategorySlug, searchQuery);
  }, [products, selectedCategorySlug, searchQuery]);

  // Category selection that preserves active search query and scrolls catalog to top
  const handleSelectCategory = useCallback((slug: string) => {
    setSelectedCategorySlug(slug);
    menuScrollViewRef.current?.scrollTo({ y: 0, animated: false });
  }, []);

  // Pizzas list for Half & Half secondary flavor picker
  const pizzaProducts = useMemo(
    () => products.filter((p) => p.categorySlug === 'pizza'),
    [products]
  );

  const showToast = (message: string) => {
    setToastMessage(message);
    setTimeout(() => {
      setToastMessage(null);
    }, 2800);
  };

  const handleOpenCustomize = (product: Product, existingItem?: CartItem) => {
    setEditingCartItem(existingItem);
    setCustomizerProduct(product);
  };

  const handleQuickAdd = async (product: Product) => {
    if (!product.isAvailable) {
      showToast(`"${product.name}" is currently out of stock.`);
      return;
    }
    const state = initializeCustomizerState(product);
    const cartItem = toCartItem(state);
    await cartStore.addItem(cartItem);
    showToast(`Added 1x "${product.name}" to cart! 🛒`);
  };

  const handleActionOnProduct = async (product: Product) => {
    if (isProductDirectAddEligible(product)) {
      await handleQuickAdd(product);
    } else {
      handleOpenCustomize(product);
    }
  };

  const handleOpenProductSheet = (product: Product) => {
    handleOpenCustomize(product);
  };

  const handleSaveCustomization = async (item: CartItem) => {
    if (editingCartItem) {
      await cartStore.updateItem(editingCartItem.id, item);
      showToast(`Updated "${item.productName}" in cart! 🍕`);
    } else {
      await cartStore.addItem(item);
      showToast(`Added ${item.quantity}x "${item.productName}" to cart! 🛒`);
    }
    setEditingCartItem(undefined);
    setCustomizerProduct(null);
  };

  const handleEditCartItem = (item: CartItem) => {
    const originalProduct = products.find((p) => p.id === item.productId);
    if (originalProduct) {
      handleOpenCustomize(originalProduct, item);
    } else {
      Alert.alert('Notice', 'Product definition not found in current catalog.');
    }
  };

  // Synchronously drop stale cross-session receipts & reload when customer identity changes
  const activeCustomerId = customerProfile?.id ?? null;
  const activeReceiptSession = buildReceiptSessionContext(activeCustomerId);
  const visibleGuestOrders = filterReceiptsForSession(guestOrders, activeReceiptSession);

  useEffect(() => {
    let isCancelled = false;
    GuestReceiptStore.getVisibleReceiptsForSession(activeCustomerId).then((records) => {
      if (!isCancelled) {
        setGuestOrders(records);
      }
    });
    return () => {
      isCancelled = true;
    };
  }, [activeCustomerId]);

  const handleProceedToPayment = (orderParams: {
    orderId: string;
    orderNumber: string;
    receiptToken: string;
    amount: number;
    amountInKobo: number;
    email: string;
    customerName: string;
    customerPhone: string;
  }) => {
    setCheckoutVisible(false);
    setPaystackParams(orderParams);
  };

  const handlePaymentSuccess = async (result: {
    orderId: string;
    orderNumber: string;
    paymentReference: string;
    receiptToken?: string;
    ownershipScope?: ReceiptOwnershipScope;
    ownerCustomerId?: string | null;
  }): Promise<boolean> => {
    // 1. Guard against missing or invalid order identifiers
    if (!result || !result.orderId || typeof result.orderId !== 'string' || result.orderId.trim() === '') {
      console.warn('[handlePaymentSuccess] Rejected payment success: missing or invalid orderId', result);
      return false;
    }

    // 2. Synchronous deduplication: prevent concurrent or duplicate tracking launches per order
    if (
      selectedOrderForTracking?.orderId === result.orderId ||
      trackingTransitioningOrderIdRef.current === result.orderId ||
      completedTrackingOrderIdsRef.current.has(result.orderId)
    ) {
      return true;
    }

    trackingTransitioningOrderIdRef.current = result.orderId;

    try {
      // 3. Resolve active receipt token and captured/existing ownership (never from post-await customerProfile)
      let activeReceiptToken = result.receiptToken || paystackParams?.receiptToken || '';
      const existingRecord = await GuestReceiptStore.getReceipt(result.orderId);
      if (!activeReceiptToken && existingRecord?.receiptToken) {
        activeReceiptToken = existingRecord.receiptToken;
      }

      let verifiedOwnership: ReceiptOwnershipMetadata | null =
        validateReceiptOwnership({
          ownershipScope: result.ownershipScope ?? paystackParams?.ownershipScope,
          ownerCustomerId:
            result.ownershipScope !== undefined
              ? result.ownerCustomerId
              : paystackParams?.ownerCustomerId,
        }) ||
        validateReceiptOwnership({
          ownershipScope: existingRecord?.ownershipScope,
          ownerCustomerId: existingRecord?.ownerCustomerId,
        });

      // 4. Authoritative Order Validation: Confirm genuine paid status before clearing cart or tracking
      try {
        const authRes = await orderService.getOrderReceipt(result.orderId, activeReceiptToken);
        if (authRes.success && authRes.order) {
          if (!verifiedOwnership) {
            if (typeof authRes.order.customerId === 'string' && authRes.order.customerId.trim().length > 0) {
              verifiedOwnership = {
                ownershipScope: 'authenticated',
                ownerCustomerId: authRes.order.customerId.trim(),
              };
            } else if (authRes.order.customerId === null) {
              verifiedOwnership = { ownershipScope: 'guest', ownerCustomerId: null };
            }
          }

          if (!isPaidOrderStatus(authRes.order.status)) {
            console.warn('[handlePaymentSuccess] Order in database is not yet paid:', authRes.order.status);
            showToast('Payment processing... Please wait a moment.');
            return false;
          }
        }
      } catch {
        // Offline fallback: allow proceeding if authoritative edge verification already succeeded
      }

      // 5. Persist confirmed receipt in hardware-backed SecureStore ONLY when ownership is verified
      if (activeReceiptToken && verifiedOwnership) {
        await GuestReceiptStore.saveReceipt(
          result.orderId,
          result.orderNumber,
          activeReceiptToken,
          verifiedOwnership
        );
      }

      // 6. Close checkout/payment overlays & clear cart before opening tracking
      setPaystackParams(null);
      setCheckoutVisible(false);
      await clearPendingPaymentContext();
      await cartStore.clearCart();
      setIsCartOpen(false);

      // 7. Direct Post-Payment Tracking Hand-off (once per order)
      completedTrackingOrderIdsRef.current.add(result.orderId);
      setSelectedOrderForTracking({
        orderId: result.orderId,
        receiptToken: activeReceiptToken,
      });

      showToast(`Payment verified! Order #${result.orderNumber} confirmed! 🍕`);
      GuestReceiptStore.getVisibleReceiptsForSession(activeCustomerId).then(setGuestOrders);
      return true;
    } finally {
      if (trackingTransitioningOrderIdRef.current === result.orderId) {
        trackingTransitioningOrderIdRef.current = null;
      }
    }
  };

  useEffect(() => {
    checkoutVisibleRef.current = checkoutVisible;
    handlePaymentSuccessRef.current = handlePaymentSuccess;
    authModalVisibleRef.current = authModalVisible;
    authModalModeRef.current = authModalMode;
  });

  const handleActiveCheckoutPaymentContextChange = useCallback(
    (context: ActiveCheckoutPaymentContext | null) => {
      activeCheckoutPaymentRef.current = context;
    },
    []
  );

  const handleAbandonRecoverySession = useCallback(async () => {
    const shouldSignOut = isTemporaryRecoverySessionRef.current;
    hasRecoverySessionRef.current = false;
    isTemporaryRecoverySessionRef.current = false;
    passwordRecoveryCoordinatorRef.current.markRecoveryAbandoned();
    setHasRecoverySession(false);
    setRecoveryErrorBanner(null);
    if (shouldSignOut) {
      await abandonTemporaryRecoverySession(true);
      hasAuthenticatedSessionRef.current = false;
      await refreshCustomer();
    }
  }, [refreshCustomer]);

  // Global deep-link recovery listener (handles external Paystack Safari cold-start & foreground callbacks)
  useEffect(() => {
    let isMounted = true;

    const processIncomingUrl = async (incomingUrl?: string | null) => {
      if (!isMounted || !incomingUrl) return;

      // 1. Check password recovery deep link (`aypizza://reset-password`)
      const recoveryResult = await completePasswordRecoveryFromUrl(
        incomingUrl,
        passwordRecoveryDeduplicatorRef.current,
        { hadPreExistingSession: hasAuthenticatedSessionRef.current }
      );
      if (recoveryResult.matched) {
        if (!isMounted) return;
        const resolution =
          passwordRecoveryCoordinatorRef.current.resolveIncomingRecoveryUrlOutcome(recoveryResult);
        if (resolution.action === 'IGNORE') {
          return;
        }
        if (resolution.action === 'OPEN_RECOVERY_FORM') {
          hasAuthenticatedSessionRef.current = true;
        }
        isTemporaryRecoverySessionRef.current =
          resolution.hasRecoverySession && resolution.isTemporaryRecoverySession;
        hasRecoverySessionRef.current = resolution.hasRecoverySession;
        setHasRecoverySession(resolution.hasRecoverySession);
        setRecoveryErrorBanner(resolution.error);
        setAuthModalMode('recovery');
        setAuthModalSessionKey((k) => k + 1);
        setAuthModalVisible(true);
        return;
      }

      // 2. Check Paystack payment callback deep link (`aypizza://payment-callback`)
      const outcome = await handleExternalPaystackCallbackUrl({
        rawUrl: incomingUrl,
        deduplicator: paystackCallbackDeduplicatorRef.current,
        isActiveCheckoutHandling: (callbackReference) =>
          doesActiveCheckoutMatchCallback(
            checkoutVisibleRef.current ? activeCheckoutPaymentRef.current : null,
            callbackReference
          ),
        isOrderAlreadyCompleted: (orderId) => completedTrackingOrderIdsRef.current.has(orderId),
        onActiveCheckoutSignal: (signal) => {
          if (isMounted) {
            setExternalPaymentCallback(signal);
          }
        },
        onPaymentConfirmed: async (result) => {
          if (!isMounted || !handlePaymentSuccessRef.current) return false;
          return handlePaymentSuccessRef.current(result);
        },
      });

      if (!isMounted || !outcome.handled) return;

      if (
        outcome.reason === 'PENDING_SETTLEMENT' ||
        outcome.reason === 'FAILED_OR_CANCELLED' ||
        outcome.reason === 'AMBIGUOUS_OR_NETWORK_ERROR'
      ) {
        setActiveTab('orders');
        if (outcome.message) {
          showToast(outcome.message);
        }
      }
    };

    if (typeof Linking?.getInitialURL === 'function') {
      Linking.getInitialURL()
        .then((initialUrl) => {
          if (initialUrl) {
            void processIncomingUrl(initialUrl);
          }
        })
        .catch(() => {});
    }

    const urlSub =
      typeof Linking?.addEventListener === 'function'
        ? Linking.addEventListener('url', (event: { url?: string }) => {
            void processIncomingUrl(event?.url);
          })
        : null;

    return () => {
      isMounted = false;
      urlSub?.remove?.();
    };
  }, []);

  const handleAccountDeleted = useCallback(async () => {
    hasRecoverySessionRef.current = false;
    isTemporaryRecoverySessionRef.current = false;
    setHasRecoverySession(false);
    setRecoveryErrorBanner(null);
    setAuthModalVisible(false);
    setAuthModalMode('signin');
    const remainingReceipts = await GuestReceiptStore.getVisibleReceiptsForSession(null);
    setGuestOrders(remainingReceipts);
    await refreshCustomer();
  }, [refreshCustomer]);

  const handleDrawerSignOut = useCallback(() => {
    Alert.alert(
      'Sign Out',
      'Are you sure you want to sign out of AY Pizza?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Sign Out',
          style: 'destructive',
          onPress: async () => {
            setSelectedOrderForTracking(null);
            setGuestOrders((prev) => filterReceiptsForSession(prev, buildReceiptSessionContext(null)));
            await notificationService.deactivateCurrentToken('User Logged Out');
            await signOutUser();
            await refreshCustomer();
            showToast('Signed out of AY Pizza 👋');
          },
        },
      ]
    );
  }, [refreshCustomer]);

  // STAFF ROUTE: Dedicated /kitchen entry point with strict database RBAC gate
  if (isKitchenMode) {
    if (!isStaffRole(authenticatedRole)) {
      return (
        <SafeAreaProvider>
          <SafeAreaView style={styles.safeArea}>
            <StatusBar style="light" />
            <View style={styles.accessDeniedContainer}>
              <Text style={styles.accessDeniedIcon}>🔒</Text>
              <Text style={styles.accessDeniedTitle}>Staff Authorization Required</Text>
              <Text style={styles.accessDeniedSubtitle}>
                The Kitchen Display System (/kitchen) is strictly restricted to authenticated AY Pizza staff members (Kitchen, Counter, Manager, or Admin).
              </Text>
              <View style={styles.accessDeniedRoleCard}>
                <Text style={styles.accessDeniedRoleLabel}>Detected Identity</Text>
                <Text style={styles.accessDeniedRoleValue}>
                  {authenticatedRole ? authenticatedRole.toUpperCase() : 'ANONYMOUS / UNREGISTERED CUSTOMER'}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.returnMenuBtn}
                onPress={() => {
                  setIsKitchenMode(false);
                  if (typeof window !== 'undefined' && window.history?.pushState) {
                    window.history.pushState({}, '', '/');
                  }
                }}
                activeOpacity={0.8}
              >
                <Text style={styles.returnMenuBtnText}>← Return to Customer App</Text>
              </TouchableOpacity>
            </View>
          </SafeAreaView>
        </SafeAreaProvider>
      );
    }

    return (
      <SafeAreaProvider>
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
          <StatusBar style="light" />
          <KitchenDisplaySystem
            currentRole={authenticatedRole!}
            onClose={() => {
              setIsKitchenMode(false);
              if (typeof window !== 'undefined' && window.history?.pushState) {
                window.history.pushState({}, '', '/');
              }
            }}
          />
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <StatusBar style={isKitchenMode ? 'light' : isLaunchScreenActive ? 'light' : 'dark'} />

        {/* 1. TOP BRAND HEADER */}
        <View style={styles.topHeader}>
          <View style={styles.brandRow}>
            <View style={styles.brandHeaderLeft}>
                {/* 1. Accessible Hamburger Menu on top-left (>= 44dp touch target) */}
                <TouchableOpacity
                  style={styles.hamburgerBtn}
                  onPress={() => setIsDrawerOpen(true)}
                  activeOpacity={0.75}
                  accessibilityRole="button"
                  accessibilityLabel="Open navigation menu"
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  testID="hamburger-menu-btn"
                >
                  <AYIcon name="menu" size={20} color={Palette.chocolateBrown} />
                </TouchableOpacity>

                {/* 2. Official Brand Identity with Brand Logo */}
                <TouchableOpacity
                  style={styles.brandLogoRow}
                  onPress={() => {
                    setIsCartOpen(false);
                    setActiveTab('home');
                  }}
                  activeOpacity={0.9}
                  accessibilityRole="button"
                  accessibilityLabel="AY Pizza Home"
                  testID="brand-home-btn"
                >
                  <Image source={BrandLogo} style={styles.brandHeaderLogo} resizeMode="contain" />
                  <View style={styles.brandTitleColumn}>
                    <View style={styles.brandTitleRow}>
                      <Text style={styles.brandTitle}>{Brand.shortName}</Text>
                      <View style={styles.brandBadgeUnilag}>
                        <Text style={styles.brandBadgeUnilagText}>UNILAG</Text>
                      </View>
                    </View>
                  </View>
                </TouchableOpacity>
              </View>

            <View style={styles.headerRightActions}>
              {/* Staff Portal Badge (Strictly visible only if authenticated user is staff) */}
              {isStaffRole(authenticatedRole) && (
                <TouchableOpacity
                  style={styles.staffHeaderBadge}
                  onPress={() => {
                    setIsKitchenMode(true);
                    if (typeof window !== 'undefined' && window.history?.pushState) {
                      window.history.pushState({}, '', '/kitchen');
                    }
                  }}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="Kitchen Display System Staff Portal"
                >
                  <Text style={styles.staffHeaderBadgeText}>
                    👨‍🍳 Staff KDS
                  </Text>
                </TouchableOpacity>
              )}

              {/* Compact Header Cart Button with Tabular Count Badge on Right (>= 44dp touch target) */}
              <TouchableOpacity
                style={[styles.cartBadgeBtn, isCartOpen && styles.cartBadgeBtnActive]}
                onPress={() => setIsCartOpen(!isCartOpen)}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel={isCartOpen ? 'Close cart' : `Shopping cart with ${cartState.itemCount} items`}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                testID="cart-header-btn"
              >
                <AYIcon
                  name={isCartOpen ? 'close' : 'shopping_bag'}
                  size={19}
                  color={Palette.chocolateBrown}
                />
                {!isCartOpen && cartState.itemCount > 0 && (
                  <View style={styles.cartCountCircle}>
                    <Text style={styles.cartCountText}>{cartState.itemCount}</Text>
                  </View>
                )}
              </TouchableOpacity>
            </View>
          </View>

          {/* Global Toast Notification */}
          {toastMessage && (
            <View style={styles.toastContainer}>
              <Text style={styles.toastText}>{toastMessage}</Text>
            </View>
          )}
        </View>

        {/* 2. BODY CONTENT */}
        <View style={styles.mainContent}>
          {isCartOpen ? (
            /* DEDICATED CART VIEW */
            <CartView
              cartState={cartState}
              userId={customerProfile?.id}
              onClose={() => setIsCartOpen(false)}
              onExploreMenu={() => {
                setIsCartOpen(false);
                setActiveTab('menu');
              }}
              onEditItem={handleEditCartItem}
              onProceedToCheckout={() => setCheckoutVisible(true)}
              suggestedProducts={pizzaProducts.slice(0, 3)}
              onOpenCustomizer={(prod) => {
                setIsCartOpen(false);
                handleOpenCustomize(prod);
              }}
            />
          ) : activeTab === 'home' ? (
            /* TAB 1: HOME SCREEN */
            <HomeScreen
              customer={customerProfile}
              categories={categories}
              popularProducts={pizzaProducts}
              allProducts={products}
              fulfillmentType={cartState.fulfillmentType}
              selectedLandmark={cartState.selectedLandmark}
              activeOrders={visibleGuestOrders}
              selectedCategorySlug={selectedCategorySlug}
              onSelectCategory={(slug) => {
                handleSelectCategory(slug);
                setActiveTab('menu');
              }}
              onOpenSearch={() => {
                setIsCartOpen(false);
                setSearchFocusRequestId((prev) => prev + 1);
                setActiveTab('menu');
              }}
              onOpenProductDetail={handleOpenProductSheet}
              onOpenCustomizer={handleActionOnProduct}
              onTrackOrder={(orderId, receiptToken) =>
                setSelectedOrderForTracking({ orderId, receiptToken })
              }
              onOpenFulfillmentPicker={() => setLandmarkPickerVisible(true)}
              onExploreMenu={() => setActiveTab('menu')}
              onToggleFulfillmentType={(type) => {
                cartStore.setFulfillmentType(type);
                if (type === 'delivery' && !cartState.selectedLandmark) {
                  setLandmarkPickerVisible(true);
                }
              }}
              activeSlideIndex={homePromoSlideIndex}
              onSelectSlide={(idx) => setHomePromoSlideIndex(idx)}
              activePromoOfferIndex={homePromoBenefitIndex}
              onSelectPromoOfferIndex={(idx) => setHomePromoBenefitIndex(idx)}
              cartItemCount={cartState.itemCount}
              promotionalOffers={DEFAULT_PROMOTIONAL_BENEFITS}
              onSelectPromotionalOffer={(offer) => {
                if (offer.actionType === 'delivery') {
                  cartStore.setFulfillmentType('delivery');
                  if (!cartState.selectedLandmark) {
                    setLandmarkPickerVisible(true);
                  }
                } else if (offer.actionType === 'pickup') {
                  cartStore.setFulfillmentType('pickup');
                } else if (offer.actionType === 'category') {
                  handleSelectCategory(offer.categorySlug || 'pizza');
                  setActiveTab('menu');
                } else if (offer.actionType === 'menu') {
                  setActiveTab('menu');
                }
              }}
            />
          ) : activeTab === 'menu' ? (
            /* TAB 2: MENU CATALOG SCREEN */
            <MenuScreen
              categories={categories}
              products={products}
              filteredProducts={filteredProducts}
              selectedCategorySlug={selectedCategorySlug}
              searchQuery={searchQuery}
              loading={loading}
              cartItemCount={cartState.itemCount}
              onSelectCategory={handleSelectCategory}
              onChangeSearchQuery={setSearchQuery}
              onClearSearch={() => setSearchQuery('')}
              onOpenProductDetail={handleOpenProductSheet}
              onOpenCustomizer={handleActionOnProduct}
              scrollViewRef={menuScrollViewRef}
              searchInputRef={menuSearchInputRef}
            />
          ) : activeTab === 'orders' ? (
            /* TAB 3: CUSTOMER ORDERS SCREEN */
            <OrdersScreen
              userId={customerProfile?.id}
              catalogProducts={products}
              onExploreMenu={() => setActiveTab('menu')}
              onNavigateToCart={() => setIsCartOpen(true)}
            />
          ) : (
            /* TAB 4: CUSTOMER ACCOUNT SCREEN */
            <AccountScreen
              customer={customerProfile}
              onRefreshProfile={refreshCustomer}
              onAccountDeleted={handleAccountDeleted}
              onOpenKitchenDisplay={() => setIsKitchenMode(true)}
              onNavigateToOrders={() => setActiveTab('orders')}
              onNavigateToHome={() => setActiveTab('home')}
              suppressAuthModal={authModalVisible}
              onRecoveryRequested={() => {
                passwordRecoveryCoordinatorRef.current.resetForNewRecoveryRequest();
              }}
            />
          )}
        </View>

        {/* COMPACT DOCKED CART BAR (Safe-area aware above BottomTabBar without bulky FAB) */}
        {!isCartOpen && cartState.itemCount > 0 && (
          <DockedFloatingCartBar
            itemCount={cartState.itemCount}
            estimatedTotal={cartState.estimatedTotal}
            onPress={() => setIsCartOpen(true)}
          />
        )}

        {/* 3. PERSISTENT CUSTOMER BOTTOM NAVIGATION BAR */}
        {!isCartOpen && (
          <BottomTabBar
            activeTab={activeTab}
            onTabChange={(tab) => {
              setIsCartOpen(false);
              setActiveTab(tab);
            }}
            activeOrdersCount={visibleGuestOrders.length}
          />
        )}

        {/* PRODUCT DETAIL MODAL */}
        <ProductDetailModal
          product={selectedProductForDetail}
          visible={Boolean(selectedProductForDetail)}
          onClose={() => setSelectedProductForDetail(null)}
          onCustomize={async (prod) => {
            setSelectedProductForDetail(null);
            await handleActionOnProduct(prod);
          }}
        />

        {/* INTERACTIVE CUSTOMIZER MODAL */}
        <CustomizerModal
          product={customizerProduct}
          visible={Boolean(customizerProduct)}
          onClose={() => {
            setCustomizerProduct(null);
            setEditingCartItem(undefined);
          }}
          onSave={handleSaveCustomization}
          existingCartItem={editingCartItem}
          allPizzaProducts={pizzaProducts}
        />

        {/* CHECKOUT MODAL */}
        <CheckoutModal
          visible={checkoutVisible}
          cartState={cartState}
          customerProfile={customerProfile}
          onClose={() => setCheckoutVisible(false)}
          onProceedToPayment={handleProceedToPayment}
          onPaymentSuccess={handlePaymentSuccess}
          externalPaymentCallback={externalPaymentCallback}
          onActivePaymentContextChange={handleActiveCheckoutPaymentContextChange}
        />

        {/* PAYSTACK PAYMENT MODAL */}
        <PaystackPaymentModal
          visible={Boolean(paystackParams)}
          params={paystackParams}
          onClose={() => setPaystackParams(null)}
          onPaymentSuccess={handlePaymentSuccess}
        />

        {/* CUSTOMER ORDER TRACKING MODAL */}
        <OrderTrackingModal
          visible={Boolean(selectedOrderForTracking)}
          orderId={selectedOrderForTracking?.orderId || ''}
          receiptToken={selectedOrderForTracking?.receiptToken || ''}
          onClose={() => setSelectedOrderForTracking(null)}
        />

        {/* LANDMARK / FULFILLMENT PICKER MODAL */}
        <LandmarkPickerModal
          visible={landmarkPickerVisible}
          selectedLandmark={cartState.selectedLandmark}
          onSelectLandmark={(landmark: DeliveryLandmark) => {
            cartStore.setLandmark(landmark);
            showToast(`Delivery set to ${landmark.name}`);
          }}
          onClose={() => setLandmarkPickerVisible(false)}
        />

        {/* 1. HAMBURGER NAVIGATION DRAWER */}
        <NavigationDrawer
          visible={isDrawerOpen}
          onClose={() => setIsDrawerOpen(false)}
          customer={customerProfile}
          activeTab={activeTab}
          onNavigateHome={() => {
            setIsCartOpen(false);
            setActiveTab('home');
          }}
          onNavigateMenu={() => {
            setIsCartOpen(false);
            setActiveTab('menu');
          }}
          onNavigateOrders={() => {
            setIsCartOpen(false);
            setActiveTab('orders');
          }}
          onNavigateAccount={() => {
            setIsCartOpen(false);
            setActiveTab('account');
            refreshCustomer();
          }}
          onOpenAddresses={() => setSavedAddressesVisible(true)}
          onOpenSupport={() => setSupportModalVisible(true)}
          onOpenPromotions={() => setPromotionsModalVisible(true)}
          onOpenAuth={(mode) => {
            hasRecoverySessionRef.current = false;
            isTemporaryRecoverySessionRef.current = false;
            setHasRecoverySession(false);
            setRecoveryErrorBanner(null);
            setAuthModalMode(mode);
            setAuthModalSessionKey((k) => k + 1);
            setAuthModalVisible(true);
          }}
          onSignOut={handleDrawerSignOut}
          onOpenKitchenDisplay={() => setIsKitchenMode(true)}
          activeOrdersCount={visibleGuestOrders.length}
        />

        {/* 2. GLOBAL SAVED ADDRESSES MODAL (Accessible from Drawer) */}
        <SavedAddressesModal
          visible={savedAddressesVisible}
          userId={customerProfile?.id}
          onClose={() => setSavedAddressesVisible(false)}
          onSelectAddress={(addr) => {
            const landmark = deliveryPricingEngine.findLandmark(addr.landmarkId);
            if (landmark) {
              cartStore.setLandmark(landmark);
            }
            const fullAddr = addr.detailedAddress || addr.streetAddress || '';
            if (fullAddr) {
              cartStore.setDeliveryDetails(fullAddr, addr.deliveryNotes || undefined);
            }
            showToast(`Selected "${addr.title || addr.landmarkName || 'Campus'}" address`);
          }}
        />

        {/* 3. GLOBAL HELP & SUPPORT MODAL (Accessible from Drawer) */}
        <SupportModal
          visible={supportModalVisible}
          onClose={() => setSupportModalVisible(false)}
        />

        {/* 4. GLOBAL PROMOTIONS & OFFERS MODAL (Accessible from Drawer) */}
        <PromotionsModal
          visible={promotionsModalVisible}
          onClose={() => setPromotionsModalVisible(false)}
          onExploreMenu={(categorySlug) => {
            setPromotionsModalVisible(false);
            if (categorySlug && categorySlug !== 'all') {
              setSelectedCategorySlug(categorySlug);
            }
            setIsCartOpen(false);
            setActiveTab('menu');
          }}
        />

        {/* 5. GLOBAL AUTHENTICATION MODAL (Accessible from Drawer & Top Header) */}
        <AuthModal
          key={`auth-modal-${authModalMode}-${authModalSessionKey}`}
          visible={authModalVisible}
          initialMode={authModalMode}
          hasRecoverySession={hasRecoverySession}
          initialRecoveryError={recoveryErrorBanner}
          onClose={() => {
            setAuthModalVisible(false);
            hasRecoverySessionRef.current = false;
            isTemporaryRecoverySessionRef.current = false;
            setHasRecoverySession(false);
            setRecoveryErrorBanner(null);
          }}
          onSuccess={async () => {
            hasRecoverySessionRef.current = false;
            isTemporaryRecoverySessionRef.current = false;
            passwordRecoveryCoordinatorRef.current.resetForNewRecoveryRequest();
            setHasRecoverySession(false);
            setRecoveryErrorBanner(null);
            const prof = await refreshCustomer();
            if (prof?.fullName) {
              showToast(`Welcome back, ${prof.fullName}! 🍕`);
            } else {
              showToast('Welcome to AY Pizza! 🍕');
            }
          }}
          onRecoveryCompleted={async () => {
            hasRecoverySessionRef.current = false;
            isTemporaryRecoverySessionRef.current = false;
            passwordRecoveryCoordinatorRef.current.markRecoveryCompleted();
            setHasRecoverySession(false);
            setRecoveryErrorBanner(null);
            await refreshCustomer();
            showToast('Password updated successfully! 🔐');
          }}
          onRecoveryAbandoned={handleAbandonRecoverySession}
          onRecoveryRequested={() => {
            passwordRecoveryCoordinatorRef.current.resetForNewRecoveryRequest();
          }}
          onNavigateHome={() => {
            setActiveTab('home');
            setIsCartOpen(false);
          }}
        />
      </SafeAreaView>

      {/* STAGE 2: CUSTOM ANIMATED AY PIZZA BRAND INTRODUCTION */}
      {isLaunchScreenActive && (
        <BrandedLaunchScreen
          isAppReady={isAppReady && areFontsReady}
          onAnimationComplete={() => setIsLaunchScreenActive(false)}
        />
      )}
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Palette.canvasCream,
  },
  topHeader: {
    backgroundColor: Palette.cardWarmIvory,
    paddingHorizontal: Spacing.lg,
    paddingTop: Platform.select({ ios: Spacing.xs + 2, android: Spacing.sm, default: Spacing.xs + 2 }),
    paddingBottom: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Palette.hairlineWarm,
  },
  brandRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 44,
  },
  brandHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  hamburgerBtn: {
    width: 44,
    height: 44,
    borderRadius: Radius.smTight,
    backgroundColor: Palette.surfaceContainer,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    marginRight: Spacing.sm,
  },
  hamburgerIcon: {
    fontSize: 20,
    fontWeight: '800',
    color: Palette.chocolateBrown,
  },
  brandLogoRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  brandHeaderLogo: {
    width: 34,
    height: 34,
    borderRadius: Radius.xs + 2,
    marginRight: Spacing.xs + 2,
  },
  brandTitleColumn: {
    justifyContent: 'center',
  },
  brandTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  pizzaEmoji: {
    fontSize: 22,
    marginRight: 6,
  },
  brandTitle: {
    fontSize: 19,
    fontWeight: '900',
    color: Palette.primaryRed,
    letterSpacing: 0.5,
  },
  brandBadgeUnilag: {
    backgroundColor: Palette.goldenOrange,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: Radius.xs,
    marginLeft: 6,
  },
  brandBadgeUnilagText: {
    fontSize: 9,
    fontWeight: '900',
    color: Palette.brandCharcoal,
    letterSpacing: 0.5,
  },
  headerRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs + 2,
  },
  accountHeaderBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Palette.surfaceCream,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Palette.borderSubtle,
    marginRight: 8,
  },
  accountHeaderIcon: {
    fontSize: 16,
  },
  cartBadgeBtn: {
    width: 44,
    height: 44,
    borderRadius: Radius.smTight,
    backgroundColor: Palette.surfaceContainer,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    position: 'relative',
  },
  cartBadgeBtnActive: {
    backgroundColor: Palette.surfaceContainerHigh,
    borderColor: Palette.outline,
  },
  cartCountCircle: {
    position: 'absolute',
    top: -4,
    right: -4,
    backgroundColor: Palette.primaryRed,
    borderRadius: Radius.pill,
    minWidth: 19,
    height: 19,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 4,
    borderWidth: 1.5,
    borderColor: Palette.cardWarmIvory,
  },
  cartCountText: {
    ...Typography.monoSm,
    fontSize: 10,
    fontWeight: '800',
    color: '#FFFFFF',
    includeFontPadding: false,
  },
  staffHeaderBadge: {
    backgroundColor: Palette.statusSuccessBg,
    borderWidth: 1,
    borderColor: Palette.statusSuccess,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: Radius.sm,
    marginRight: 4,
  },
  staffHeaderBadgeText: {
    color: Palette.statusSuccess,
    fontSize: 11,
    fontWeight: '800',
  },
  toastContainer: {
    backgroundColor: Palette.brandCharcoal,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    borderRadius: Radius.md,
    marginTop: Spacing.sm,
    alignItems: 'center',
    ...Shadows.elevated,
  },
  toastText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  mainContent: {
    flex: 1,
  },
  tabContent: {
    flex: 1,
    backgroundColor: Colors.warmCream,
  },
  searchSection: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 6,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1.5,
    borderColor: 'rgba(39, 33, 31, 0.08)',
    shadowColor: '#27211F',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 1,
  },
  searchIcon: {
    fontSize: 14,
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    color: Colors.charcoal,
    fontSize: 14,
    padding: 0,
    fontWeight: '500',
  },
  clearSearchText: {
    color: Colors.textMuted,
    fontSize: 14,
    fontWeight: '700',
    paddingHorizontal: 6,
  },
  productListContent: {
    padding: 16,
    paddingBottom: 80,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 40,
  },
  loadingText: {
    color: Colors.charcoal,
    fontSize: 14,
    marginTop: 12,
    fontWeight: '600',
  },
  emptySearchContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 40,
  },
  emptySearchEmoji: {
    fontSize: 44,
    marginBottom: 12,
  },
  emptySearchTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: Colors.charcoal,
    marginBottom: 6,
  },
  emptySearchSubtitle: {
    fontSize: 13,
    color: Colors.textSecondary,
    textAlign: 'center',
    marginBottom: 16,
  },
  resetSearchBtn: {
    backgroundColor: Colors.primaryRed,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
  },
  resetSearchBtnText: {
    fontSize: 13,
    color: '#FFFFFF',
    fontWeight: '800',
  },
  floatingCartBarContainer: {
    position: 'absolute',
    bottom: 85, // Base fallback overridden dynamically by DockedFloatingCartBar via useSafeAreaInsets
    left: Spacing.lg,
    right: Spacing.lg,
    zIndex: 99,
  },
  floatingCartBar: {
    backgroundColor: Palette.chocolateBrown,
    borderRadius: Radius.button,
    minHeight: 46,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.14,
    shadowRadius: 6,
    elevation: 4,
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.35)',
  },
  floatingCartLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  floatingCartBadge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: Palette.primaryRed,
    paddingHorizontal: 5,
    justifyContent: 'center',
    alignItems: 'center',
  },
  floatingCartBadgeText: {
    ...Typography.monoSm,
    fontSize: 11,
    fontWeight: '800',
    color: '#FFFFFF',
    includeFontPadding: false,
  },
  floatingCartLabel: {
    ...Typography.labelLg,
    color: Palette.canvasCream,
    fontSize: 13.5,
    fontWeight: '700',
  },
  floatingCartRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  floatingCartTotal: {
    ...Typography.pricePrimary,
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '700',
  },
  accessDeniedContainer: {
    flex: 1,
    backgroundColor: Colors.warmCream,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  accessDeniedIcon: {
    fontSize: 54,
    marginBottom: 16,
  },
  accessDeniedTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: Colors.primaryRed,
    textAlign: 'center',
    marginBottom: 8,
  },
  accessDeniedSubtitle: {
    fontSize: 14,
    color: Colors.charcoal,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
    maxWidth: 420,
  },
  accessDeniedRoleCard: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 10,
    marginBottom: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(39, 33, 31, 0.1)',
  },
  accessDeniedRoleLabel: {
    fontSize: 11,
    color: Colors.textMuted,
    textTransform: 'uppercase',
    marginBottom: 4,
    fontWeight: '700',
  },
  accessDeniedRoleValue: {
    fontSize: 14,
    fontWeight: '900',
    color: Colors.charcoal,
  },
  returnMenuBtn: {
    backgroundColor: Colors.primaryRed,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 10,
  },
  returnMenuBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
});

function EnvironmentConfigurationErrorScreen({ errors }: { errors: string[] }) {
  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});
  }, []);

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.accessDeniedContainer} testID="env-config-error-screen">
        <Text style={styles.accessDeniedTitle}>Configuration Error</Text>
        <Text style={styles.accessDeniedSubtitle}>
          AY Pizza cannot start because this build has invalid or incomplete environment settings.
        </Text>
        <View style={styles.accessDeniedRoleCard}>
          {errors.map((err, idx) => (
            <Text key={idx} style={styles.accessDeniedSubtitle}>
              • {err}
            </Text>
          ))}
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

export default function App() {
  const envValidation = validateEnvironmentConfig();
  if (!envValidation.valid) {
    return <EnvironmentConfigurationErrorScreen errors={envValidation.errors} />;
  }
  if (isOperationsApp()) {
    return <OperationsApp />;
  }
  return <CustomerApp />;
}
