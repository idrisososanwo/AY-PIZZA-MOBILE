/**
 * Phase 4.2.6–4.2.8 — Mounted Component Integration Tests (FA-01)
 *
 * Mounts real stateful React components (`AuthModal`, `CheckoutModal`, `AccountDeletionModal`)
 * via React 19 `react-dom/client` + `React.act` with a minimal in-memory DOM shim (zero added packages),
 * exercising actual `useState`, `useEffect`, `useRef`, `useCallback`, user interactions, and AsyncStorage/Supabase/Alert callbacks.
 */

import React from 'react';
import { Alert, Linking } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { supabase } from '../config/supabase';
import { AuthModal } from '../components/AuthModal';
import { CheckoutModal } from '../components/CheckoutModal';
import { AccountDeletionModal } from '../components/AccountDeletionModal';
import { INITIAL_CART_STATE } from '../domains/cart/cart-store';
import { CartState } from '../domains/cart/cart-types';
import { customerService } from '../domains/customer/customer-service';
import { orderService } from '../domains/order/order-service';
import { paymentService } from '../domains/payment/payment-service';
import { GuestReceiptStore } from '../domains/order/guest-receipt-store';
import {
  getPendingPaymentContext,
  PENDING_PAYSTACK_CONTEXT_KEY,
  savePendingPaymentContext,
} from '../domains/payment/paystack-deep-link';
import { ACCOUNT_DELETION_PROGRESS_KEY } from '../domains/auth/local-data-cleanup';

type ReactDomRoot = {
  render: (node: React.ReactNode) => void;
  unmount: () => void;
};
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { createRoot } = require('react-dom/client') as {
  createRoot: (container: unknown) => ReactDomRoot;
};

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

// ---- Minimal Zero-Dependency In-Memory DOM + React-Native Component Harness ----

const rnPropsRegistry = new WeakMap<object, Record<string, any>>();

class MinimalTextNode {
  nodeType = 3;
  nodeValue: string;
  ownerDocument: any;
  parentNode: any = null;
  constructor(text: string, doc: any) {
    this.nodeValue = text;
    this.ownerDocument = doc;
  }
  get data() {
    return this.nodeValue;
  }
  set data(v: string) {
    this.nodeValue = v;
  }
  get textContent() {
    return this.nodeValue;
  }
  set textContent(v: string) {
    this.nodeValue = v;
  }
}

class MinimalElementNode {
  nodeType = 1;
  nodeName: string;
  tagName: string;
  ownerDocument: any;
  parentNode: any = null;
  childNodes: any[] = [];
  children: any[] = [];
  attributes: Record<string, any> = {};
  style: Record<string, any> = {};
  eventListeners: Record<string, any> = {};
  namespaceURI = 'http://www.w3.org/1999/xhtml';

  constructor(tag: string, doc: any) {
    this.nodeName = tag.toUpperCase();
    this.tagName = tag.toUpperCase();
    this.ownerDocument = doc;
  }
  setAttribute(k: string, v: any) {
    this.attributes[k] = v;
  }
  removeAttribute(k: string) {
    delete this.attributes[k];
  }
  addEventListener(t: string, fn: any) {
    this.eventListeners[t] = fn;
  }
  removeEventListener(t: string) {
    delete this.eventListeners[t];
  }
  appendChild(child: any) {
    child.parentNode = this;
    this.childNodes.push(child);
    if (child.nodeType === 1) this.children.push(child);
    return child;
  }
  insertBefore(child: any, ref: any) {
    const idx = this.childNodes.indexOf(ref);
    if (idx >= 0) this.childNodes.splice(idx, 0, child);
    else this.childNodes.push(child);
    child.parentNode = this;
    if (child.nodeType === 1 && !this.children.includes(child)) {
      this.children.push(child);
    }
    return child;
  }
  removeChild(child: any) {
    this.childNodes = this.childNodes.filter((n) => n !== child);
    this.children = this.children.filter((n) => n !== child);
    child.parentNode = null;
    return child;
  }
  contains() {
    return false;
  }
  set textContent(v: string) {
    this.childNodes = v ? [new MinimalTextNode(String(v), this.ownerDocument)] : [];
  }
  get textContent(): string {
    return this.childNodes.map((c) => c.textContent || '').join('');
  }
}

function setupMinimalDomGlobals() {
  const doc: any = {
    nodeType: 9,
    documentElement: null,
    body: null,
    activeElement: null,
    defaultView: globalThis,
    addEventListener: () => {},
    removeEventListener: () => {},
    createElement(tag: string) {
      return new MinimalElementNode(tag, doc);
    },
    createElementNS(_ns: string, tag: string) {
      return new MinimalElementNode(tag, doc);
    },
    createTextNode(text: string) {
      return new MinimalTextNode(String(text), doc);
    },
    createComment(text: string) {
      return { nodeType: 8, ownerDocument: doc, textContent: text };
    },
  };
  doc.documentElement = new MinimalElementNode('html', doc);
  doc.body = new MinimalElementNode('body', doc);
  doc.activeElement = doc.body;
  (globalThis as any).document = doc;
  (globalThis as any).window = globalThis;
  (globalThis as any).Node = MinimalElementNode;
  (globalThis as any).HTMLIFrameElement = class HTMLIFrameElement {};
  return doc;
}

const domDoc = setupMinimalDomGlobals();

jest.mock('react-native', () => {
  const ReactActual = jest.requireActual('react');
  const mk = (tagName: string) => {
    const Comp = (props: any) => {
      const ref = ReactActual.useCallback(
        (el: any) => {
          if (el) rnPropsRegistry.set(el, props);
        },
        [props]
      );
      return ReactActual.createElement(
        `rn-${tagName.toLowerCase()}`,
        {
          ref,
          'data-testid': props?.testID,
        },
        props?.children
      );
    };
    Comp.displayName = tagName;
    return Comp;
  };

  const ModalComp = (props: any) => {
    const ref = ReactActual.useCallback(
      (el: any) => {
        if (el) rnPropsRegistry.set(el, props);
      },
      [props]
    );
    if (!props?.visible) return null;
    return ReactActual.createElement(
      'rn-modal',
      { ref, 'data-testid': props?.testID },
      props?.children
    );
  };

  return {
    Platform: {
      OS: 'ios',
      select: jest.fn((d: any) => d.ios || d.default),
    },
    StyleSheet: {
      create: (s: any) => s,
      absoluteFill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
    },
    Dimensions: {
      get: jest.fn(() => ({ width: 390, height: 844, scale: 2, fontScale: 1 })),
      addEventListener: jest.fn(() => ({ remove: jest.fn() })),
    },
    AppState: {
      currentState: 'active',
      addEventListener: jest.fn(() => ({ remove: jest.fn() })),
    },
    View: mk('View'),
    Text: mk('Text'),
    Image: mk('Image'),
    TouchableOpacity: mk('TouchableOpacity'),
    TouchableWithoutFeedback: mk('TouchableWithoutFeedback'),
    ScrollView: mk('ScrollView'),
    KeyboardAvoidingView: mk('KeyboardAvoidingView'),
    ActivityIndicator: mk('ActivityIndicator'),
    TextInput: mk('TextInput'),
    Modal: ModalComp,
    Alert: {
      alert: jest.fn(),
    },
    Linking: {
      openURL: jest.fn(async () => true),
      canOpenURL: jest.fn(async () => true),
      getInitialURL: jest.fn(async () => null),
      addEventListener: jest.fn(() => ({ remove: jest.fn() })),
    },
    Keyboard: {
      dismiss: jest.fn(),
    },
    BackHandler: {
      addEventListener: jest.fn(() => ({ remove: jest.fn() })),
    },
  };
});

jest.mock('react-native-svg', () => {
  const ReactActual = jest.requireActual('react');
  const svgTag = (name: string) => (props: any) =>
    ReactActual.createElement(`rn-svg-${name.toLowerCase()}`, null, props?.children);
  return {
    __esModule: true,
    default: svgTag('Svg'),
    Svg: svgTag('Svg'),
    Path: svgTag('Path'),
    Circle: svgTag('Circle'),
    Rect: svgTag('Rect'),
    Line: svgTag('Line'),
    G: svgTag('G'),
  };
});

jest.mock('../config/supabase', () => ({
  supabase: {
    auth: {
      getSession: jest.fn(async () => ({ data: { session: null }, error: null })),
      updateUser: jest.fn(async () => ({ data: { user: { id: 'usr-1' } }, error: null })),
      signInWithPassword: jest.fn(),
      signUp: jest.fn(),
      resetPasswordForEmail: jest.fn(async () => ({ error: null })),
      resend: jest.fn(async () => ({ error: null })),
      signOut: jest.fn(async () => ({ error: null })),
      onAuthStateChange: jest.fn(() => ({
        data: { subscription: { unsubscribe: jest.fn() } },
      })),
    },
    from: jest.fn(() => ({
      insert: jest.fn(async () => ({ error: null })),
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      single: jest.fn(async () => ({ data: null, error: null })),
    })),
    rpc: jest.fn(async () => ({ data: null, error: null })),
  },
}));

const mockWebViewLastProps: { current: any } = { current: null };

jest.mock('../components/PaystackWebViewModal', () => {
  const ReactActual = jest.requireActual('react');
  return {
    PaystackWebViewModal: (props: any) => {
      mockWebViewLastProps.current = props;
      if (!props?.visible) return null;
      return ReactActual.createElement('rn-mock-webview', { 'data-testid': 'mock-paystack-webview' });
    },
  };
});

jest.mock('../components/SavedAddressesModal', () => ({
  SavedAddressesModal: () => null,
}));

jest.mock('../components/LandmarkPickerModal', () => ({
  LandmarkPickerModal: () => null,
}));

function mountElement(element: React.ReactElement) {
  const container = domDoc.createElement('div');
  const root: ReactDomRoot = createRoot(container);
  (React as any).act(() => {
    root.render(element);
  });

  const findByTestId = (testID: string, node: any = container): MinimalElementNode | null => {
    if (!node) return null;
    if (node.attributes?.['data-testid'] === testID) return node;
    for (const child of node.childNodes || []) {
      const found = findByTestId(testID, child);
      if (found) return found;
    }
    return null;
  };

  const findByTagAndText = (
    tagName: string,
    textSubstring: string,
    node: any = container
  ): MinimalElementNode | null => {
    if (!node) return null;
    for (const child of node.childNodes || []) {
      const found = findByTagAndText(tagName, textSubstring, child);
      if (found) return found;
    }
    if (
      node.tagName === tagName.toUpperCase() &&
      typeof node.textContent === 'string' &&
      node.textContent.includes(textSubstring)
    ) {
      return node;
    }
    return null;
  };

  const getProps = (node: MinimalElementNode | null) =>
    node ? rnPropsRegistry.get(node) || {} : {};

  const getText = (node: any = container): string => {
    if (!node) return '';
    return node.textContent || '';
  };

  return {
    container,
    findByTestId,
    findByTagAndText,
    getProps,
    getText,
    rerender(nextElement: React.ReactElement) {
      (React as any).act(() => {
        root.render(nextElement);
      });
    },
    unmount() {
      (React as any).act(() => {
        root.unmount();
      });
    },
  };
}

async function flushMicrotasks() {
  await (React as any).act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe('FA-01 — Mounted Component Integration Tests (AuthModal, CheckoutModal, AccountDeletionModal)', () => {
  beforeEach(async () => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
    mockWebViewLastProps.current = null;
    await AsyncStorage.clear();
    (SecureStore as unknown as { __resetMock?: () => void }).__resetMock?.();
    await GuestReceiptStore.clearAllReceipts();
  });

  describe('1. AuthModal — Recovery UI Gating, Submission & Abandonment', () => {
    it('hides password inputs and Update Password button when recovery session is invalid/expired and switches to forgot mode on CTA press', () => {
      const onClose = jest.fn();
      const onRecoveryAbandoned = jest.fn();

      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: { user: { id: 'cust-1' } } },
        error: null,
      });

      const tree = mountElement(
        React.createElement(AuthModal, {
          visible: true,
          initialMode: 'recovery',
          hasRecoverySession: false,
          initialRecoveryError: 'This recovery link has expired.',
          onClose,
          onSuccess: jest.fn(),
          onRecoveryCompleted: jest.fn(),
          onRecoveryAbandoned,
        })
      );

      expect(tree.findByTestId('input-password')).toBeNull();
      expect(tree.findByTestId('input-confirm-password')).toBeNull();
      expect(tree.findByTestId('auth-primary-submit-btn')).toBeNull();

      const banner = tree.findByTestId('recovery-error-banner');
      expect(banner).not.toBeNull();
      expect(tree.getText(banner)).toContain('expired');

      const requestNewBtn = tree.findByTestId('btn-request-new-recovery');
      expect(requestNewBtn).not.toBeNull();
      (React as any).act(() => {
        tree.getProps(requestNewBtn).onPress();
      });

      // Mode switched to 'forgot' -> Send Recovery Email submit button is now shown; no abandonment sign-out fired
      expect(tree.getText(tree.findByTestId('auth-primary-submit-btn'))).toContain('Send Recovery Email');
      expect(onRecoveryAbandoned).not.toHaveBeenCalled();

      tree.unmount();
    });

    it('renders password fields for valid recovery session, enforces validation, updates password cleanly, and invokes onRecoveryCompleted', async () => {
      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: { access_token: 'rec-jwt', user: { id: 'cust-rec-1' } } },
        error: null,
      });
      (supabase.auth.updateUser as jest.Mock).mockResolvedValueOnce({
        data: { user: { id: 'cust-rec-1' } },
        error: null,
      });

      const onClose = jest.fn();
      const onRecoveryCompleted = jest.fn();
      const onRecoveryAbandoned = jest.fn();

      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: { user: { id: 'cust-1' } } },
        error: null,
      });

      const tree = mountElement(
        React.createElement(AuthModal, {
          visible: true,
          initialMode: 'recovery',
          hasRecoverySession: true,
          onClose,
          onSuccess: jest.fn(),
          onRecoveryCompleted,
          onRecoveryAbandoned,
        })
      );

      expect(tree.findByTestId('input-password')).not.toBeNull();
      expect(tree.findByTestId('input-confirm-password')).not.toBeNull();
      expect(tree.getText(tree.findByTestId('auth-primary-submit-btn'))).toContain('Update Password');

      // Enter mismatched passwords -> validation prevents updateUser
      (React as any).act(() => {
        tree.getProps(tree.findByTestId('input-password')).onChangeText('StrongPass1!');
        tree.getProps(tree.findByTestId('input-confirm-password')).onChangeText('Mismatch2!');
      });
      await (React as any).act(async () => {
        await tree.getProps(tree.findByTestId('auth-primary-submit-btn')).onPress();
      });
      expect(supabase.auth.updateUser).not.toHaveBeenCalled();
      expect(tree.getText(tree.findByTestId('recovery-error-banner'))).toContain('Passwords do not match');

      // Enter matching valid password -> succeeds, completes recovery without calling onRecoveryAbandoned
      (React as any).act(() => {
        tree.getProps(tree.findByTestId('input-confirm-password')).onChangeText('StrongPass1!');
      });
      await (React as any).act(async () => {
        await tree.getProps(tree.findByTestId('auth-primary-submit-btn')).onPress();
      });

      expect(supabase.auth.updateUser).toHaveBeenCalledWith({ password: 'StrongPass1!' });
      expect(onRecoveryCompleted).toHaveBeenCalledTimes(1);
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(onRecoveryAbandoned).not.toHaveBeenCalled();
      // Sensitive password state was wiped from controlled inputs
      expect(tree.getProps(tree.findByTestId('input-password')).value).toBe('');
      expect(tree.getProps(tree.findByTestId('input-confirm-password')).value).toBe('');

      tree.unmount();
    });

    it('invokes onRecoveryAbandoned when closing valid recovery mode before password update', async () => {
      const onClose = jest.fn();
      const onRecoveryAbandoned = jest.fn();

      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: { user: { id: 'cust-1' } } },
        error: null,
      });

      const tree = mountElement(
        React.createElement(AuthModal, {
          visible: true,
          initialMode: 'recovery',
          hasRecoverySession: true,
          onClose,
          onSuccess: jest.fn(),
          onRecoveryCompleted: jest.fn(),
          onRecoveryAbandoned,
        })
      );

      (React as any).act(() => {
        tree.getProps(tree.findByTestId('input-password')).onChangeText('PartialPass9');
      });
      await (React as any).act(async () => {
        await tree.getProps(tree.findByTestId('auth-close-btn')).onPress();
      });

      expect(onRecoveryAbandoned).toHaveBeenCalledTimes(1);
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(tree.getProps(tree.findByTestId('input-password')).value).toBe('');

      tree.unmount();
    });

    it('invokes onRecoveryAbandoned when switching from active recovery back to Sign In via "Back to Sign In"', async () => {
      const onRecoveryAbandoned = jest.fn();
      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: { user: { id: 'cust-1' } } },
        error: null,
      });

      const tree = mountElement(
        React.createElement(AuthModal, {
          visible: true,
          initialMode: 'recovery',
          hasRecoverySession: true,
          onClose: jest.fn(),
          onSuccess: jest.fn(),
          onRecoveryCompleted: jest.fn(),
          onRecoveryAbandoned,
        })
      );

      const backBtn = tree.findByTagAndText('rn-touchableopacity', 'Back to Sign In');
      expect(backBtn).not.toBeNull();
      await (React as any).act(async () => {
        await tree.getProps(backBtn).onPress();
      });

      expect(onRecoveryAbandoned).toHaveBeenCalledTimes(1);
      expect(tree.getText(tree.findByTestId('auth-primary-submit-btn'))).toContain('Sign In to AY Pizza');

      tree.unmount();
    });

    it('renders single unambiguous success state when onRecoveryCompleted revokes hasRecoverySession before onClose finishes (Redmi 13C regression)', async () => {
      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: { access_token: 'rec-jwt-race', user: { id: 'cust-race-1' } } },
        error: null,
      });
      (supabase.auth.updateUser as jest.Mock).mockResolvedValueOnce({
        data: { user: { id: 'cust-race-1' } },
        error: null,
      });

      let resolveRefresh!: () => void;
      const refreshPromise = new Promise<void>((resolve) => {
        resolveRefresh = resolve;
      });
      const onClose = jest.fn();
      const onRecoveryAbandoned = jest.fn();
      const onRecoveryCompletedSpy = jest.fn();

      // Replicate App.tsx parent state wrapper where onRecoveryCompleted synchronously clears
      // hasRecoverySession BEFORE await refreshCustomer() resolves and BEFORE onClose() runs.
      const Harness = () => {
        const [visible, setVisible] = React.useState(true);
        const [hasSession, setHasSession] = React.useState(true);
        const [recoveryErr, setRecoveryErr] = React.useState<string | null>(null);

        return React.createElement(AuthModal, {
          visible,
          initialMode: 'recovery',
          hasRecoverySession: hasSession,
          initialRecoveryError: recoveryErr,
          onClose: () => {
            onClose();
            setVisible(false);
          },
          onSuccess: jest.fn(),
          onRecoveryCompleted: async () => {
            onRecoveryCompletedSpy();
            setHasSession(false);
            setRecoveryErr(null);
            await refreshPromise;
          },
          onRecoveryAbandoned,
        });
      };

      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: { user: { id: 'cust-1' } } },
        error: null,
      });

      const tree = mountElement(React.createElement(Harness));

      (React as any).act(() => {
        tree.getProps(tree.findByTestId('input-password')).onChangeText('FreshPass99!');
        tree.getProps(tree.findByTestId('input-confirm-password')).onChangeText('FreshPass99!');
      });

      // Trigger submit without resolving refreshPromise yet — captures exact in-flight render
      let submitPromise!: Promise<void>;
      await (React as any).act(async () => {
        submitPromise = tree.getProps(tree.findByTestId('auth-primary-submit-btn')).onPress();
        await Promise.resolve();
        await Promise.resolve();
      });

      // Must NOT show expired-link error, Request New Recovery Link CTA, or "Choose a new password"
      expect(tree.findByTestId('recovery-error-banner')).toBeNull();
      expect(tree.findByTestId('btn-request-new-recovery')).toBeNull();
      const fullTextDuringCompletion = tree.getText();
      expect(fullTextDuringCompletion).not.toContain('This password recovery link is invalid or has expired');
      expect(fullTextDuringCompletion).not.toContain('Choose a new password');
      expect(fullTextDuringCompletion).toContain('Password updated! You can continue with your account.');
      expect(fullTextDuringCompletion).toContain('Password updated');

      // Finish async profile refresh -> onClose runs once, abandonment never fires
      await (React as any).act(async () => {
        resolveRefresh();
        await submitPromise;
      });

      expect(onRecoveryCompletedSpy).toHaveBeenCalledTimes(1);
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(onRecoveryAbandoned).not.toHaveBeenCalled();

      tree.unmount();
    });

    it('clears obsolete errors on valid session hydration, resists delayed initialRecoveryError after completion, and allows signing in', async () => {
      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: { access_token: 'rec-jwt-2', user: { id: 'cust-rec-2' } } },
        error: null,
      });
      (supabase.auth.updateUser as jest.Mock).mockResolvedValueOnce({
        data: { user: { id: 'cust-rec-2' } },
        error: null,
      });

      const onClose = jest.fn();
      const onRecoveryCompleted = jest.fn();

      const buildModal = (props: Partial<React.ComponentProps<typeof AuthModal>> = {}) =>
        React.createElement(AuthModal, {
          visible: true,
          initialMode: 'recovery',
          hasRecoverySession: false,
          initialRecoveryError: 'This password recovery link is invalid, expired, or has already been used.',
          onClose,
          onSuccess: jest.fn(),
          onRecoveryCompleted,
          onRecoveryAbandoned: jest.fn(),
          ...props,
        });

      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: { user: { id: 'cust-1' } } },
        error: null,
      });

      const tree = mountElement(buildModal());
      expect(tree.findByTestId('recovery-error-banner')).not.toBeNull();

      // Hydrating valid recovery session clears obsolete initialRecoveryError cleanly
      tree.rerender(
        buildModal({
          hasRecoverySession: true,
          initialRecoveryError: null,
        })
      );
      expect(tree.findByTestId('recovery-error-banner')).toBeNull();
      expect(tree.findByTestId('input-password')).not.toBeNull();

      // Submit valid password update
      (React as any).act(() => {
        tree.getProps(tree.findByTestId('input-password')).onChangeText('NextPass88!');
        tree.getProps(tree.findByTestId('input-confirm-password')).onChangeText('NextPass88!');
      });
      await (React as any).act(async () => {
        await tree.getProps(tree.findByTestId('auth-primary-submit-btn')).onPress();
      });

      expect(onRecoveryCompleted).toHaveBeenCalledTimes(1);
      expect(tree.getText()).toContain('Password updated! You can continue with your account.');

      // Delayed invalid-link prop update after completion cannot render obsolete error banner
      tree.rerender(
        buildModal({
          hasRecoverySession: false,
          initialRecoveryError: 'This password recovery link is invalid or has expired.',
        })
      );
      expect(tree.findByTestId('recovery-error-banner')).toBeNull();
      expect(tree.getText()).not.toContain('Choose a new password');
      expect(tree.getText()).toContain('Password updated! You can continue with your account.');

      // User can leave completed recovery flow via "Back to Sign In" cleanly
      const backBtn = tree.findByTagAndText('rn-touchableopacity', 'Back to Sign In');
      expect(backBtn).not.toBeNull();
      await (React as any).act(async () => {
        await tree.getProps(backBtn).onPress();
      });
      expect(tree.getText(tree.findByTestId('auth-primary-submit-btn'))).toContain('Sign In to AY Pizza');

      tree.unmount();
    });

    it('surfaces genuine updateUser failure cleanly without showing any success message or calling onRecoveryCompleted', async () => {
      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: { access_token: 'rec-jwt-fail', user: { id: 'cust-rec-fail' } } },
        error: null,
      });
      (supabase.auth.updateUser as jest.Mock).mockResolvedValueOnce({
        data: { user: null },
        error: { message: 'New password should be different from the old password.' },
      });

      const onClose = jest.fn();
      const onRecoveryCompleted = jest.fn();
      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: { user: { id: 'cust-1' } } },
        error: null,
      });

      const tree = mountElement(
        React.createElement(AuthModal, {
          visible: true,
          initialMode: 'recovery',
          hasRecoverySession: true,
          onClose,
          onSuccess: jest.fn(),
          onRecoveryCompleted,
          onRecoveryAbandoned: jest.fn(),
        })
      );

      (React as any).act(() => {
        tree.getProps(tree.findByTestId('input-password')).onChangeText('SamePass1!');
        tree.getProps(tree.findByTestId('input-confirm-password')).onChangeText('SamePass1!');
      });
      await (React as any).act(async () => {
        await tree.getProps(tree.findByTestId('auth-primary-submit-btn')).onPress();
      });

      expect(onRecoveryCompleted).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();
      expect(tree.getText(tree.findByTestId('recovery-error-banner'))).toContain(
        'different from the old password'
      );
      expect(tree.getText()).not.toContain('Password updated! You can continue with your account.');
      expect(tree.getText()).toContain('Choose a new password');

      tree.unmount();
    });

    it('preserves forgot-password email submission and notifies onRecoveryRequested cleanly', async () => {
      const onRecoveryRequested = jest.fn();
      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: { user: { id: 'cust-1' } } },
        error: null,
      });

      const tree = mountElement(
        React.createElement(AuthModal, {
          visible: true,
          initialMode: 'forgot',
          onClose: jest.fn(),
          onSuccess: jest.fn(),
          onRecoveryRequested,
        })
      );

      const emailInput = tree.findByTagAndText('rn-textinput', '') ||
        (() => {
          const stack: any[] = [tree.container];
          while (stack.length > 0) {
            const node = stack.shift();
            if (node?.tagName === 'RN-TEXTINPUT') return node;
            stack.push(...(node?.childNodes || []));
          }
          return null;
        })();
      expect(emailInput).not.toBeNull();
      (React as any).act(() => {
        tree.getProps(emailInput).onChangeText('student@unilag.edu.ng');
      });

      await (React as any).act(async () => {
        await tree.getProps(tree.findByTestId('auth-primary-submit-btn')).onPress();
      });

      expect(onRecoveryRequested).toHaveBeenCalledTimes(1);
      expect(supabase.auth.resetPasswordForEmail).toHaveBeenCalledWith('student@unilag.edu.ng', {
        redirectTo: 'aypizza://reset-password',
      });
      expect(tree.getText()).toContain('Password recovery instructions sent to your email.');
      expect(tree.findByTestId('recovery-error-banner')).toBeNull();

      tree.unmount();
    });
  });

  describe('2. CheckoutModal — Persistence Failure Blocks External Browser Handoff & Preserves In-App Flow', () => {
    const sampleCartState: CartState = {
      ...INITIAL_CART_STATE,
      fulfillmentType: 'pickup',
      deliveryFee: 0,
      subtotal: 8500,
      estimatedTotal: 8500,
      itemCount: 1,
      isReadyForCheckout: true,
      checkoutBlockers: [],
      items: [
        {
          id: 'c1',
          itemHash: 'h1',
          productId: 'p1',
          productName: 'Pepperoni Classic',
          categorySlug: 'pizza',
          imageUrl: null,
          basePrice: 8500,
          customizations: [],
          quantity: 1,
          unitPrice: 8500,
          lineTotal: 8500,
        },
      ],
    };

    it('surfaces init storage warning while preserving in-app WebView and blocks external browser handoff on persistence failure', async () => {
      jest.spyOn(orderService, 'createAuthoritativeOrder').mockResolvedValueOnce({
        success: true,
        orderId: 'ord-chk-1',
        orderNumber: 'AYP-CHK1',
        receiptToken: 'rcpt-chk-1',
        total: 8500,
        totalInKobo: 850000,
      } as any);

      jest.spyOn(paymentService, 'initializePayment').mockResolvedValueOnce({
        success: true,
        reference: 'ref_chk_1',
        authorizationUrl: 'https://checkout.paystack.com/pay/ref_chk_1',
      } as any);

      const onActivePaymentContextChange = jest.fn();

      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: { user: { id: 'cust-1' } } },
        error: null,
      });

      const tree = mountElement(
        React.createElement(CheckoutModal, {
          visible: true,
          cartState: sampleCartState,
          customerProfile: {
            id: 'cust-1',
            fullName: 'Adebayo Idris',
            phone: '08123456789',
            email: 'ade@unilag.edu.ng',
            role: 'customer',
          } as any,
          onClose: jest.fn(),
          onPaymentSuccess: jest.fn(),
          onActivePaymentContextChange,
        })
      );

      // Fail AsyncStorage write on pending context during initializePaymentSession
      jest
        .spyOn(AsyncStorage, 'setItem')
        .mockRejectedValueOnce(new Error('Disk quota full on init'));

      await (React as any).act(async () => {
        await tree.getProps(tree.findByTestId('btn-proceed-to-payment')).onPress();
      });
      await flushMicrotasks();

      // Stage 3 rendered, active context reported, and init warning surfaced without blocking in-app flow
      expect(tree.findByTestId('checkout-stage-3')).not.toBeNull();
      expect(onActivePaymentContextChange).toHaveBeenCalledWith({
        visible: true,
        checkoutStep: 3,
        orderId: 'ord-chk-1',
        paymentReference: 'ref_chk_1',
      });
      const warningBanner = tree.findByTestId('ambiguous-payment-banner');
      expect(warningBanner).not.toBeNull();
      expect(tree.getText(warningBanner)).toContain('External-browser payment recovery storage is unavailable');

      // In-app Paystack WebView STILL opens cleanly
      (React as any).act(() => {
        tree.getProps(tree.findByTestId('btn-paystack-launch')).onPress();
      });
      expect(mockWebViewLastProps.current?.visible).toBe(true);

      // Attempting external browser fallback when storage write fails MUST block Linking.openURL
      jest
        .spyOn(AsyncStorage, 'setItem')
        .mockRejectedValueOnce(new Error('Disk quota full on handoff'));

      await (React as any).act(async () => {
        await mockWebViewLastProps.current.onOpenInBrowserFallback(
          'https://checkout.paystack.com/pay/ref_chk_1'
        );
      });

      expect(Linking.openURL).not.toHaveBeenCalled();
      expect(Alert.alert).toHaveBeenCalledWith(
        'External Browser Checkout Blocked',
        expect.stringContaining('external browser checkout was stopped')
      );
      expect(tree.getText(tree.findByTestId('ambiguous-payment-banner'))).toContain(
        'external browser checkout was stopped'
      );

      // Once storage recovers, external browser handoff persists context and opens URL cleanly
      await (React as any).act(async () => {
        await mockWebViewLastProps.current.onOpenInBrowserFallback(
          'https://checkout.paystack.com/pay/ref_chk_1'
        );
      });
      expect(Linking.openURL).toHaveBeenCalledWith('https://checkout.paystack.com/pay/ref_chk_1');
      expect((await getPendingPaymentContext())?.reference).toBe('ref_chk_1');

      tree.unmount();
    });

    it('cancelling PaystackWebViewModal returns to Stage 3, preserves order and cart, skips verification/settlement, and allows retry without duplicate order', async () => {
      jest.spyOn(orderService, 'createAuthoritativeOrder').mockResolvedValue({
        success: true,
        orderId: 'ord-cancel-retry-1',
        orderNumber: 'AYP-CR-01',
        receiptToken: 'rcpt-cr-01',
        total: 8500,
        totalInKobo: 850000,
      } as any);
      jest.spyOn(paymentService, 'initializePayment').mockResolvedValue({
        success: true,
        authorizationUrl: 'https://checkout.paystack.com/pay/ref_cr_01',
        reference: 'ref_cr_01',
      } as any);
      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: { user: { id: 'cust-cr-1' } } },
        error: null,
      });
      const verifySpy = jest.spyOn(paymentService, 'verifyPayment');
      const onPaymentSuccess = jest.fn();
      const onClose = jest.fn();

      const tree = mountElement(
        React.createElement(CheckoutModal, {
          visible: true,
          cartState: sampleCartState,
          customerProfile: {
            id: 'cust-cr-1',
            fullName: 'Adebayo Idris',
            phone: '08123456789',
            email: 'ade@unilag.edu.ng',
            role: 'customer',
          } as any,
          onClose,
          onPaymentSuccess,
        })
      );

      await (React as any).act(async () => {
        await tree.getProps(tree.findByTestId('btn-proceed-to-payment')).onPress();
      });
      await flushMicrotasks();

      expect(orderService.createAuthoritativeOrder).toHaveBeenCalledTimes(1);
      expect(tree.findByTestId('checkout-stage-3')).not.toBeNull();

      // Open PaystackWebViewModal
      (React as any).act(() => {
        tree.getProps(tree.findByTestId('btn-paystack-launch')).onPress();
      });
      expect(mockWebViewLastProps.current?.visible).toBe(true);

      // Customer taps Paystack's Cancel Payment -> invokes onCancel
      (React as any).act(() => {
        mockWebViewLastProps.current.onCancel();
      });

      // WebView closes while CheckoutModal stays on Stage 3 with preserved order
      expect(mockWebViewLastProps.current?.visible).toBe(false);
      expect(tree.findByTestId('checkout-stage-3')).not.toBeNull();
      expect(onClose).not.toHaveBeenCalled();
      expect(onPaymentSuccess).not.toHaveBeenCalled();
      expect(verifySpy).not.toHaveBeenCalled();
      expect(tree.getText(tree.findByTestId('ambiguous-payment-banner'))).toContain(
        'Payment was cancelled'
      );

      // Retrying "Pay with Paystack" reopens the WebView without creating a duplicate order
      (React as any).act(() => {
        tree.getProps(tree.findByTestId('btn-paystack-launch')).onPress();
      });
      expect(mockWebViewLastProps.current?.visible).toBe(true);
      expect(orderService.createAuthoritativeOrder).toHaveBeenCalledTimes(1);

      tree.unmount();
    });
  });

  describe('3. AccountDeletionModal — Confirmation Gating, Unresolved Payment Decision, Checkpoint Failure & Retry UI', () => {
    it('enforces destructive checkbox confirmation, unresolved payment Alert prompt, retry UI on SecureStore failure, and hides retry notice when checkpoint fails', async () => {
      await GuestReceiptStore.saveReceipt('ord-del-1', 'AYP-DEL1', 'rcpt-del-1', {
        ownershipScope: 'authenticated',
        ownerCustomerId: 'usr-del-ui',
      });
      await GuestReceiptStore.saveReceipt('ord-del-2', 'AYP-DEL2', 'rcpt-del-2', {
        ownershipScope: 'authenticated',
        ownerCustomerId: 'usr-del-ui',
      });
      await savePendingPaymentContext({
        orderId: 'ord-del-1',
        orderNumber: 'AYP-DEL1',
        reference: 'ref_del_1',
        ownershipScope: 'authenticated',
        ownerCustomerId: 'usr-del-ui',
      });

      jest.spyOn(orderService, 'getOrderReceipt').mockResolvedValue({
        success: true,
        order: { id: 'ord-del-1', status: 'PENDING_PAYMENT' },
      } as any);
      jest.spyOn(paymentService, 'verifyPayment').mockResolvedValue({
        success: false,
        outcome: 'PENDING',
        error: 'Awaiting settlement',
      } as any);

      const onSuccess = jest.fn();
      const onClose = jest.fn();

      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: { user: { id: 'cust-1' } } },
        error: null,
      });

      const tree = mountElement(
        React.createElement(AccountDeletionModal, {
          visible: true,
          userId: 'usr-del-ui',
          onClose,
          onSuccess,
        })
      );
      await flushMicrotasks();

      // Dynamic receipt & pending payment warnings rendered cleanly
      expect(tree.getText(tree.findByTestId('deletion-receipt-impact-warning'))).toContain(
        '2 offline/guest order receipts'
      );
      expect(tree.getText(tree.findByTestId('deletion-pending-payment-warning'))).toContain(
        'AYP-DEL1'
      );

      // Submit button disabled until checkbox confirmed
      expect(tree.getProps(tree.findByTestId('btn-confirm-deletion-request')).disabled).toBe(true);
      (React as any).act(() => {
        tree.getProps(tree.findByTestId('checkbox-confirm-destructive-cleanup')).onPress();
      });
      expect(tree.getProps(tree.findByTestId('btn-confirm-deletion-request')).disabled).toBe(false);

      // Submit triggers unresolved payment Alert instead of silently wiping data
      await (React as any).act(async () => {
        await tree.getProps(tree.findByTestId('btn-confirm-deletion-request')).onPress();
      });

      const alertCalls = (Alert.alert as jest.Mock).mock.calls;
      const unresolvedAlert = alertCalls.find((c) => c[0] === 'Unresolved Payment Detected');
      expect(unresolvedAlert).toBeDefined();
      const discardAction = unresolvedAlert[2].find(
        (b: any) => b.text === 'Discard Recovery & Continue'
      );
      expect(discardAction).toBeDefined();

      // Force SecureStore failure after server request acceptance -> retry notice rendered without calling onSuccess
      const deletionSpy = jest
        .spyOn(customerService, 'requestAccountDeletion')
        .mockResolvedValue({ success: true });
      jest.spyOn(GuestReceiptStore, 'clearReceiptsForCustomer').mockResolvedValueOnce(false);

      await (React as any).act(async () => {
        discardAction.onPress();
        await Promise.resolve();
        await Promise.resolve();
      });
      await flushMicrotasks();

      expect(onSuccess).not.toHaveBeenCalled();
      expect(tree.findByTestId('deletion-retry-notice')).not.toBeNull();
      expect(tree.getText(tree.findByTestId('btn-confirm-deletion-request'))).toContain(
        'Retry Local Device Cleanup'
      );

      // Retry submission succeeds -> skips duplicate audit request & completes callbacks
      await (React as any).act(async () => {
        await tree.getProps(tree.findByTestId('btn-confirm-deletion-request')).onPress();
      });
      await flushMicrotasks();

      expect(deletionSpy).toHaveBeenCalledTimes(1);
      expect(onSuccess).toHaveBeenCalledTimes(1);
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(await GuestReceiptStore.getAllReceipts()).toEqual([]);

      tree.unmount();

      // Now verify checkpoint persistence failure hides retry notice and keeps user informed
      await AsyncStorage.setItem(PENDING_PAYSTACK_CONTEXT_KEY, '');
      await AsyncStorage.removeItem(PENDING_PAYSTACK_CONTEXT_KEY);
      await AsyncStorage.removeItem(ACCOUNT_DELETION_PROGRESS_KEY);

      const failTree = mountElement(
        React.createElement(AccountDeletionModal, {
          visible: true,
          userId: 'usr-ckpt-ui',
          onClose: jest.fn(),
          onSuccess: jest.fn(),
        })
      );
      await flushMicrotasks();

      (React as any).act(() => {
        failTree.getProps(failTree.findByTestId('checkbox-confirm-destructive-cleanup')).onPress();
      });

      jest
        .spyOn(AsyncStorage, 'setItem')
        .mockResolvedValueOnce(undefined as any) // preflight ok
        .mockRejectedValueOnce(new Error('Storage full post-accept UI'));

      await (React as any).act(async () => {
        await failTree.getProps(failTree.findByTestId('btn-confirm-deletion-request')).onPress();
      });
      await flushMicrotasks();

      expect(failTree.findByTestId('deletion-retry-notice')).toBeNull();
      expect(failTree.getText()).toContain('Storage full post-accept UI');

      failTree.unmount();
    });
  });
});
