import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Image,
  Linking,
  AppState,
  AppStateStatus,
  BackHandler,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Config } from '../config/env';
import { Colors } from '../constants/colors';
import { Palette, Radius, Shadows, Spacing } from '../theme';
import { Brand } from '../constants/brand';
import { getProductImage } from '../constants/images';
import { CartState } from '../domains/cart/cart-types';
import { cartStore } from '../domains/cart/cart-store';
import {
  orderService,
  CustomerCheckoutDetails,
  AuthoritativePriceDiscrepancyError,
  PriceDiscrepancyDetails,
} from '../domains/order/order-service';
import { GuestReceiptStore } from '../domains/order/guest-receipt-store';
import { CustomerProfile, CustomerAddress } from '../domains/customer/customer-types';
import { customerService } from '../domains/customer/customer-service';
import { deliveryPricingEngine, PROVISIONAL_LANDMARKS } from '../domains/delivery/delivery-pricing-engine';
import { locationService } from '../domains/delivery/location-service';
import { paymentService } from '../domains/payment/payment-service';
import { isPaidOrderStatus } from '../domains/order/order-status';
import {
  getNextSettlementPollDelayMs,
  canRunThrottledVerification,
  APPSTATE_VERIFY_COOLDOWN_MS,
  SILENT_VERIFY_HEARTBEAT_INTERVAL_MS,
} from '../domains/payment/payment-monitoring';
import {
  savePendingPaymentContext,
  clearPendingPaymentContext,
  prepareExternalBrowserPaymentHandoff,
  type ActiveCheckoutPaymentContext,
} from '../domains/payment/paystack-deep-link';
import { SavedAddressesModal } from './SavedAddressesModal';
import { LandmarkPickerModal } from './LandmarkPickerModal';
import { PaystackWebViewModal } from './PaystackWebViewModal';
import { DeliveryLandmark } from '../types/delivery';
import { AYModalCloseButton } from './common/AYModalCloseButton';

export interface CheckoutModalProps {
  visible: boolean;
  cartState: CartState;
  customerProfile?: CustomerProfile | null;
  onClose: () => void;
  onProceedToPayment?: (orderParams: {
    orderId: string;
    orderNumber: string;
    receiptToken: string;
    amount: number;
    amountInKobo: number;
    email: string;
    customerName: string;
    customerPhone: string;
  }) => void;
  onPaymentSuccess?: (result: {
    orderId: string;
    orderNumber: string;
    paymentReference: string;
    receiptToken?: string;
  }) => void | boolean | Promise<boolean | void>;
  externalPaymentCallback?: { nonce: number; reference: string | null } | null;
  onActivePaymentContextChange?: (context: ActiveCheckoutPaymentContext | null) => void;
}

export interface CreatedOrderParams {
  orderId: string;
  orderNumber: string;
  receiptToken: string;
  amount: number;
  amountInKobo: number;
  email: string;
  customerName: string;
  customerPhone: string;
}

export const CheckoutModal: React.FC<CheckoutModalProps> = ({
  visible,
  cartState,
  customerProfile,
  onClose,
  onProceedToPayment,
  onPaymentSuccess,
  externalPaymentCallback,
  onActivePaymentContextChange,
}) => {
  const insets = useSafeAreaInsets();

  // Workflow state: 1 = Single-Sheet Checkout (Review & Details), 2 = Review alias, 3 = Payment
  const [checkoutStep, setCheckoutStep] = useState<1 | 2 | 3>(1);

  // Customer Contact & Location form state
  const [customerName, setCustomerName] = useState(customerProfile?.fullName || '');
  const [customerPhone, setCustomerPhone] = useState(customerProfile?.phone || '');
  const [customerEmail, setCustomerEmail] = useState(customerProfile?.email || '');
  const [deliveryNotes, setDeliveryNotes] = useState(cartState.deliveryNotes || '');
  const [isSubmittingOrder, setIsSubmittingOrder] = useState(false);
  const [locatingGps, setLocatingGps] = useState(false);
  const [gpsNote, setGpsNote] = useState<string | null>(null);

  // Address & Landmark Sub-modals
  const [savedAddresses, setSavedAddresses] = useState<CustomerAddress[]>([]);
  const [savedAddressesModalVisible, setSavedAddressesModalVisible] = useState(false);
  const [landmarkPickerVisible, setLandmarkPickerVisible] = useState(false);

  // Discrepancy State
  const [discrepancyNotice, setDiscrepancyNotice] = useState<PriceDiscrepancyDetails | null>(null);

  // Payment State
  const [createdOrderParams, setCreatedOrderParams] = useState<CreatedOrderParams | null>(null);
  const [paymentReference, setPaymentReference] = useState<string>('');
  const [authorizationUrl, setAuthorizationUrl] = useState<string>('');
  const [isWebViewVisible, setIsWebViewVisible] = useState(false);
  const [isPaystackLaunched, setIsPaystackLaunched] = useState(false);
  const [isInitializingPayment, setIsInitializingPayment] = useState(false);
  const [isVerifyingPayment, setIsVerifyingPayment] = useState(false);
  const [isSimulatingStaging, setIsSimulatingStaging] = useState(false);
  const [paymentInitError, setPaymentInitError] = useState<string | null>(null);
  const [ambiguousPaymentNotice, setAmbiguousPaymentNotice] = useState<string | null>(null);

  const isDelivery = cartState.fulfillmentType === 'delivery';
  const gpsRequestIdRef = useRef(0);
  const paymentSucceededRef = useRef(false);
  const isTransitioningToTrackingRef = useRef(false);
  const isVerifyInFlightRef = useRef(false);
  const lastVerifyAttemptAtRef = useRef(0);
  const handledExternalCallbackNonceRef = useRef(0);

  // Address selection helper
  const handleSelectAddress = useCallback(async (addr: CustomerAddress) => {
    gpsRequestIdRef.current++;
    const activeLms = deliveryPricingEngine.getActiveLandmarks();
    const matchedLm = activeLms.find((l) => l.id === addr.landmarkId);
    if (matchedLm) {
      await cartStore.setLandmark(matchedLm);
    }
    await cartStore.setDeliveryDetails(addr.detailedAddress, addr.deliveryNotes || '');
    if (addr.contactPhone) setCustomerPhone((prev) => prev || addr.contactPhone);
    if (addr.deliveryNotes) setDeliveryNotes(addr.deliveryNotes);
  }, []);

  // Pre-fill profile info if customer is logged in
  useEffect(() => {
    if (!visible) {
      gpsRequestIdRef.current++;
      paymentSucceededRef.current = false;
      isTransitioningToTrackingRef.current = false;
      isVerifyInFlightRef.current = false;
      lastVerifyAttemptAtRef.current = 0;
      handledExternalCallbackNonceRef.current = 0;
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setCheckoutStep(1);
      setCreatedOrderParams(null);
      setPaymentReference('');
      setAuthorizationUrl('');
      setIsWebViewVisible(false);
      setIsPaystackLaunched(false);
      setPaymentInitError(null);
      setAmbiguousPaymentNotice(null);
      setDiscrepancyNotice(null);
      setIsSimulatingStaging(false);
      return;
    }

    // Refresh live delivery tariffs from database
    deliveryPricingEngine.initialize().then(() => {
      const activeLms = deliveryPricingEngine.getActiveLandmarks();
      if (cartState.selectedLandmark) {
        const liveLm = activeLms.find((l) => l.id === cartState.selectedLandmark?.id);
        if (liveLm && liveLm.fee !== cartState.selectedLandmark.fee) {
          cartStore.setLandmark(liveLm);
        }
      }
    }).catch(() => {});

    if (customerProfile) {
      if (customerProfile.fullName) setCustomerName((prev) => prev || customerProfile.fullName || '');
      if (customerProfile.phone) setCustomerPhone((prev) => prev || customerProfile.phone || '');
      if (customerProfile.email) setCustomerEmail((prev) => prev || customerProfile.email || '');

      customerService.getAddresses(customerProfile.id).then((res) => {
        if (res.success && res.addresses) {
          setSavedAddresses(res.addresses);
          if (isDelivery && !cartState.deliveryAddress.trim() && res.addresses.length > 0) {
            const defaultAddr = res.addresses.find((a) => a.isDefault) || res.addresses[0];
            handleSelectAddress(defaultAddr);
          }
        }
      }).catch(() => {});
    }
  }, [customerProfile, visible, isDelivery, cartState.deliveryAddress, cartState.selectedLandmark, handleSelectAddress]);

  // Optional GPS Location Assist (Non-mandatory helper)
  const handleGpsAssist = async () => {
    const reqId = ++gpsRequestIdRef.current;
    try {
      setLocatingGps(true);
      setGpsNote(null);
      const activeLms = deliveryPricingEngine.getActiveLandmarks();
      const baseLandmarks = activeLms.length > 0 ? activeLms : PROVISIONAL_LANDMARKS;
      const result = await locationService.assistAddressSelection(baseLandmarks);

      if (reqId !== gpsRequestIdRef.current) {
        return; // User manually selected an address/landmark or initiated a newer request
      }

      if (result.success && result.suggestedLandmark) {
        await cartStore.setLandmark(result.suggestedLandmark);
        const prefix = result.isLastKnown
          ? `Recent location (~${result.ageSeconds ?? 0}s ago)`
          : 'GPS detected';
        setGpsNote(
          `${prefix}: ${result.suggestedLandmark.name} (~${result.distanceFromStoreKm} km from AY Pizza)`
        );
      } else {
        Alert.alert(
          'GPS Location Optional',
          result.error || 'Could not determine GPS coordinates. Please select your landmark manually.'
        );
      }
    } catch {
      if (reqId !== gpsRequestIdRef.current) return;
      Alert.alert(
        'Location Notice',
        'Device location is optional. You can easily choose your landmark and address manually.'
      );
    } finally {
      if (reqId === gpsRequestIdRef.current) {
        setLocatingGps(false);
      }
    }
  };

  // Comprehensive Checkout Validation
  const validateStage1 = (): boolean => {
    if (!customerName.trim()) {
      Alert.alert('Required Field', 'Please enter your full name.');
      return false;
    }
    const cleanPhone = customerPhone.replace(/[^0-9]/g, '');
    if (cleanPhone.length < 10) {
      Alert.alert('Invalid Phone', 'Please enter a valid phone number (at least 10 digits).');
      return false;
    }
    if (customerEmail.trim() && !customerEmail.includes('@')) {
      Alert.alert('Invalid Email', 'Please enter a valid email address.');
      return false;
    }
    if (isDelivery) {
      if (!cartState.selectedLandmark || !cartState.selectedLandmark.isActive) {
        Alert.alert('Delivery Landmark Required', 'Please select a valid delivery landmark for this order.');
        return false;
      }
      if (!cartState.deliveryAddress || cartState.deliveryAddress.trim().length === 0) {
        Alert.alert('Delivery Address Required', 'Please enter your room number, hostel, or delivery location.');
        return false;
      }
    }
    return true;
  };

  // Initialize Paystack session for Payment Stage
  const initializePaymentSession = useCallback(async (params: CreatedOrderParams) => {
    if (isInitializingPayment) return;
    try {
      setIsInitializingPayment(true);
      setPaymentInitError(null);
      setAmbiguousPaymentNotice(null);

      const initResult = await paymentService.initializePayment({
        orderId: params.orderId,
        orderNumber: params.orderNumber,
        amount: params.amount,
        amountInKobo: params.amountInKobo,
        email: params.email,
        receiptToken: params.receiptToken,
        customerName: params.customerName,
        customerPhone: params.customerPhone,
      });

      if (initResult.success) {
        setPaymentReference(initResult.reference);
        setAuthorizationUrl(initResult.authorizationUrl || '');
        if (initResult.reference) {
          const ctxSaveRes = await savePendingPaymentContext({
            orderId: params.orderId,
            orderNumber: params.orderNumber,
            reference: initResult.reference,
          });
          if (!ctxSaveRes.success) {
            setAmbiguousPaymentNotice(
              'Notice: External-browser payment recovery storage is unavailable on this device. Please complete payment inside the in-app Paystack view or verify status here.'
            );
          }
        }
      } else {
        setPaymentInitError(initResult.error || 'Failed to initialize Paystack session.');
      }
    } catch (err: any) {
      setPaymentInitError(err.message || 'Error connecting to payment provider.');
    } finally {
      setIsInitializingPayment(false);
    }
  }, [isInitializingPayment]);

  // Primary Single-Sheet Checkout Action: Creates authoritative order and proceeds to payment
  const handleCreateOrderAndProceedToPayment = async () => {
    if (isSubmittingOrder) return;
    if (!validateStage1()) {
      return;
    }

    // Duplicate Order Prevention: If order was already created for this session, reuse it!
    if (createdOrderParams && createdOrderParams.orderId) {
      setCheckoutStep(3);
      if (!paymentReference || !authorizationUrl) {
        await initializePaymentSession(createdOrderParams);
      }
      return;
    }

    try {
      setIsSubmittingOrder(true);
      setDiscrepancyNotice(null);

      const customerDetails: CustomerCheckoutDetails = {
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        customerEmail: customerEmail.trim() || undefined,
        deliveryNotes: deliveryNotes.trim() || undefined,
      };

      const result = await orderService.createAuthoritativeOrder(cartState, customerDetails);

      if (result.success) {
        let finalReceiptToken = result.receiptToken;

        if (finalReceiptToken) {
          await GuestReceiptStore.saveReceipt(result.orderId, result.orderNumber, finalReceiptToken);
        } else {
          const stored = await GuestReceiptStore.getReceipt(result.orderId);
          if (stored?.receiptToken) {
            finalReceiptToken = stored.receiptToken;
          }
        }

        if (!finalReceiptToken) {
          Alert.alert(
            'Order Already Received',
            `Order #${result.orderNumber} is already recorded in the restaurant system. Please contact AY Pizza stand opposite King Jaja Hall with your phone number (${customerDetails.customerPhone}).`
          );
          return;
        }

        const params: CreatedOrderParams = {
          orderId: result.orderId,
          orderNumber: result.orderNumber,
          receiptToken: finalReceiptToken,
          amount: result.total,
          amountInKobo: result.totalInKobo,
          email: customerDetails.customerEmail || 'guest@aypizza.ng',
          customerName: customerDetails.customerName,
          customerPhone: customerDetails.customerPhone,
        };

        setCreatedOrderParams(params);
        setCheckoutStep(3);
        await initializePaymentSession(params);
      }
    } catch (err: any) {
      if (err instanceof AuthoritativePriceDiscrepancyError) {
        setDiscrepancyNotice(err.details || {
          clientEstimated: err.clientEstimated,
          serverAuthoritative: err.serverAuthoritative,
          variance: err.variance,
          clientSubtotal: cartState.subtotal,
          serverSubtotal: err.serverAuthoritative - cartState.deliveryFee,
          clientDeliveryFee: cartState.deliveryFee,
          serverDeliveryFee: cartState.deliveryFee,
          orderId: '',
          orderNumber: '',
          receiptToken: '',
          totalInKobo: Math.round(err.serverAuthoritative * 100),
          status: 'PENDING_PAYMENT',
        });
      } else {
        Alert.alert('Checkout Error', err.message || 'Failed to initialize order.');
      }
    } finally {
      setIsSubmittingOrder(false);
    }
  };

  // Customer accepts authoritative price discrepancy
  const handleAcceptPriceDiscrepancy = async () => {
    if (!discrepancyNotice) return;

    try {
      setIsSubmittingOrder(true);

      const customerDetails: CustomerCheckoutDetails = {
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        customerEmail: customerEmail.trim() || undefined,
        deliveryNotes: deliveryNotes.trim() || undefined,
      };

      if (discrepancyNotice.orderId && discrepancyNotice.receiptToken) {
        await GuestReceiptStore.saveReceipt(
          discrepancyNotice.orderId,
          discrepancyNotice.orderNumber,
          discrepancyNotice.receiptToken
        );

        const params: CreatedOrderParams = {
          orderId: discrepancyNotice.orderId,
          orderNumber: discrepancyNotice.orderNumber,
          receiptToken: discrepancyNotice.receiptToken,
          amount: discrepancyNotice.serverAuthoritative,
          amountInKobo: discrepancyNotice.totalInKobo,
          email: customerDetails.customerEmail || 'guest@aypizza.ng',
          customerName: customerDetails.customerName,
          customerPhone: customerDetails.customerPhone,
        };

        setCreatedOrderParams(params);
        setDiscrepancyNotice(null);
        setCheckoutStep(3);
        await initializePaymentSession(params);
      } else {
        const result = await orderService.createAuthoritativeOrder(cartState, customerDetails, {
          acceptedAuthoritativeTotal: discrepancyNotice.serverAuthoritative,
        });

        if (result.success && result.receiptToken) {
          await GuestReceiptStore.saveReceipt(result.orderId, result.orderNumber, result.receiptToken);

          const params: CreatedOrderParams = {
            orderId: result.orderId,
            orderNumber: result.orderNumber,
            receiptToken: result.receiptToken,
            amount: result.total,
            amountInKobo: result.totalInKobo,
            email: customerDetails.customerEmail || 'guest@aypizza.ng',
            customerName: customerDetails.customerName,
            customerPhone: customerDetails.customerPhone,
          };

          setCreatedOrderParams(params);
          setDiscrepancyNotice(null);
          setCheckoutStep(3);
          await initializePaymentSession(params);
        }
      }
    } catch (err: any) {
      Alert.alert('Checkout Error', err.message || 'Failed to proceed with updated pricing.');
    } finally {
      setIsSubmittingOrder(false);
    }
  };

  // Customer rejects authoritative price discrepancy
  const handleRejectPriceDiscrepancy = () => {
    setDiscrepancyNotice(null);
    onClose();
  };

  // Launch Paystack hosted checkout inside dedicated in-app WebView modal
  const handleLaunchPaystackCheckout = () => {
    if (!authorizationUrl || !/^https:\/\/checkout\.paystack\.com\//i.test(authorizationUrl)) {
      Alert.alert(
        'Invalid Checkout URL',
        'Paystack session is invalid or not yet ready. Please wait a moment or tap Retry Session.'
      );
      return;
    }

    setAmbiguousPaymentNotice(null);
    setIsWebViewVisible(true);
  };

  // Explicit external browser fallback when requested by customer from WebView
  const handleOpenPaystackInBrowserFallback = useCallback(async (targetUrl?: string) => {
    const urlToOpen = targetUrl || authorizationUrl;
    if (!urlToOpen || !/^https:\/\/checkout\.paystack\.com\//i.test(urlToOpen)) {
      Alert.alert(
        'Invalid Checkout URL',
        'Paystack session is invalid or not yet ready. Please wait a moment or tap Retry Session.'
      );
      return;
    }

    try {
      const handoff = await prepareExternalBrowserPaymentHandoff({
        orderId: createdOrderParams?.orderId,
        orderNumber: createdOrderParams?.orderNumber,
        reference: paymentReference,
      });
      if (!handoff.allowed) {
        const noticeMsg =
          'Could not save local payment recovery context before leaving the app. To prevent unrecoverable payments, external browser checkout was stopped — please complete payment inside the in-app Paystack view.';
        setAmbiguousPaymentNotice(noticeMsg);
        Alert.alert('External Browser Checkout Blocked', noticeMsg);
        return;
      }
      setIsWebViewVisible(false);
      setIsPaystackLaunched(true);
      await Linking.openURL(urlToOpen);
    } catch (err: any) {
      Alert.alert(
        'Unable to Open Browser',
        err.message || 'Could not open Paystack checkout. Please verify device internet access.'
      );
    }
  }, [authorizationUrl, createdOrderParams, paymentReference]);

  // Unified transition helper: confirms authoritative handoff, closes WebView first, then closes CheckoutModal
  const completePaidOrderTransition = useCallback(
    async (paidReference?: string): Promise<boolean> => {
      if (!createdOrderParams) return false;
      if (paymentSucceededRef.current) return false;
      if (isTransitioningToTrackingRef.current) return false;

      isTransitioningToTrackingRef.current = true;
      try {
        // 1. Always close nested WebView modal before root tracking transition to prevent Android modal freeze
        setIsWebViewVisible(false);
        setIsPaystackLaunched(false);

        const resolvedRef =
          paidReference || paymentReference || `ay_ref_${createdOrderParams.orderNumber}`;

        let handoffConfirmed = true;
        if (onPaymentSuccess) {
          const result = await Promise.resolve(
            onPaymentSuccess({
              orderId: createdOrderParams.orderId,
              orderNumber: createdOrderParams.orderNumber,
              paymentReference: resolvedRef,
              receiptToken: createdOrderParams.receiptToken,
            })
          );
          if (result === false) {
            handoffConfirmed = false;
          }
        }

        if (!handoffConfirmed) {
          // Recoverable state: backend DB confirmation temporarily returned non-paid; keep CheckoutModal open
          setAmbiguousPaymentNotice(
            'Payment confirmation is finalizing with the server. Checking again automatically...'
          );
          return false;
        }

        paymentSucceededRef.current = true;
        onActivePaymentContextChange?.(null);
        await clearPendingPaymentContext();
        onClose();
        return true;
      } catch {
        setAmbiguousPaymentNotice(
          'Could not finalize order confirmation cleanly. Your order is preserved — tap "Check Payment Status" below.'
        );
        return false;
      } finally {
        isTransitioningToTrackingRef.current = false;
      }
    },
    [createdOrderParams, onPaymentSuccess, onClose, paymentReference, onActivePaymentContextChange]
  );

  // Authoritative Paystack verification (supports both foreground explicit mode and silent non-disruptive mode)
  const performAuthoritativeVerify = useCallback(
    async (options: { silent: boolean }) => {
      if (!createdOrderParams) return;
      if (paymentSucceededRef.current || isTransitioningToTrackingRef.current) return;

      if (options.silent) {
        if (
          !canRunThrottledVerification({
            inFlight: isVerifyInFlightRef.current,
            lastAttemptAtMs: lastVerifyAttemptAtRef.current,
            cooldownMs: APPSTATE_VERIFY_COOLDOWN_MS,
          })
        ) {
          return;
        }
      } else if (isVerifyingPayment || isVerifyInFlightRef.current) {
        return;
      }

      isVerifyInFlightRef.current = true;
      lastVerifyAttemptAtRef.current = Date.now();
      if (!options.silent) {
        setIsVerifyingPayment(true);
        setAmbiguousPaymentNotice(null);
      }

      const effectiveRef = paymentReference || `ay_ref_${createdOrderParams.orderNumber}`;

      try {
        const verifyResult = await paymentService.verifyPayment(
          effectiveRef,
          createdOrderParams.orderId,
          createdOrderParams.receiptToken
        );

        if (verifyResult.success) {
          await completePaidOrderTransition(verifyResult.paymentReference || effectiveRef);
        } else if (!options.silent) {
          // Explicit verification failed/pending: dismiss WebView and surface actionable notice
          setIsWebViewVisible(false);
          if (verifyResult.outcome === 'PENDING') {
            setAmbiguousPaymentNotice(
              verifyResult.error ||
                'Payment is currently pending or processing with Paystack / your bank. Please tap Check Status again in a few moments.'
            );
          } else if (verifyResult.outcome === 'FAILED') {
            setAmbiguousPaymentNotice(
              verifyResult.error ||
                'Payment was not completed. You can tap "Pay with Paystack" to resume or retry with another payment method.'
            );
          } else {
            setAmbiguousPaymentNotice(
              verifyResult.error && !verifyResult.error.toLowerCase().includes('non-2xx')
                ? verifyResult.error
                : 'Payment verification could not be completed. Your order is safely preserved. Tap "Check Payment Status" below to re-check.'
            );
          }
        }
        // In silent mode, PENDING / FAILED / UNKNOWN preserves active WebView without false cancellation banners
      } catch {
        if (!options.silent) {
          setIsWebViewVisible(false);
          setAmbiguousPaymentNotice(
            'Network verification interrupted. Your order is safely preserved. Tap "Check Payment Status" below to re-check.'
          );
        }
      } finally {
        isVerifyInFlightRef.current = false;
        if (!options.silent) {
          setIsVerifyingPayment(false);
        }
      }
    },
    [createdOrderParams, isVerifyingPayment, paymentReference, completePaidOrderTransition]
  );

  // Check Genuine Paystack Payment Status (explicit user or Paystack callback verification)
  const handleCheckPaymentStatus = useCallback(async () => {
    await performAuthoritativeVerify({ silent: false });
  }, [performAuthoritativeVerify]);

  // Internal Staging QA Simulation Pathway
  const handleSimulateStagingPayment = async () => {
    if (!createdOrderParams || isSimulatingStaging) return;
    if (Config.isProduction) {
      Alert.alert('Simulation Forbidden', 'Payment simulation is strictly forbidden in production mode.');
      return;
    }

    try {
      setIsSimulatingStaging(true);
      setAmbiguousPaymentNotice(null);

      const simResult = await paymentService.simulateStagingPayment({
        orderId: createdOrderParams.orderId,
        receiptToken: createdOrderParams.receiptToken,
      });

      if (simResult.success) {
        await completePaidOrderTransition(simResult.paymentReference || paymentReference);
      } else {
        setAmbiguousPaymentNotice(simResult.error || 'Staging payment simulation was rejected by server.');
      }
    } catch (err: any) {
      setAmbiguousPaymentNotice(err.message || 'Error executing staging simulation.');
    } finally {
      setIsSimulatingStaging(false);
    }
  };

  // Return-from-browser & external app-switch detection via AppState
  // Triggers when customer returns from banking app, Android Phone dialer (USSD), SMS OTP, or Chrome
  useEffect(() => {
    if (!visible || checkoutStep !== 3 || !createdOrderParams || (!isPaystackLaunched && !isWebViewVisible)) return;

    const handleAppStateChange = async (nextAppState: AppStateStatus) => {
      if (nextAppState === 'active') {
        if (paymentSucceededRef.current) return;

        if (isPaystackLaunched) {
          // Deduplicate against simultaneous deep-link callback or active in-flight verification
          if (isVerifyInFlightRef.current || Date.now() - lastVerifyAttemptAtRef.current < 2000) {
            return;
          }
          // Customer returned from external Paystack checkout browser: automatically verify
          handleCheckPaymentStatus();
          return;
        }

        // Returning to in-app WebView from banking app, Phone/USSD dialer, or SMS OTP:
        // 1. Check DB first in case Paystack webhook already settled while backgrounded
        try {
          const orderRes = await orderService.getOrderReceipt(
            createdOrderParams.orderId,
            createdOrderParams.receiptToken
          );
          if (orderRes.success && orderRes.order && isPaidOrderStatus(orderRes.order.status)) {
            await completePaidOrderTransition(orderRes.order.paymentReference || paymentReference);
            return;
          }
        } catch {
          // Non-fatal DB read error; proceed to silent Paystack verification
        }

        // 2. Perform silent, throttled authoritative Paystack verification (~9s cooldown + in-flight guard)
        //    Preserves the active WebView session if status is still PENDING / FAILED / UNKNOWN.
        await performAuthoritativeVerify({ silent: true });
      }
    };

    const sub = AppState.addEventListener('change', handleAppStateChange);
    return () => {
      sub.remove();
    };
  }, [
    visible,
    checkoutStep,
    createdOrderParams,
    isPaystackLaunched,
    isWebViewVisible,
    handleCheckPaymentStatus,
    performAuthoritativeVerify,
    completePaidOrderTransition,
    paymentReference,
  ]);

  // Publish active Stage 3 payment context to App.tsx for strict callback routing (P426-1)
  useEffect(() => {
    if (!onActivePaymentContextChange) return;
    if (!visible || checkoutStep !== 3 || !createdOrderParams?.orderId || !paymentReference) {
      onActivePaymentContextChange(null);
      return;
    }
    onActivePaymentContextChange({
      visible: true,
      checkoutStep,
      orderId: createdOrderParams.orderId,
      paymentReference,
    });
    return () => {
      onActivePaymentContextChange(null);
    };
  }, [
    visible,
    checkoutStep,
    createdOrderParams,
    paymentReference,
    onActivePaymentContextChange,
  ]);

  // Consume external Safari deep-link callback routed from App.tsx
  useEffect(() => {
    if (!visible || checkoutStep !== 3 || !createdOrderParams || !paymentReference || !externalPaymentCallback) {
      return;
    }
    if (externalPaymentCallback.nonce === handledExternalCallbackNonceRef.current) {
      return;
    }
    if (paymentSucceededRef.current || isTransitioningToTrackingRef.current) {
      return;
    }
    if (
      externalPaymentCallback.reference &&
      externalPaymentCallback.reference !== paymentReference
    ) {
      return;
    }

    handledExternalCallbackNonceRef.current = externalPaymentCallback.nonce;
    const verifyTimer = setTimeout(() => {
      void performAuthoritativeVerify({ silent: false });
    }, 0);
    return () => {
      clearTimeout(verifyTimer);
    };
  }, [
    visible,
    checkoutStep,
    createdOrderParams,
    externalPaymentCallback,
    paymentReference,
    performAuthoritativeVerify,
  ]);

  // Tiered background settlement monitoring while Stage 3 is active:
  // - First 2 minutes: every 4 seconds (DB receipt heartbeat)
  // - Minutes 2–10: every 10 seconds (accommodates delayed NIP bank transfers & USSD webhooks)
  // - Plus throttled silent Paystack verification every ~20s while Paystack checkout is active
  useEffect(() => {
    if (!visible || checkoutStep !== 3 || !createdOrderParams) return;

    let isMounted = true;
    let pollTimerId: ReturnType<typeof setTimeout> | null = null;
    const monitoringStartedAt = Date.now();

    const runPollCycle = async () => {
      if (!isMounted || paymentSucceededRef.current) return;

      try {
        const orderRes = await orderService.getOrderReceipt(
          createdOrderParams.orderId,
          createdOrderParams.receiptToken
        );
        if (
          isMounted &&
          orderRes.success &&
          orderRes.order &&
          isPaidOrderStatus(orderRes.order.status)
        ) {
          await completePaidOrderTransition(orderRes.order.paymentReference || paymentReference);
          return;
        }

        // Throttled silent authoritative Paystack check if webhook hasn't arrived yet
        if (
          isMounted &&
          (isWebViewVisible || isPaystackLaunched) &&
          canRunThrottledVerification({
            inFlight: isVerifyInFlightRef.current,
            lastAttemptAtMs: lastVerifyAttemptAtRef.current,
            cooldownMs: SILENT_VERIFY_HEARTBEAT_INTERVAL_MS,
          })
        ) {
          await performAuthoritativeVerify({ silent: true });
        }
      } catch {
        // Non-fatal polling error; continue monitoring within bounded window
      }

      if (!isMounted || paymentSucceededRef.current) return;

      const nextDelayMs = getNextSettlementPollDelayMs(Date.now() - monitoringStartedAt);
      if (nextDelayMs !== null) {
        pollTimerId = setTimeout(runPollCycle, nextDelayMs);
      }
    };

    const initialDelayMs = getNextSettlementPollDelayMs(0);
    if (initialDelayMs !== null) {
      pollTimerId = setTimeout(runPollCycle, initialDelayMs);
    }

    return () => {
      isMounted = false;
      if (pollTimerId) {
        clearTimeout(pollTimerId);
      }
    };
  }, [
    visible,
    checkoutStep,
    createdOrderParams,
    isWebViewVisible,
    isPaystackLaunched,
    paymentReference,
    completePaidOrderTransition,
    performAuthoritativeVerify,
  ]);

  const handleProtectedClose = useCallback(() => {
    if (isVerifyingPayment || isTransitioningToTrackingRef.current) {
      return;
    }
    setIsWebViewVisible(false);
    onClose();
  }, [isVerifyingPayment, onClose]);

  // Android hardware back button handler
  useEffect(() => {
    if (!visible || isWebViewVisible) return;

    const onBackPress = () => {
      if (isVerifyingPayment) {
        return true;
      }
      if (checkoutStep === 3) {
        // In payment step: navigate back to order review instead of closing abruptly
        setCheckoutStep(1);
        return true;
      }
      onClose();
      return true;
    };

    const backSub = BackHandler.addEventListener('hardwareBackPress', onBackPress);
    return () => {
      backSub.remove();
    };
  }, [visible, isWebViewVisible, isVerifyingPayment, checkoutStep, onClose]);

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={handleProtectedClose}>
      <KeyboardAvoidingView
        style={styles.modalOverlay}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={[styles.modalContainer, { paddingBottom: Math.max(insets.bottom, 16) }]}>
          {/* Subtle Sheet Grab Handle */}
          <View style={styles.sheetHandleBar} />

          {/* Header */}
          <View style={styles.header}>
            <View>
              <Text style={styles.headerTitle}>Order Checkout 🛍️</Text>
              <Text style={styles.headerSubtitle}>
                {checkoutStep === 3
                  ? 'Step 2 of 2: Secure Payment'
                  : 'Review order details & proceed to payment'}
              </Text>
            </View>
            <AYModalCloseButton
              onPress={handleProtectedClose}
              disabled={isVerifyingPayment}
              variant="neutral"
              accessibilityLabel="Close Checkout"
              testID="checkout-close-btn"
            />
          </View>

          {/* Progress Indicator */}
          <View style={styles.stepperContainer} testID="checkout-progress-indicator">
            <TouchableOpacity
              style={[styles.stepTab, checkoutStep !== 3 && styles.stepTabActive]}
              onPress={() => setCheckoutStep(1)}
              activeOpacity={0.8}
              testID="step-tab-1"
            >
              <View
                style={[
                  styles.stepCircle,
                  checkoutStep !== 3 ? styles.stepCircleActive : styles.stepCircleCompleted,
                ]}
              >
                <Text style={[styles.stepCircleText, styles.stepCircleTextActive]}>
                  {checkoutStep === 3 ? '✓' : '1'}
                </Text>
              </View>
              <Text style={[styles.stepLabel, checkoutStep !== 3 && styles.stepLabelActive]}>
                1. Fulfilment
              </Text>
            </TouchableOpacity>

            <View style={[styles.stepLine, checkoutStep === 3 && styles.stepLineActive]} />

            <TouchableOpacity
              style={[styles.stepTab, checkoutStep !== 3 && styles.stepTabActive]}
              onPress={() => setCheckoutStep(2)}
              activeOpacity={0.8}
              testID="step-tab-2"
            >
              <View
                style={[
                  styles.stepCircle,
                  checkoutStep !== 3 ? styles.stepCircleActive : styles.stepCircleCompleted,
                ]}
              >
                <Text style={[styles.stepCircleText, styles.stepCircleTextActive]}>
                  {checkoutStep === 3 ? '✓' : '✓'}
                </Text>
              </View>
              <Text style={[styles.stepLabel, checkoutStep !== 3 && styles.stepLabelActive]}>
                2. Review
              </Text>
            </TouchableOpacity>

            <View style={[styles.stepLine, checkoutStep === 3 && styles.stepLineActive]} />

            <TouchableOpacity
              style={[styles.stepTab, checkoutStep === 3 && styles.stepTabActive]}
              disabled={!createdOrderParams}
              activeOpacity={0.8}
              testID="step-tab-3"
            >
              <View
                style={[
                  styles.stepCircle,
                  checkoutStep === 3 ? styles.stepCircleActive : styles.stepCircleInactive,
                ]}
              >
                <Text
                  style={[
                    styles.stepCircleText,
                    checkoutStep === 3 && styles.stepCircleTextActive,
                  ]}
                >
                  3
                </Text>
              </View>
              <Text style={[styles.stepLabel, checkoutStep === 3 && styles.stepLabelActive]}>
                3. Payment
              </Text>
            </TouchableOpacity>
          </View>

          <ScrollView
            style={styles.scrollArea}
            contentContainerStyle={[
              styles.scrollContent,
              { paddingBottom: Math.max(insets.bottom + 24, 48) },
            ]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {/* ================================================================= */}
            {/* SINGLE-SHEET CHECKOUT: FULFILMENT, CONTACT & ORDER REVIEW          */}
            {/* ================================================================= */}
            {checkoutStep !== 3 && (
              <View testID="checkout-stage-1">
                {/* 1. Customer Contact Details */}
                <View style={styles.sectionCard}>
                  <View style={styles.sectionTitleRow}>
                    <Text style={styles.sectionTitle}>1. Contact Information</Text>
                    {customerProfile ? (
                      <View style={styles.profileBadge}>
                        <Text style={styles.profileBadgeText}>✓ Pre-filled from profile</Text>
                      </View>
                    ) : (
                      <View style={styles.guestBadge}>
                        <Text style={styles.guestBadgeText}>Guest Checkout</Text>
                      </View>
                    )}
                  </View>

                  <Text style={styles.inputLabel}>Full Name *</Text>
                  <TextInput
                    style={styles.textInput}
                    placeholder="e.g. Adebayo Idris"
                    placeholderTextColor={Colors.textMuted}
                    selectionColor={Colors.primaryRed}
                    value={customerName}
                    onChangeText={setCustomerName}
                    autoCapitalize="words"
                    testID="input-customer-name"
                  />

                  <Text style={styles.inputLabel}>Phone Number (Call / WhatsApp) *</Text>
                  <TextInput
                    style={styles.textInput}
                    placeholder="e.g. 0812 345 6789"
                    placeholderTextColor={Colors.textMuted}
                    selectionColor={Colors.primaryRed}
                    value={customerPhone}
                    onChangeText={setCustomerPhone}
                    keyboardType="phone-pad"
                    testID="input-customer-phone"
                  />

                  <Text style={styles.inputLabel}>Email Address (For receipt)</Text>
                  <TextInput
                    style={styles.textInput}
                    placeholder="e.g. adebayo@unilag.edu.ng"
                    placeholderTextColor={Colors.textMuted}
                    selectionColor={Colors.primaryRed}
                    value={customerEmail}
                    onChangeText={setCustomerEmail}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    testID="input-customer-email"
                  />
                </View>

                {/* 2. Fulfilment Method & Destination */}
                <View style={styles.sectionCard}>
                  <Text style={styles.sectionTitle}>2. Fulfilment Method</Text>
                  <View style={styles.segmentedRow}>
                    <TouchableOpacity
                      style={[styles.segmentBtn, isDelivery && styles.segmentBtnActive]}
                      onPress={() => cartStore.setFulfillmentType('delivery')}
                      activeOpacity={0.8}
                      testID="checkout-select-delivery"
                    >
                      <Text style={[styles.segmentText, isDelivery && styles.segmentTextActive]}>
                        🛵 Campus Delivery
                      </Text>
                      <Text style={[styles.segmentBadge, isDelivery && styles.segmentBadgeActive]}>
                        {cartState.deliveryFee > 0
                          ? `₦${cartState.deliveryFee.toLocaleString()}`
                          : '₦500 Flat'}
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[styles.segmentBtn, !isDelivery && styles.segmentBtnActive]}
                      onPress={() => cartStore.setFulfillmentType('pickup')}
                      activeOpacity={0.8}
                      testID="checkout-select-pickup"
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
                    <View style={styles.deliveryDetailsBlock}>
                      <View style={[styles.sectionTitleRow, { marginTop: 12 }]}>
                        <Text style={styles.fieldLabel}>Delivery Landmark & Tariff:</Text>
                        <TouchableOpacity
                          style={styles.changeAddressBtn}
                          onPress={() => setSavedAddressesModalVisible(true)}
                          activeOpacity={0.8}
                          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                          testID="btn-saved-addresses"
                        >
                          <Text style={styles.changeAddressBtnText}>
                            {savedAddresses.length > 0
                              ? `Saved (${savedAddresses.length}) 📍`
                              : '+ Saved Address'}
                          </Text>
                        </TouchableOpacity>
                      </View>

                      {/* Landmark Selector Card */}
                      <TouchableOpacity
                        style={styles.landmarkCardTrigger}
                        onPress={() => setLandmarkPickerVisible(true)}
                        activeOpacity={0.8}
                        testID="btn-choose-landmark"
                      >
                        <View style={{ flex: 1, marginRight: 8 }}>
                          <Text style={styles.landmarkCardTitle}>
                            📍 {cartState.selectedLandmark ? cartState.selectedLandmark.name : 'Select Delivery Landmark *'}
                          </Text>
                          <Text style={styles.landmarkCardFee}>
                            {cartState.selectedLandmark
                              ? `Delivery fee: ₦${cartState.deliveryFee.toLocaleString()} • ${
                                  cartState.selectedLandmark.isCampus ? 'UNILAG Campus' : 'Lagos Mainland'
                                }`
                              : 'Tap to browse supported UNILAG hostels & areas'}
                          </Text>
                        </View>
                        <Text style={styles.changeTag}>Change ▾</Text>
                      </TouchableOpacity>

                      {/* Optional GPS Assist Button */}
                      <TouchableOpacity
                        style={styles.gpsAssistBtn}
                        onPress={handleGpsAssist}
                        disabled={locatingGps}
                        activeOpacity={0.8}
                        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                        testID="btn-gps-assist"
                      >
                        {locatingGps ? (
                          <ActivityIndicator size="small" color={Colors.primaryRed} />
                        ) : (
                          <Text style={styles.gpsAssistBtnText}>
                            📍 Detect Closest Landmark via GPS (Optional Assist)
                          </Text>
                        )}
                      </TouchableOpacity>
                      {gpsNote && <Text style={styles.gpsNoteText}>✓ {gpsNote}</Text>}

                      {/* Detailed Room / Hostel */}
                      <Text style={[styles.fieldLabel, { marginTop: 12 }]}>
                        Room Number / Floor / Building *
                      </Text>
                      <TextInput
                        style={styles.textInput}
                        placeholder="e.g. King Jaja Hall, Block A, Room 14"
                        placeholderTextColor={Colors.textMuted}
                        selectionColor={Colors.primaryRed}
                        value={cartState.deliveryAddress}
                        onChangeText={(val) => cartStore.setDeliveryDetails(val, deliveryNotes)}
                        testID="input-delivery-address"
                      />

                      {/* Delivery Instructions */}
                      <Text style={[styles.fieldLabel, { marginTop: 10 }]}>
                        Delivery Instructions (Optional):
                      </Text>
                      <TextInput
                        style={[styles.textInput, styles.notesInput]}
                        placeholder="e.g. Call when outside the hall gate / Leave with hall porter"
                        placeholderTextColor={Colors.textMuted}
                        selectionColor={Colors.primaryRed}
                        value={deliveryNotes}
                        onChangeText={(val) => {
                          setDeliveryNotes(val);
                          cartStore.setDeliveryDetails(cartState.deliveryAddress, val);
                        }}
                        multiline
                        testID="input-delivery-notes"
                      />
                    </View>
                  ) : (
                    <View style={styles.pickupCard}>
                      <Text style={styles.pickupTitle}>🏬 AY Pizza King Jaja Kitchen Stand</Text>
                      <Text style={styles.pickupAddress}>
                        Opposite King Jaja Hall, UNILAG Main Campus, Akoka, Lagos.
                      </Text>
                      <View style={styles.pickupFeeRow}>
                        <Text style={styles.pickupFeeBadge}>Fulfillment Fee: FREE (₦0)</Text>
                        <Text style={styles.pickupTimeBadge}>Ready in ~15 mins</Text>
                      </View>
                      <Text style={styles.pickupInstructions}>
                        Present your order number and pickup verification code at the counter when ready.
                      </Text>
                    </View>
                  )}
                </View>

                {/* 3 & 4. Order Review & Pricing Summary */}
                <View testID="checkout-stage-2">
                  {/* Discrepancy Notice Banner */}
                  {discrepancyNotice && (
                    <View style={styles.discrepancyCard} testID="discrepancy-card">
                      <View style={styles.discrepancyHeaderRow}>
                        <Text style={styles.discrepancyTitle}>⚠️ Menu Price Update</Text>
                        <View style={styles.discrepancyBadge}>
                          <Text style={styles.discrepancyBadgeText}>ACTION REQUIRED</Text>
                        </View>
                      </View>
                      <Text style={styles.discrepancyText}>
                        The live calculation differs slightly from your estimate:
                      </Text>

                      {/* Itemized Difference Details */}
                      <View style={styles.discrepancyItemizedBox}>
                        {discrepancyNotice.clientDeliveryFee !== discrepancyNotice.serverDeliveryFee && (
                          <View style={styles.discrepancyDetailRow}>
                            <Text style={styles.discrepancyDetailLabel}>Delivery Tariff:</Text>
                            <Text style={styles.discrepancyDetailValue}>
                              ₦{discrepancyNotice.clientDeliveryFee.toLocaleString()} → ₦{discrepancyNotice.serverDeliveryFee.toLocaleString()}
                            </Text>
                          </View>
                        )}
                        {discrepancyNotice.clientSubtotal !== discrepancyNotice.serverSubtotal && (
                          <View style={styles.discrepancyDetailRow}>
                            <Text style={styles.discrepancyDetailLabel}>Items Subtotal:</Text>
                            <Text style={styles.discrepancyDetailValue}>
                              ₦{discrepancyNotice.clientSubtotal.toLocaleString()} → ₦{discrepancyNotice.serverSubtotal.toLocaleString()}
                            </Text>
                          </View>
                        )}
                        <View style={[styles.discrepancyDetailRow, styles.discrepancyTotalRow]}>
                          <Text style={styles.discrepancyTotalLabel}>Revised Total:</Text>
                          <Text style={styles.discrepancyTotalValue}>
                            ₦{discrepancyNotice.serverAuthoritative.toLocaleString()}
                          </Text>
                        </View>
                        <Text style={styles.discrepancyAmount}>
                          Cart Estimate: ₦{discrepancyNotice.clientEstimated.toLocaleString()} → Total: ₦
                          {discrepancyNotice.serverAuthoritative.toLocaleString()}
                        </Text>
                        <Text style={styles.discrepancyDifferenceNote}>
                          Difference: {discrepancyNotice.serverAuthoritative > discrepancyNotice.clientEstimated ? '+' : '-'}₦
                          {discrepancyNotice.variance.toLocaleString()}
                        </Text>
                      </View>

                      {/* Explicit Acceptance / Rejection Actions */}
                      <View style={styles.discrepancyActionsRow}>
                        <TouchableOpacity
                          style={styles.acceptPriceBtn}
                          onPress={handleAcceptPriceDiscrepancy}
                          disabled={isSubmittingOrder}
                          activeOpacity={0.85}
                          testID="btn-accept-price-update"
                        >
                          {isSubmittingOrder ? (
                            <ActivityIndicator color="#FFFFFF" size="small" />
                          ) : (
                            <Text style={styles.acceptPriceBtnText}>
                              Accept & Pay ₦{discrepancyNotice.serverAuthoritative.toLocaleString()} 💳
                            </Text>
                          )}
                        </TouchableOpacity>

                        <TouchableOpacity
                          style={styles.rejectPriceBtn}
                          onPress={handleRejectPriceDiscrepancy}
                          disabled={isSubmittingOrder}
                          activeOpacity={0.85}
                          testID="btn-reject-price-update"
                        >
                          <Text style={styles.rejectPriceBtnText}>Reject & Return to Cart 🛒</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  )}

                  {/* Items Detailed List */}
                  <View style={styles.sectionCard}>
                    <Text style={styles.sectionTitle}>
                      3. Order Items ({cartState.itemCount} item{cartState.itemCount === 1 ? '' : 's'})
                    </Text>

                    {cartState.items.map((item) => (
                      <View key={item.id} style={styles.reviewItemRow}>
                        <View style={styles.checkoutItemThumbContainer}>
                          <Image
                            source={getProductImage(item.productName)}
                            style={styles.checkoutItemThumb}
                            resizeMode="cover"
                          />
                        </View>
                        <View style={styles.reviewItemBody}>
                          <View style={styles.reviewItemHeader}>
                            <Text style={styles.reviewItemTitle} numberOfLines={2}>
                              {item.quantity}x {item.productName}
                            </Text>
                            {item.sizeName && (
                              <View style={styles.reviewSizePill}>
                                <Text style={styles.reviewSizePillText}>{item.sizeName}</Text>
                              </View>
                            )}
                          </View>

                          {/* Half & Half Breakdown */}
                          {item.halfSecondaryFlavor && (
                            <View style={styles.reviewHalfTag}>
                              <Text style={styles.reviewHalfTagText}>
                                🍕 Half & Half: {item.productName} + {item.halfSecondaryFlavor}
                              </Text>
                            </View>
                          )}

                          {/* Customizations & Toppings */}
                          {item.customizations
                            .filter((c) => !c.optionId.startsWith('half-'))
                            .map((c, i) => (
                              <Text key={i} style={styles.reviewCustomizationText}>
                                + {c.optionName} (₦{c.price.toLocaleString()})
                              </Text>
                            ))}

                          {/* Instructions */}
                          {item.specialInstructions && (
                            <Text style={styles.reviewNotesText}>
                              {`📝 "${item.specialInstructions}"`}
                            </Text>
                          )}
                        </View>
                        <Text style={styles.reviewItemPrice}>₦{item.lineTotal.toLocaleString()}</Text>
                      </View>
                    ))}
                  </View>

                  {/* Cost Estimation Breakdown */}
                  <View style={styles.sectionCard}>
                    <Text style={styles.sectionTitle}>4. Cost Breakdown</Text>
                    <View style={styles.costRow}>
                      <Text style={styles.costLabel}>Items Subtotal:</Text>
                      <Text style={styles.costValue}>₦{cartState.subtotal.toLocaleString()}</Text>
                    </View>
                    <View style={styles.costRow}>
                      <Text style={styles.costLabel}>Delivery Fee:</Text>
                      <Text style={styles.costValue}>
                        {isDelivery ? `₦${cartState.deliveryFee.toLocaleString()}` : 'FREE (₦0)'}
                      </Text>
                    </View>
                    {cartState.discountAmount > 0 && (
                      <View style={styles.costRow}>
                        <Text style={styles.costLabel}>Discount / Promotion:</Text>
                        <Text style={styles.costDiscountValue}>
                          -₦{cartState.discountAmount.toLocaleString()}
                        </Text>
                      </View>
                    )}
                    <View style={[styles.costRow, styles.costTotalRow]}>
                      <Text style={styles.costTotalLabel}>Final Total:</Text>
                      <Text style={styles.costTotalValue}>
                        ₦{cartState.estimatedTotal.toLocaleString()}
                      </Text>
                    </View>
                  </View>

                  {/* Primary Proceed to Payment CTA */}
                  {!discrepancyNotice && (
                    <TouchableOpacity
                      style={[styles.primaryActionBtn, isSubmittingOrder && styles.primaryActionBtnDisabled]}
                      onPress={handleCreateOrderAndProceedToPayment}
                      disabled={isSubmittingOrder}
                      activeOpacity={0.85}
                      testID="btn-proceed-to-payment"
                    >
                      {isSubmittingOrder ? (
                        <ActivityIndicator color="#FFFFFF" />
                      ) : (
                        <Text style={styles.primaryActionBtnText}>
                          Proceed to Payment (₦{cartState.estimatedTotal.toLocaleString()}) 💳
                        </Text>
                      )}
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            )}

            {/* ================================================================= */}
            {/* STAGE 3: PAYMENT & STATUS                                         */}
            {/* ================================================================= */}
            {checkoutStep === 3 && createdOrderParams && (
              <View testID="checkout-stage-3">
                <View style={styles.stageNavigationHeader}>
                  <TouchableOpacity
                    style={styles.backStepBtn}
                    onPress={() => setCheckoutStep(1)}
                    activeOpacity={0.8}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    testID="btn-back-to-review"
                  >
                    <Text style={styles.backStepBtnText}>← Back to Order Review</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.backStepBtn, { marginLeft: 8 }]}
                    onPress={() => setCheckoutStep(1)}
                    activeOpacity={0.8}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    testID="btn-back-to-details"
                  >
                    <Text style={styles.backStepBtnText}>Edit Details ✏️</Text>
                  </TouchableOpacity>
                </View>

                {/* Ambiguous / Pending Payment Warning Banner */}
                {ambiguousPaymentNotice && (() => {
                  const lower = ambiguousPaymentNotice.toLowerCase();
                  const isPending = lower.includes('pending') || lower.includes('processing');
                  const isFailed =
                    lower.includes('cancelled') ||
                    lower.includes('declined') ||
                    lower.includes('failed') ||
                    lower.includes('not completed') ||
                    lower.includes('abandoned');
                  const bannerStyle = isPending ? styles.pendingNoticeBanner : styles.ambiguousNoticeBanner;
                  const titleStyle = isPending ? styles.pendingNoticeTitle : styles.ambiguousNoticeTitle;
                  const title = isPending
                    ? '⏳ Payment Processing with Bank'
                    : isFailed
                    ? '⚠️ Payment Incomplete or Cancelled'
                    : '⚠️ Payment Verification Notice';

                  return (
                    <View style={bannerStyle} testID="ambiguous-payment-banner">
                      <Text style={titleStyle}>{title}</Text>
                      <Text style={styles.ambiguousNoticeText}>{ambiguousPaymentNotice}</Text>
                      <Text style={styles.ambiguousNoticeHelp}>
                        Helpline: {Brand.contact.phone} • Counter: {Brand.location.address}
                      </Text>
                    </View>
                  );
                })()}

                {/* Return from Browser / Active Hand-off Banner */}
                {isPaystackLaunched && (
                  <View style={styles.handoffActiveBanner} testID="paystack-handoff-banner">
                    <Text style={styles.handoffActiveTitle}>🌐 Payment Launched in Browser</Text>
                    <Text style={styles.handoffActiveText}>
                      Please complete your payment on the secure Paystack checkout page. When finished, return here — we will verify your payment automatically.
                    </Text>
                  </View>
                )}

                {/* Verifying in progress indicator */}
                {isVerifyingPayment && (
                  <View style={styles.verifyingBanner} testID="verifying-payment-banner">
                    <ActivityIndicator size="small" color={Colors.primaryRed} />
                    <Text style={styles.verifyingBannerText}>
                      Verifying transaction with Paystack & bank...
                    </Text>
                  </View>
                )}

                {/* Payment Overview Card */}
                <View style={styles.paymentSummaryCard}>
                  <View style={styles.paymentHeaderRow}>
                    <View style={styles.paystackLogoBox}>
                      <Text style={styles.paystackLogoText}>P</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.paymentTitle}>Paystack Secure Checkout</Text>
                      <Text style={styles.paymentSubtitle}>Merchant: AY Pizza (UNILAG Campus)</Text>
                    </View>
                  </View>

                  <View style={styles.paymentAmountBox}>
                    <Text style={styles.paymentAmountLabel}>Total to Pay:</Text>
                    <Text style={styles.paymentAmountValue}>
                      ₦{createdOrderParams.amount.toLocaleString()}
                    </Text>
                    <Text style={styles.paymentKoboSubtext}>
                      ({createdOrderParams.amountInKobo.toLocaleString()} Kobo NGN)
                    </Text>
                  </View>

                  <View style={styles.paymentDetailRow}>
                    <Text style={styles.paymentDetailKey}>Order Number:</Text>
                    <Text style={styles.paymentDetailVal}>{createdOrderParams.orderNumber}</Text>
                  </View>
                  <View style={styles.paymentDetailRow}>
                    <Text style={styles.paymentDetailKey}>Reference:</Text>
                    <Text style={styles.paymentDetailVal}>
                      {paymentReference ? `${paymentReference.slice(0, 24)}...` : 'Generating...'}
                    </Text>
                  </View>
                  <View style={styles.paymentDetailRow}>
                    <Text style={styles.paymentDetailKey}>Customer:</Text>
                    <Text style={styles.paymentDetailVal}>{createdOrderParams.customerName}</Text>
                  </View>
                  <View style={styles.paymentDetailRow}>
                    <Text style={styles.paymentDetailKey}>Channels:</Text>
                    <Text style={styles.paymentDetailVal}>Card, USSD, Bank Transfer</Text>
                  </View>

                  {/* Payment Actions */}
                  {isInitializingPayment ? (
                    <View style={styles.paymentLoadingBox}>
                      <ActivityIndicator size="large" color={Colors.primaryRed} />
                      <Text style={styles.paymentLoadingText}>Initializing Paystack session...</Text>
                    </View>
                  ) : paymentInitError ? (
                    <View style={styles.paymentErrorBox}>
                      <Text style={styles.paymentErrorText}>⚠️ {paymentInitError}</Text>
                      <TouchableOpacity
                        style={styles.retryInitBtn}
                        onPress={() => initializePaymentSession(createdOrderParams)}
                        activeOpacity={0.8}
                      >
                        <Text style={styles.retryInitBtnText}>Retry Session 🔄</Text>
                      </TouchableOpacity>
                    </View>
                  ) : (
                    <View style={styles.paymentActionsRow}>
                      {/* Real Paystack Hosted Checkout Launch Button */}
                      <TouchableOpacity
                        style={[
                          styles.paystackLaunchBtn,
                          (!authorizationUrl || isVerifyingPayment) && styles.primaryActionBtnDisabled,
                        ]}
                        onPress={handleLaunchPaystackCheckout}
                        disabled={!authorizationUrl || isVerifyingPayment}
                        activeOpacity={0.85}
                        testID="btn-paystack-launch"
                      >
                        <Text style={styles.paystackLaunchBtnText}>
                          {isPaystackLaunched
                            ? 'Re-open Paystack Checkout ↗️'
                            : 'Pay with Paystack (Card, Transfer, USSD) 💳'}
                        </Text>
                      </TouchableOpacity>

                      {/* Manual Return-to-App Check Status Button */}
                      <TouchableOpacity
                        style={[
                          styles.primaryActionBtn,
                          isVerifyingPayment && styles.primaryActionBtnDisabled,
                        ]}
                        onPress={handleCheckPaymentStatus}
                        disabled={isVerifyingPayment}
                        activeOpacity={0.85}
                        testID="btn-check-payment-status"
                      >
                        {isVerifyingPayment ? (
                          <ActivityIndicator color="#FFFFFF" />
                        ) : (
                          <Text style={styles.primaryActionBtnText}>
                            I Have Paid — Check Payment Status 🔄
                          </Text>
                        )}
                      </TouchableOpacity>

                      {/* Staging QA Server-Side Simulation */}
                      {!Config.isProduction && (
                        <View style={styles.qaSimulationBox}>
                          <Text style={styles.qaTitle}>🛠️ Internal QA: Staging Payment Simulation</Text>
                          <Text style={styles.qaSubtitle}>
                            Authorizes server-side settlement in PostgreSQL for internal lifecycle testing.
                          </Text>
                          <TouchableOpacity
                            style={[
                              styles.qaSimulateBtn,
                              isSimulatingStaging && styles.primaryActionBtnDisabled,
                            ]}
                            onPress={handleSimulateStagingPayment}
                            disabled={isSimulatingStaging || isVerifyingPayment}
                            activeOpacity={0.85}
                            testID="btn-simulate-payment-success"
                          >
                            {isSimulatingStaging ? (
                              <ActivityIndicator color="#FFFFFF" />
                            ) : (
                              <Text style={styles.qaSimulateBtnText}>
                                QA: Settle Staging Payment ⚙️
                              </Text>
                            )}
                          </TouchableOpacity>
                        </View>
                      )}

                      <TouchableOpacity
                        style={styles.simulateCancelBtn}
                        onPress={() => {
                          Alert.alert(
                            'Cancel Checkout',
                            'Your order is saved as pending payment. You can pay anytime from the Orders screen.',
                            [
                              { text: 'Keep Waiting', style: 'cancel' },
                              {
                                text: 'Back to Review',
                                onPress: () => setCheckoutStep(1),
                              },
                              {
                                text: 'Close Checkout',
                                style: 'destructive',
                                onPress: onClose,
                              },
                            ]
                          );
                        }}
                        disabled={isVerifyingPayment}
                        activeOpacity={0.8}
                        testID="btn-simulate-payment-cancel"
                      >
                        <Text style={styles.simulateCancelBtnText}>Cancel / Close ✕</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              </View>
            )}
          </ScrollView>

          {/* Sub-modals for Saved Addresses & Landmark Selection */}
          <SavedAddressesModal
            visible={savedAddressesModalVisible}
            userId={customerProfile?.id}
            onClose={() => setSavedAddressesModalVisible(false)}
            onSelectAddress={(addr) => {
              handleSelectAddress(addr);
              setSavedAddressesModalVisible(false);
            }}
          />

          <LandmarkPickerModal
            visible={landmarkPickerVisible}
            selectedLandmark={cartState.selectedLandmark}
            onSelectLandmark={(landmark: DeliveryLandmark) => {
              gpsRequestIdRef.current++;
              cartStore.setLandmark(landmark);
              setLandmarkPickerVisible(false);
            }}
            onClose={() => setLandmarkPickerVisible(false)}
          />

          <PaystackWebViewModal
            visible={isWebViewVisible}
            authorizationUrl={authorizationUrl}
            orderNumber={createdOrderParams?.orderNumber}
            amount={createdOrderParams?.amount}
            isVerifying={isVerifyingPayment}
            onCallbackDetected={handleCheckPaymentStatus}
            onOpenInBrowserFallback={handleOpenPaystackInBrowserFallback}
            onClose={() => setIsWebViewVisible(false)}
          />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(31, 31, 31, 0.72)',
    justifyContent: 'flex-end',
  },
  modalContainer: {
    backgroundColor: Palette.canvasCream,
    borderTopLeftRadius: Radius.xxl,
    borderTopRightRadius: Radius.xxl,
    maxHeight: '94%',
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
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Palette.borderLight,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '900',
    color: Palette.brandCharcoal,
  },
  headerSubtitle: {
    fontSize: 12,
    color: Palette.textMuted,
    marginTop: 2,
    fontWeight: '600',
  },
  closeBtn: {
    padding: 8,
    backgroundColor: 'rgba(62, 39, 35, 0.08)',
    borderRadius: Radius.pill,
    minHeight: 44,
    minWidth: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: Palette.brandCharcoal,
  },
  stepperContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.md,
    backgroundColor: Palette.cardWhite,
    borderBottomWidth: 1,
    borderBottomColor: Palette.borderLight,
  },
  stepTab: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
  },
  stepTabActive: {
    opacity: 1,
  },
  stepCircle: {
    width: 26,
    height: 26,
    borderRadius: Radius.pill,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 6,
  },
  stepCircleActive: {
    backgroundColor: Palette.primaryRed,
  },
  stepCircleCompleted: {
    backgroundColor: Palette.statusSuccess,
  },
  stepCircleInactive: {
    backgroundColor: 'rgba(62, 39, 35, 0.15)',
  },
  stepCircleText: {
    fontSize: 11,
    fontWeight: '800',
    color: Palette.textMuted,
  },
  stepCircleTextActive: {
    color: '#FFFFFF',
  },
  stepLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: Palette.textMuted,
  },
  stepLabelActive: {
    color: Palette.primaryRed,
    fontWeight: '800',
  },
  stepLine: {
    flex: 1,
    height: 2,
    backgroundColor: Palette.borderLight,
    marginHorizontal: 8,
  },
  stepLineActive: {
    backgroundColor: Palette.statusSuccess,
  },
  scrollArea: {
    paddingHorizontal: Spacing.lg,
  },
  scrollContent: {
    paddingTop: Spacing.md,
  },
  sectionCard: {
    backgroundColor: Palette.cardWhite,
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: Palette.borderLight,
    ...Shadows.subtle,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: Palette.brandCharcoal,
    marginBottom: Spacing.sm,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  profileBadge: {
    backgroundColor: '#EBF7EE',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.pill,
    borderWidth: 1,
    borderColor: 'rgba(40, 122, 75, 0.25)',
  },
  profileBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: Palette.statusSuccess,
  },
  guestBadge: {
    backgroundColor: Palette.surfaceCream,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.pill,
    borderWidth: 1,
    borderColor: Palette.borderLight,
  },
  guestBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: Palette.textSecondary,
  },
  segmentedRow: {
    flexDirection: 'row',
    backgroundColor: Palette.surfaceCream,
    borderRadius: Radius.md,
    padding: 4,
    gap: 6,
    marginBottom: 8,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: Radius.button,
    minHeight: 44,
    justifyContent: 'center',
  },
  segmentBtnActive: {
    backgroundColor: Palette.primaryRed,
    ...Shadows.subtle,
  },
  segmentText: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.textSecondary,
  },
  segmentTextActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  segmentBadge: {
    fontSize: 10,
    fontWeight: '600',
    color: Palette.textMuted,
    marginTop: 2,
  },
  segmentBadgeActive: {
    color: '#FFE2DE',
    fontWeight: '700',
  },
  deliveryDetailsBlock: {
    marginTop: 6,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.brandCharcoal,
    marginBottom: 5,
    marginTop: 8,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.brandCharcoal,
    marginBottom: 5,
  },
  textInput: {
    backgroundColor: Palette.cardWhite,
    borderRadius: Radius.md,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 13,
    color: Palette.brandCharcoal,
    borderWidth: 1,
    borderColor: Palette.borderLight,
    minHeight: 44,
  },
  notesInput: {
    minHeight: 56,
    textAlignVertical: 'top',
  },
  changeAddressBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radius.button,
    backgroundColor: Palette.surfaceCream,
    borderWidth: 1,
    borderColor: Palette.borderLight,
    minHeight: 36,
    justifyContent: 'center',
  },
  changeAddressBtnText: {
    fontSize: 11,
    fontWeight: '800',
    color: Palette.primaryRed,
  },
  landmarkCardTrigger: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: Colors.surfaceCream,
    borderWidth: 1.5,
    borderColor: Palette.primaryRed,
    borderRadius: Radius.md,
    padding: Spacing.md,
    marginBottom: 8,
    minHeight: 52,
    ...Shadows.subtle,
  },
  landmarkCardTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: Palette.brandCharcoal,
  },
  landmarkCardFee: {
    fontSize: 11,
    color: Palette.textSecondary,
    marginTop: 2,
    fontWeight: '600',
  },
  changeTag: {
    fontSize: 11,
    fontWeight: '800',
    color: Palette.primaryRed,
  },
  gpsAssistBtn: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    backgroundColor: Palette.cardWhite,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Palette.borderLight,
    minHeight: 36,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 4,
    marginBottom: 6,
  },
  gpsAssistBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: Palette.chocolateBrown,
  },
  gpsNoteText: {
    fontSize: 11,
    color: Palette.statusSuccess,
    fontWeight: '700',
    marginTop: 2,
    marginBottom: 6,
  },
  pickupCard: {
    backgroundColor: Palette.surfaceCream,
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Palette.borderLight,
    marginTop: 8,
  },
  pickupTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: Palette.brandCharcoal,
    marginBottom: 4,
  },
  pickupAddress: {
    fontSize: 12,
    color: Palette.textSecondary,
    lineHeight: 18,
    marginBottom: 8,
  },
  pickupFeeRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8,
    flexWrap: 'wrap',
  },
  pickupFeeBadge: {
    backgroundColor: '#EBF7EE',
    color: Palette.statusSuccess,
    fontSize: 11,
    fontWeight: '800',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.pill,
  },
  pickupTimeBadge: {
    backgroundColor: '#FFF4EE',
    color: Palette.brandCharcoal,
    fontSize: 11,
    fontWeight: '700',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.pill,
  },
  pickupInstructions: {
    fontSize: 11,
    fontStyle: 'italic',
    color: Palette.textMuted,
  },
  discrepancyCard: {
    backgroundColor: '#FFF8EC',
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    marginBottom: Spacing.md,
    borderWidth: 1.5,
    borderColor: Palette.borderGold,
    ...Shadows.subtle,
  },
  discrepancyHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  discrepancyTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: Palette.brandCharcoal,
  },
  discrepancyBadge: {
    backgroundColor: Palette.goldenOrange,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: Radius.xs,
  },
  discrepancyBadgeText: {
    fontSize: 9,
    fontWeight: '900',
    color: Palette.brandCharcoal,
  },
  discrepancyText: {
    fontSize: 12,
    color: Palette.textSecondary,
    marginBottom: 10,
    lineHeight: 18,
  },
  discrepancyItemizedBox: {
    backgroundColor: Palette.cardWhite,
    borderRadius: Radius.md,
    padding: Spacing.md,
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: Palette.borderLight,
  },
  discrepancyDetailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  discrepancyDetailLabel: {
    fontSize: 12,
    color: Palette.textSecondary,
  },
  discrepancyDetailValue: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.brandCharcoal,
  },
  discrepancyTotalRow: {
    borderTopWidth: 1,
    borderTopColor: Palette.borderLight,
    paddingTop: 6,
    marginTop: 4,
    marginBottom: 6,
  },
  discrepancyTotalLabel: {
    fontSize: 13,
    fontWeight: '800',
    color: Palette.brandCharcoal,
  },
  discrepancyTotalValue: {
    fontSize: 16,
    fontWeight: '900',
    color: Palette.primaryRed,
  },
  discrepancyAmount: {
    fontSize: 11,
    color: Palette.textMuted,
    marginTop: 4,
  },
  discrepancyDifferenceNote: {
    fontSize: 11,
    fontWeight: '800',
    color: Palette.goldenOrange,
    marginTop: 2,
  },
  discrepancyActionsRow: {
    flexDirection: 'column',
    gap: 8,
  },
  acceptPriceBtn: {
    backgroundColor: Palette.primaryRed,
    paddingVertical: 12,
    borderRadius: Radius.md,
    minHeight: 48,
    justifyContent: 'center',
    alignItems: 'center',
    ...Shadows.elevated,
  },
  acceptPriceBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  rejectPriceBtn: {
    backgroundColor: Palette.surfaceCream,
    paddingVertical: 10,
    borderRadius: Radius.md,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Palette.borderLight,
  },
  rejectPriceBtnText: {
    color: Palette.textSecondary,
    fontSize: 12,
    fontWeight: '700',
  },
  reviewItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: Palette.borderLight,
  },
  checkoutItemThumbContainer: {
    width: 48,
    height: 48,
    borderRadius: Radius.sm,
    overflow: 'hidden',
    backgroundColor: Colors.surfaceCream,
    marginRight: 10,
    borderWidth: 1,
    borderColor: Palette.borderLight,
    flexShrink: 0,
  },
  checkoutItemThumb: {
    width: '100%',
    height: '100%',
  },
  reviewItemBody: {
    flex: 1,
    minWidth: 0,
    marginRight: 8,
  },
  reviewItemHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  reviewItemTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: Palette.brandCharcoal,
    flexShrink: 1,
  },
  reviewSizePill: {
    backgroundColor: '#FFF1EF',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: Radius.xs,
    borderWidth: 1,
    borderColor: Palette.borderBrandRed,
  },
  reviewSizePillText: {
    fontSize: 9,
    fontWeight: '800',
    color: Palette.primaryRed,
  },
  reviewHalfTag: {
    backgroundColor: '#FFF8EC',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: Radius.xs,
    alignSelf: 'flex-start',
    marginTop: 2,
  },
  reviewHalfTagText: {
    fontSize: 10,
    fontWeight: '700',
    color: Palette.brandCharcoal,
  },
  reviewCustomizationText: {
    fontSize: 10,
    color: Palette.textSecondary,
    marginTop: 1,
  },
  reviewNotesText: {
    fontSize: 10,
    fontStyle: 'italic',
    color: Palette.textMuted,
    marginTop: 1,
  },
  reviewItemPrice: {
    fontSize: 13,
    fontWeight: '900',
    color: Palette.brandCharcoal,
    textAlign: 'right',
    flexShrink: 0,
  },
  costRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  costLabel: {
    fontSize: 13,
    color: Palette.textSecondary,
  },
  costValue: {
    fontSize: 13,
    fontWeight: '700',
    color: Palette.brandCharcoal,
  },
  costDiscountValue: {
    fontSize: 13,
    fontWeight: '800',
    color: Palette.statusSuccess,
  },
  costTotalRow: {
    borderTopWidth: 1,
    borderTopColor: Palette.borderLight,
    paddingTop: Spacing.md,
    marginTop: 4,
  },
  costTotalLabel: {
    fontSize: 15,
    fontWeight: '800',
    color: Palette.brandCharcoal,
  },
  costTotalValue: {
    fontSize: 18,
    fontWeight: '900',
    color: Palette.primaryRed,
  },
  primaryActionBtn: {
    backgroundColor: Palette.primaryRed,
    paddingVertical: 14,
    borderRadius: Radius.md,
    minHeight: 48,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: Spacing.sm,
    marginBottom: Spacing.md,
    ...Shadows.elevated,
  },
  primaryActionBtnDisabled: {
    opacity: 0.65,
  },
  primaryActionBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  stageNavigationHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  backStepBtn: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    backgroundColor: Palette.cardWhite,
    borderRadius: Radius.button,
    borderWidth: 1,
    borderColor: Palette.borderLight,
    minHeight: 36,
    justifyContent: 'center',
  },
  backStepBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.brandCharcoal,
  },
  pendingNoticeBanner: {
    backgroundColor: '#FEF3C7',
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: '#F59E0B',
    marginBottom: Spacing.md,
  },
  pendingNoticeTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#92400E',
    marginBottom: 4,
  },
  handoffActiveBanner: {
    backgroundColor: '#EFF6FF',
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: '#93C5FD',
    marginBottom: Spacing.md,
  },
  handoffActiveTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#1E40AF',
    marginBottom: 4,
  },
  handoffActiveText: {
    fontSize: 11,
    color: Palette.brandCharcoal,
    lineHeight: 16,
  },
  verifyingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFF7E6',
    borderRadius: Radius.md,
    padding: Spacing.sm,
    borderWidth: 1,
    borderColor: Palette.borderBrandRed,
    marginBottom: Spacing.sm,
  },
  verifyingBannerText: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.brandRed,
    marginLeft: 8,
  },
  ambiguousNoticeBanner: {
    backgroundColor: Palette.statusDangerBg,
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Palette.borderBrandRed,
    marginBottom: Spacing.md,
  },
  ambiguousNoticeTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: Palette.statusDanger,
    marginBottom: 4,
  },
  ambiguousNoticeText: {
    fontSize: 11,
    color: Palette.brandCharcoal,
    lineHeight: 16,
    marginBottom: 4,
  },
  ambiguousNoticeHelp: {
    fontSize: 10,
    color: Palette.textMuted,
  },
  paymentSummaryCard: {
    backgroundColor: Palette.cardWhite,
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    borderWidth: 1,
    borderColor: Palette.borderLight,
    ...Shadows.subtle,
  },
  paymentHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  paystackLogoBox: {
    width: 36,
    height: 36,
    borderRadius: Radius.sm,
    backgroundColor: '#0AA5DB',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  paystackLogoText: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '900',
  },
  paymentTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: Palette.brandCharcoal,
  },
  paymentSubtitle: {
    fontSize: 11,
    color: Palette.textMuted,
    marginTop: 1,
  },
  paymentAmountBox: {
    backgroundColor: Palette.surfaceCream,
    borderRadius: Radius.md,
    padding: Spacing.md,
    alignItems: 'center',
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: Palette.borderLight,
  },
  paymentAmountLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: Palette.textSecondary,
    marginBottom: 2,
  },
  paymentAmountValue: {
    fontSize: 24,
    fontWeight: '900',
    color: Palette.primaryRed,
  },
  paymentKoboSubtext: {
    fontSize: 10,
    color: Palette.textMuted,
    marginTop: 2,
  },
  paymentDetailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 5,
    borderBottomWidth: 1,
    borderBottomColor: Palette.borderLight,
  },
  paymentDetailKey: {
    fontSize: 12,
    color: Palette.textSecondary,
  },
  paymentDetailVal: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.brandCharcoal,
  },
  paymentLoadingBox: {
    paddingVertical: 24,
    alignItems: 'center',
  },
  paymentLoadingText: {
    fontSize: 12,
    color: Palette.textSecondary,
    marginTop: 8,
    fontWeight: '600',
  },
  paymentErrorBox: {
    paddingVertical: 14,
    alignItems: 'center',
  },
  paymentErrorText: {
    fontSize: 12,
    color: Palette.statusDanger,
    textAlign: 'center',
    marginBottom: 10,
  },
  retryInitBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: Palette.surfaceCream,
    borderRadius: Radius.button,
    borderWidth: 1,
    borderColor: Palette.borderLight,
    minHeight: 40,
    justifyContent: 'center',
  },
  retryInitBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.brandCharcoal,
  },
  paymentActionsRow: {
    marginTop: Spacing.md,
    gap: 8,
  },
  paystackLaunchBtn: {
    backgroundColor: '#0AA5DB',
    paddingVertical: 14,
    borderRadius: Radius.md,
    minHeight: 48,
    justifyContent: 'center',
    alignItems: 'center',
    ...Shadows.elevated,
  },
  paystackLaunchBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  qaSimulationBox: {
    backgroundColor: '#FFF4EE',
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Palette.borderBrandRed,
    marginTop: 8,
  },
  qaTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: Palette.brandCharcoal,
    marginBottom: 2,
  },
  qaSubtitle: {
    fontSize: 10,
    color: Palette.textMuted,
    marginBottom: 8,
  },
  qaSimulateBtn: {
    backgroundColor: Palette.chocolateBrown,
    paddingVertical: 10,
    borderRadius: Radius.md,
    minHeight: 48,
    justifyContent: 'center',
    alignItems: 'center',
  },
  qaSimulateBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  simulateCancelBtn: {
    backgroundColor: Palette.surfaceCream,
    paddingVertical: 12,
    borderRadius: Radius.md,
    minHeight: 48,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Palette.borderLight,
    marginTop: 4,
  },
  simulateCancelBtnText: {
    color: Palette.textSecondary,
    fontSize: 13,
    fontWeight: '700',
  },
});
