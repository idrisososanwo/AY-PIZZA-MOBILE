/**
 * ENV-GUARD-01 — Paystack Environment & Credential Isolation Test Suite
 *
 * Covers:
 * 1. Valid development, staging, and production configurations.
 * 2. Missing and malformed EXPO_PUBLIC_APP_ENV (never defaults to development).
 * 3. Missing, malformed, placeholder, secret (sk_*), and mismatched Paystack public keys.
 * 4. Test key (pk_test_) rejection in production.
 * 5. Live key (pk_live_) rejection in staging and development.
 * 6. Startup enforcement in App.tsx and supabase.ts without exposing secrets.
 * 7. Synthetic sandbox-mock- checkout restricted strictly to explicit development.
 * 8. Staging and production rejection of synthetic mock success on server/network errors.
 * 9. EAS production profile APP_VARIANT pinning in eas.json.
 * 10. Real Edge Function server env/key-prefix and Paystack transaction domain enforcement.
 * 11. Preservation of Paystack webhook HMAC-SHA512, currency/kobo checks, and idempotent settlement.
 */

/* eslint-disable @typescript-eslint/no-require-imports */
import type React from 'react';
import * as envModule from '../config/env';
import {
  validatePaystackServerEnv,
  validatePaystackTransactionDomain,
} from '../../supabase/functions/_shared/paystack-env';
import { createPaystackInitHandler } from '../../supabase/functions/paystack-init/handler';
import { createPaystackWebhookHandler } from '../../supabase/functions/paystack-webhook/handler';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ts = require('typescript');
declare const __dirname: string;
type CreateRootFn = (container: unknown) => { render: (node: React.ReactNode) => void; unmount: () => void };

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

class MockTextNode {
  nodeType = 3;
  nodeValue: string;
  ownerDocument: any;
  parentNode: any = null;
  constructor(text: string, doc: any) {
    this.nodeValue = text;
    this.ownerDocument = doc;
  }
  get textContent() {
    return this.nodeValue;
  }
}

class MockElementNode {
  nodeType = 1;
  tagName: string;
  ownerDocument: any;
  parentNode: any = null;
  childNodes: any[] = [];
  props: Record<string, any> = {};
  eventListeners: Record<string, any[]> = {};
  style: Record<string, any> = {};
  constructor(tag: string, doc: any) {
    this.tagName = tag.toUpperCase();
    this.ownerDocument = doc;
  }
  appendChild(child: any) {
    if (child.parentNode) {
      const idx = child.parentNode.childNodes.indexOf(child);
      if (idx >= 0) child.parentNode.childNodes.splice(idx, 1);
    }
    child.parentNode = this;
    this.childNodes.push(child);
    return child;
  }
  insertBefore(child: any, ref: any) {
    const idx = this.childNodes.indexOf(ref);
    if (idx < 0) return this.appendChild(child);
    child.parentNode = this;
    this.childNodes.splice(idx, 0, child);
    return child;
  }
  removeChild(child: any) {
    const idx = this.childNodes.indexOf(child);
    if (idx >= 0) {
      this.childNodes.splice(idx, 1);
      child.parentNode = null;
    }
    return child;
  }
  setAttribute(name: string, val: any) {
    this.props[name] = val;
  }
  getAttribute(name: string) {
    return this.props[name];
  }
  removeAttribute(name: string) {
    delete this.props[name];
  }
  addEventListener(type: string, fn: any) {
    if (!this.eventListeners[type]) this.eventListeners[type] = [];
    this.eventListeners[type].push(fn);
  }
  removeEventListener(type: string, fn: any) {
    if (!this.eventListeners[type]) return;
    this.eventListeners[type] = this.eventListeners[type].filter((f) => f !== fn);
  }
  get textContent(): string {
    return this.childNodes.map((c: any) => c.textContent || '').join('');
  }
  set textContent(val: string) {
    this.childNodes = val ? [new MockTextNode(String(val), this.ownerDocument)] : [];
  }
}

function createMockDocument() {
  const doc: any = {
    nodeType: 9,
    documentElement: null,
    body: null,
    activeElement: null,
    defaultView: globalThis,
    addEventListener: () => {},
    removeEventListener: () => {},
    createElement: (tag: string) => new MockElementNode(tag, doc),
    createElementNS: (_ns: string, tag: string) => new MockElementNode(tag, doc),
    createTextNode: (text: string) => new MockTextNode(String(text), doc),
    createComment: () => new MockTextNode('', doc),
  };
  doc.body = new MockElementNode('body', doc);
  doc.documentElement = new MockElementNode('html', doc);
  return doc;
}

function getProps(el: any): Record<string, any> {
  const key = Object.keys(el).find((k) => k.startsWith('__reactProps$'));
  return key ? el[key] : el.props || {};
}

function findAll(node: any, pred: (el: any) => boolean, acc: any[] = []): any[] {
  if (!node) return acc;
  if (node.nodeType === 1 && pred(node)) acc.push(node);
  if (Array.isArray(node.childNodes)) {
    for (const c of node.childNodes) findAll(c, pred, acc);
  }
  return acc;
}

function loadDenoEdgeModule(relativePathFromRoot: string): { exports: Record<string, any>; capturedServeHandler: ((req: any) => Promise<any>) | null } {
  const fullPath = path.resolve(__dirname, '../../', relativePathFromRoot);
  const source = fs.readFileSync(fullPath, 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  }).outputText;

  let capturedServeHandler: ((req: any) => Promise<any>) | null = null;
  const mod = { exports: {} as Record<string, any> };
  const localRequire = (spec: string) => {
    if (spec === 'https://deno.land/std@0.177.0/http/server.ts') {
      return {
        serve: (handler: (req: any) => Promise<any>) => {
          capturedServeHandler = handler;
        },
      };
    }
    if (spec === 'https://esm.sh/@supabase/supabase-js@2') {
      return { createClient: jest.fn() };
    }
    if (spec === 'https://deno.land/std@0.177.0/crypto/mod.ts') {
      return { crypto: globalThis.crypto };
    }
    if (spec === '../_shared/paystack-env.ts') {
      return require('../../supabase/functions/_shared/paystack-env');
    }
    throw new Error(`Unexpected module import in Edge Function under test: ${spec}`);
  };

  const fn = new Function('require', 'module', 'exports', transpiled);
  fn(localRequire, mod, mod.exports);
  return { exports: mod.exports, capturedServeHandler };
}

const VALID_TEST_JWT = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiJ9.signaturepart123';
const VALID_STAGING_URL = 'https://gmtlwewpblnnkzuwfcib.supabase.co';
const VALID_PROD_URL = 'https://aypizzaprodref.supabase.co';
const VALID_TEST_PK = 'pk_test_1234567890abcdef';
const VALID_LIVE_PK = 'pk_live_1234567890abcdef';
const VALID_TEST_SK = 'sk_test_1234567890abcdef';
const VALID_LIVE_SK = 'sk_live_1234567890abcdef';

const SAMPLE_ORDER_PARAMS = {
  orderId: '11111111-1111-4111-8111-111111111111',
  orderNumber: 'AYP-20261210-1001',
  amount: 8500,
  amountInKobo: 850000,
  email: 'customer@unilag.edu.ng',
  receiptToken: 'rcpt-secret-token-entropy-32chars',
};

describe('ENV-GUARD-01: Paystack Environment & Credential Isolation', () => {
  const savedEnv = {
    EXPO_PUBLIC_APP_ENV: process.env.EXPO_PUBLIC_APP_ENV,
    EXPO_PUBLIC_SUPABASE_URL: process.env.EXPO_PUBLIC_SUPABASE_URL,
    EXPO_PUBLIC_SUPABASE_ANON_KEY: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
    EXPO_PUBLIC_PAYSTACK_PUBLIC_KEY: process.env.EXPO_PUBLIC_PAYSTACK_PUBLIC_KEY,
  };

  function restoreProcessEnv() {
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) {
        delete process.env[k];
      } else {
        process.env[k] = v;
      }
    }
  }

  afterEach(() => {
    restoreProcessEnv();
    jest.restoreAllMocks();
    jest.resetModules();
  });

  // =========================================================================
  // 1-5. CLIENT ENVIRONMENT & PAYSTACK PUBLIC KEY VALIDATION
  // =========================================================================
  describe('1. Client Environment Parsing & Key Prefix Enforcement', () => {
    it('accepts valid explicit development, staging, and production configurations', () => {
      const dev = envModule.validateEnvironmentConfig({
        rawAppEnv: 'development',
      });
      expect(dev).toEqual({ valid: true, appEnv: 'development', errors: [] });

      const devWithKey = envModule.validateEnvironmentConfig({
        rawAppEnv: 'development',
        rawSupabaseUrl: VALID_STAGING_URL,
        rawSupabaseAnonKey: VALID_TEST_JWT,
        rawPaystackPublicKey: VALID_TEST_PK,
      });
      expect(devWithKey).toEqual({ valid: true, appEnv: 'development', errors: [] });

      const staging = envModule.validateEnvironmentConfig({
        rawAppEnv: 'staging',
        rawSupabaseUrl: VALID_STAGING_URL,
        rawSupabaseAnonKey: VALID_TEST_JWT,
        rawPaystackPublicKey: VALID_TEST_PK,
      });
      expect(staging).toEqual({ valid: true, appEnv: 'staging', errors: [] });

      const production = envModule.validateEnvironmentConfig({
        rawAppEnv: 'production',
        rawSupabaseUrl: VALID_PROD_URL,
        rawSupabaseAnonKey: VALID_TEST_JWT,
        rawPaystackPublicKey: VALID_LIVE_PK,
      });
      expect(production).toEqual({ valid: true, appEnv: 'production', errors: [] });
    });

    it('fails closed on missing or malformed EXPO_PUBLIC_APP_ENV without defaulting to development', () => {
      for (const badEnv of [undefined, '', '   ', 'prod', 'Production', 'uat', 'live']) {
        const res = envModule.validateEnvironmentConfig({
          rawAppEnv: badEnv,
          rawSupabaseUrl: VALID_STAGING_URL,
          rawSupabaseAnonKey: VALID_TEST_JWT,
          rawPaystackPublicKey: VALID_TEST_PK,
        });
        expect(res.valid).toBe(false);
        expect(res.appEnv).toBe('invalid');
        expect(res.errors[0]).toMatch(/EXPO_PUBLIC_APP_ENV/);
      }

      // Direct module evaluation with EXPO_PUBLIC_APP_ENV deleted must NOT default to development
      jest.isolateModules(() => {
        delete process.env.EXPO_PUBLIC_APP_ENV;
        const freshEnv = require('../config/env') as typeof envModule;
        expect(freshEnv.Config.hasValidAppEnv).toBe(false);
        expect(freshEnv.Config.appEnv).toBe('invalid');
        expect(freshEnv.Config.isDevelopment).toBe(false);
        expect(freshEnv.Config.isStaging).toBe(false);
        expect(freshEnv.Config.isProduction).toBe(false);

        const freshCheck = freshEnv.validateEnvironmentConfig();
        expect(freshCheck.valid).toBe(false);
      });
    });

    it('rejects pk_test_, placeholders, missing, secret (sk_*), and malformed keys in production', () => {
      const testKeyInProd = envModule.validateEnvironmentConfig({
        rawAppEnv: 'production',
        rawSupabaseUrl: VALID_PROD_URL,
        rawSupabaseAnonKey: VALID_TEST_JWT,
        rawPaystackPublicKey: VALID_TEST_PK,
      });
      expect(testKeyInProd.valid).toBe(false);
      expect(testKeyInProd.errors.join(' ')).toMatch(/pk_test_.*production/i);
      // Never echo the raw secret/key value in errors
      expect(testKeyInProd.errors.join(' ')).not.toContain(VALID_TEST_PK);

      for (const badKey of [undefined, '', 'pk_test_placeholder_key', 'pk_live_placeholder', 'not_a_key', VALID_LIVE_SK]) {
        const res = envModule.validateEnvironmentConfig({
          rawAppEnv: 'production',
          rawSupabaseUrl: VALID_PROD_URL,
          rawSupabaseAnonKey: VALID_TEST_JWT,
          rawPaystackPublicKey: badKey,
        });
        expect(res.valid).toBe(false);
        if (badKey) {
          expect(res.errors.join(' ')).not.toContain(badKey);
        }
      }
    });

    it('rejects pk_live_, placeholders, missing, secret (sk_*), and malformed keys in staging and pk_live_ in development', () => {
      const liveInStaging = envModule.validateEnvironmentConfig({
        rawAppEnv: 'staging',
        rawSupabaseUrl: VALID_STAGING_URL,
        rawSupabaseAnonKey: VALID_TEST_JWT,
        rawPaystackPublicKey: VALID_LIVE_PK,
      });
      expect(liveInStaging.valid).toBe(false);
      expect(liveInStaging.errors.join(' ')).toMatch(/pk_live_.*staging/i);
      expect(liveInStaging.errors.join(' ')).not.toContain(VALID_LIVE_PK);

      for (const badStagingKey of [undefined, '', 'pk_test_placeholder_key', 'bad_key', VALID_TEST_SK]) {
        const res = envModule.validateEnvironmentConfig({
          rawAppEnv: 'staging',
          rawSupabaseUrl: VALID_STAGING_URL,
          rawSupabaseAnonKey: VALID_TEST_JWT,
          rawPaystackPublicKey: badStagingKey,
        });
        expect(res.valid).toBe(false);
      }

      const liveInDev = envModule.validateEnvironmentConfig({
        rawAppEnv: 'development',
        rawPaystackPublicKey: VALID_LIVE_PK,
      });
      expect(liveInDev.valid).toBe(false);
      expect(liveInDev.errors.join(' ')).toMatch(/live key/i);

      const secretInDev = envModule.validateEnvironmentConfig({
        rawAppEnv: 'development',
        rawPaystackPublicKey: VALID_TEST_SK,
      });
      expect(secretInDev.valid).toBe(false);
    });
  });

  // =========================================================================
  // 2. STARTUP ENFORCEMENT (App.tsx & supabase.ts)
  // =========================================================================
  describe('2. Startup Validation in App.tsx & supabase.ts', () => {
    it('blocks actual App() and CustomerApp() startup via real env.ts when EXPO_PUBLIC_APP_ENV is missing, malformed, or key-mismatched (no test-default leak)', async () => {
      const doc = createMockDocument();
      doc.activeElement = doc.body;
      const origDoc = (globalThis as any).document;
      const origWindow = (globalThis as any).window;
      const origNode = (globalThis as any).Node;
      const origIframe = (globalThis as any).HTMLIFrameElement;
      (globalThis as any).document = doc;
      (globalThis as any).window = origWindow || { location: { pathname: '/' } };
      (globalThis as any).Node = MockElementNode;
      (globalThis as any).HTMLIFrameElement = class HTMLIFrameElement {};

      const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

      const scenarios = [
        {
          label: 'missing EXPO_PUBLIC_APP_ENV (jest.setup.js fallback never leaks into env.ts)',
          env: {
            EXPO_PUBLIC_APP_ENV: undefined,
            EXPO_PUBLIC_SUPABASE_URL: VALID_STAGING_URL,
            EXPO_PUBLIC_SUPABASE_ANON_KEY: VALID_TEST_JWT,
            EXPO_PUBLIC_PAYSTACK_PUBLIC_KEY: VALID_TEST_PK,
          },
          expectedPattern: /EXPO_PUBLIC_APP_ENV must be explicitly set/,
          forbiddenLiterals: [VALID_TEST_PK, VALID_TEST_JWT, VALID_STAGING_URL],
        },
        {
          label: 'malformed EXPO_PUBLIC_APP_ENV',
          env: {
            EXPO_PUBLIC_APP_ENV: 'uat-invalid',
            EXPO_PUBLIC_SUPABASE_URL: VALID_STAGING_URL,
            EXPO_PUBLIC_SUPABASE_ANON_KEY: VALID_TEST_JWT,
            EXPO_PUBLIC_PAYSTACK_PUBLIC_KEY: VALID_TEST_PK,
          },
          expectedPattern: /EXPO_PUBLIC_APP_ENV value .* is invalid/,
          forbiddenLiterals: [VALID_TEST_PK, VALID_TEST_JWT, VALID_STAGING_URL],
        },
        {
          label: 'pk_test_ key in production',
          env: {
            EXPO_PUBLIC_APP_ENV: 'production',
            EXPO_PUBLIC_SUPABASE_URL: VALID_PROD_URL,
            EXPO_PUBLIC_SUPABASE_ANON_KEY: VALID_TEST_JWT,
            EXPO_PUBLIC_PAYSTACK_PUBLIC_KEY: VALID_TEST_PK,
          },
          expectedPattern: /pk_test_.*production/i,
          forbiddenLiterals: [VALID_TEST_PK, VALID_TEST_JWT, VALID_PROD_URL],
        },
        {
          label: 'pk_live_ key in staging',
          env: {
            EXPO_PUBLIC_APP_ENV: 'staging',
            EXPO_PUBLIC_SUPABASE_URL: VALID_STAGING_URL,
            EXPO_PUBLIC_SUPABASE_ANON_KEY: VALID_TEST_JWT,
            EXPO_PUBLIC_PAYSTACK_PUBLIC_KEY: VALID_LIVE_PK,
          },
          expectedPattern: /pk_live_.*staging/i,
          forbiddenLiterals: [VALID_LIVE_PK, VALID_TEST_JWT, VALID_STAGING_URL],
        },
      ];

      const isolatedSupaClients: any[] = [];
      try {
        for (const scenario of scenarios) {
          let IsolatedReact: typeof React;
          let isolatedCreateRoot: CreateRootFn;
          let IsolatedApp: any;
          let IsolatedCustomerApp: any;

          jest.isolateModules(() => {
            for (const [k, v] of Object.entries(scenario.env)) {
              if (v === undefined) {
                delete process.env[k];
              } else {
                process.env[k] = v;
              }
            }
            IsolatedReact = require('react');
            isolatedCreateRoot = require('react-dom/client').createRoot;
            const supaMod = require('../config/supabase');
            isolatedSupaClients.push(supaMod.supabase);
            const appMod = require('../../App');
            IsolatedApp = appMod.default;
            IsolatedCustomerApp = appMod.CustomerApp;
          });

          (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
          const container = doc.createElement('div');
          const root = isolatedCreateRoot!(container);

          try {
            await IsolatedReact!.act(async () => {
              root.render(IsolatedReact!.createElement(IsolatedApp));
            });

            const errScreens = findAll(container, (el) => getProps(el).testID === 'env-config-error-screen');
            expect(errScreens.length).toBe(1);
            expect(container.textContent).toContain('Configuration Error');
            expect(container.textContent).toMatch(scenario.expectedPattern);
            for (const literal of scenario.forbiddenLiterals) {
              expect(container.textContent).not.toContain(literal);
            }

            await IsolatedReact!.act(async () => {
              root.render(IsolatedReact!.createElement(IsolatedCustomerApp));
            });

            const customerErrScreens = findAll(
              container,
              (el) => getProps(el).testID === 'env-config-error-screen'
            );
            expect(customerErrScreens.length).toBe(1);
            expect(container.textContent).toMatch(scenario.expectedPattern);
          } finally {
            await IsolatedReact!.act(async () => {
              root.unmount();
            });
          }
        }

        const loggedText = errSpy.mock.calls.flat().join(' ');
        expect(loggedText).not.toContain(VALID_TEST_PK);
        expect(loggedText).not.toContain(VALID_LIVE_PK);
        expect(loggedText).not.toContain(VALID_TEST_JWT);
      } finally {
        for (const client of isolatedSupaClients) {
          await client?.auth?.stopAutoRefresh?.();
          client?.auth?.broadcastChannel?.close?.();
        }
        (globalThis as any).document = origDoc;
        (globalThis as any).window = origWindow;
        (globalThis as any).Node = origNode;
        (globalThis as any).HTMLIFrameElement = origIframe;
      }
    });

    it('exposes fail-closed supabaseEnvironmentValidation without printing secret values on invalid init', () => {
      const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
      jest.isolateModules(() => {
        process.env.EXPO_PUBLIC_APP_ENV = 'production';
        process.env.EXPO_PUBLIC_SUPABASE_URL = VALID_PROD_URL;
        process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = VALID_TEST_JWT;
        process.env.EXPO_PUBLIC_PAYSTACK_PUBLIC_KEY = VALID_TEST_PK;

        const supaMod = require('../config/supabase');
        expect(supaMod.supabaseEnvironmentValidation.valid).toBe(false);
        expect(supaMod.supabaseEnvironmentValidation.errors.join(' ')).toMatch(/pk_test_/);
        expect(errSpy).toHaveBeenCalled();
        expect(errSpy.mock.calls.flat().join(' ')).not.toContain(VALID_TEST_PK);
        expect(errSpy.mock.calls.flat().join(' ')).not.toContain(VALID_TEST_JWT);
      });
    });

    it('keeps jest.setup.js development default confined to Jest when runtime env is unset', () => {
      const jestSetupSource = fs.readFileSync(path.resolve(__dirname, '../../jest.setup.js'), 'utf8');
      const envSource = fs.readFileSync(path.resolve(__dirname, '../config/env.ts'), 'utf8');
      expect(jestSetupSource).toContain("process.env.EXPO_PUBLIC_APP_ENV === undefined");
      expect(envSource).not.toContain('JEST_WORKER_ID');

      jest.isolateModules(() => {
        delete process.env.EXPO_PUBLIC_APP_ENV;
        const freshEnv = require('../config/env') as typeof envModule;
        expect(freshEnv.Config.appEnv).toBe('invalid');
        expect(freshEnv.Config.hasValidAppEnv).toBe(false);
        expect(freshEnv.validateEnvironmentConfig().valid).toBe(false);
      });
    });
  });

  // =========================================================================
  // 3. SANDBOX MOCK RESTRICTION IN PaystackProvider
  // =========================================================================
  describe('3. Sandbox Mock Checkout Restriction in PaystackProvider', () => {
    it('permits synthetic sandbox-mock- URL ONLY when EXPO_PUBLIC_APP_ENV is explicitly development', async () => {
      let result: any;
      await jest.isolateModulesAsync(async () => {
        process.env.EXPO_PUBLIC_APP_ENV = 'development';
        delete process.env.EXPO_PUBLIC_PAYSTACK_PUBLIC_KEY;
        const { FunctionsClient } = require('@supabase/functions-js');
        jest
          .spyOn(FunctionsClient.prototype, 'invoke')
          .mockResolvedValueOnce({ data: null, error: { message: 'Offline dev shell' } });

        const { paystackProvider } = require('../domains/payment/paystack-provider');
        result = await paystackProvider.initializePayment(SAMPLE_ORDER_PARAMS);
      });

      expect(result.success).toBe(true);
      expect(result.authorizationUrl).toContain('https://checkout.paystack.com/sandbox-mock-');
    });

    it('never falls back to sandbox-mock- in staging when paystack-init fails or throws', async () => {
      let failedRes: any;
      let thrownRes: any;

      await jest.isolateModulesAsync(async () => {
        process.env.EXPO_PUBLIC_APP_ENV = 'staging';
        process.env.EXPO_PUBLIC_SUPABASE_URL = VALID_STAGING_URL;
        process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = VALID_TEST_JWT;
        process.env.EXPO_PUBLIC_PAYSTACK_PUBLIC_KEY = VALID_TEST_PK;

        const { FunctionsClient } = require('@supabase/functions-js');
        jest
          .spyOn(FunctionsClient.prototype, 'invoke')
          .mockResolvedValueOnce({ data: null, error: { message: 'Staging init unavailable' } })
          .mockRejectedValueOnce(new Error('Network timeout'));

        const { paystackProvider } = require('../domains/payment/paystack-provider');
        failedRes = await paystackProvider.initializePayment(SAMPLE_ORDER_PARAMS);
        thrownRes = await paystackProvider.initializePayment(SAMPLE_ORDER_PARAMS);
      });

      expect(failedRes.success).toBe(false);
      expect(failedRes.authorizationUrl).toBeUndefined();
      expect(failedRes.error).toMatch(/Staging init unavailable/);

      expect(thrownRes.success).toBe(false);
      expect(thrownRes.authorizationUrl).toBeUndefined();
      expect(thrownRes.error).toMatch(/Network timeout/);
    });

    it('never falls back to sandbox-mock- in production when paystack-init fails and blocks mismatched keys', async () => {
      let prodErrorRes: any;

      await jest.isolateModulesAsync(async () => {
        process.env.EXPO_PUBLIC_APP_ENV = 'production';
        process.env.EXPO_PUBLIC_SUPABASE_URL = VALID_PROD_URL;
        process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = VALID_TEST_JWT;
        process.env.EXPO_PUBLIC_PAYSTACK_PUBLIC_KEY = VALID_LIVE_PK;

        const { FunctionsClient } = require('@supabase/functions-js');
        jest
          .spyOn(FunctionsClient.prototype, 'invoke')
          .mockResolvedValueOnce({ data: null, error: { message: 'Gateway down' } });

        const { paystackProvider } = require('../domains/payment/paystack-provider');
        prodErrorRes = await paystackProvider.initializePayment(SAMPLE_ORDER_PARAMS);
      });

      expect(prodErrorRes.success).toBe(false);
      expect(prodErrorRes.authorizationUrl).toBeUndefined();

      // Missing/invalid env or pk_test_ in production throws immediately without invoking Edge Function
      await jest.isolateModulesAsync(async () => {
        process.env.EXPO_PUBLIC_APP_ENV = 'production';
        process.env.EXPO_PUBLIC_SUPABASE_URL = VALID_PROD_URL;
        process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = VALID_TEST_JWT;
        process.env.EXPO_PUBLIC_PAYSTACK_PUBLIC_KEY = VALID_TEST_PK;

        const { paystackProvider } = require('../domains/payment/paystack-provider');
        await expect(paystackProvider.initializePayment(SAMPLE_ORDER_PARAMS)).rejects.toThrow(
          /pk_test_.*production/i
        );
      });

      await jest.isolateModulesAsync(async () => {
        delete process.env.EXPO_PUBLIC_APP_ENV;
        const { paystackProvider } = require('../domains/payment/paystack-provider');
        await expect(paystackProvider.initializePayment(SAMPLE_ORDER_PARAMS)).rejects.toThrow(
          /EXPO_PUBLIC_APP_ENV/
        );
      });
    });

    it('rejects staging payment simulation in production or invalid appEnv on client and enforces explicit APP_ENV=staging on server paystack-simulate', async () => {
      await jest.isolateModulesAsync(async () => {
        process.env.EXPO_PUBLIC_APP_ENV = 'production';
        process.env.EXPO_PUBLIC_SUPABASE_URL = VALID_PROD_URL;
        process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = VALID_TEST_JWT;
        process.env.EXPO_PUBLIC_PAYSTACK_PUBLIC_KEY = VALID_LIVE_PK;
        const { paystackProvider } = require('../domains/payment/paystack-provider');
        await expect(
          paystackProvider.simulateStagingPayment({
            orderId: SAMPLE_ORDER_PARAMS.orderId,
            receiptToken: SAMPLE_ORDER_PARAMS.receiptToken,
          })
        ).rejects.toThrow(/strictly forbidden in production/i);
      });

      await jest.isolateModulesAsync(async () => {
        delete process.env.EXPO_PUBLIC_APP_ENV;
        const { paystackProvider } = require('../domains/payment/paystack-provider');
        await expect(
          paystackProvider.simulateStagingPayment({
            orderId: SAMPLE_ORDER_PARAMS.orderId,
            receiptToken: SAMPLE_ORDER_PARAMS.receiptToken,
          })
        ).rejects.toThrow(/explicit staging or development/i);
      });

      // Actual server paystack-simulate handler strictly rejects APP_ENV='development' and 'production' with HTTP 403
      const { capturedServeHandler } = loadDenoEdgeModule('supabase/functions/paystack-simulate/index.ts');
      expect(typeof capturedServeHandler).toBe('function');

      for (const forbiddenEnv of ['development', 'production', '']) {
        (globalThis as any).Deno = {
          env: {
            get: (key: string) => {
              if (key === 'SUPABASE_URL') return VALID_STAGING_URL;
              if (key === 'SUPABASE_SERVICE_ROLE_KEY') return 'service-role-key';
              if (key === 'APP_ENV') return forbiddenEnv || undefined;
              return undefined;
            },
          },
        };
        try {
          const res = await capturedServeHandler!(
            new Request('https://example.test/paystack-simulate', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ orderId: SAMPLE_ORDER_PARAMS.orderId }),
            })
          );
          expect(res.status).toBe(403);
        } finally {
          delete (globalThis as any).Deno;
        }
      }
    });
  });

  // =========================================================================
  // 4. EAS PRODUCTION PROFILE PINNING
  // =========================================================================
  describe('4. EAS Production Profile Variant Pinning', () => {
    it('pins APP_VARIANT and EXPO_PUBLIC_APP_VARIANT to customer in eas.json production profile', () => {
      const easConfig = JSON.parse(
        fs.readFileSync(path.resolve(__dirname, '../../eas.json'), 'utf8')
      );
      expect(easConfig.build?.production?.env?.EXPO_PUBLIC_APP_ENV).toBe('production');
      expect(easConfig.build?.production?.env?.APP_VARIANT).toBe('customer');
      expect(easConfig.build?.production?.env?.EXPO_PUBLIC_APP_VARIANT).toBe('customer');
      expect(easConfig.build?.preview?.env?.EXPO_PUBLIC_APP_ENV).toBe('staging');
      expect(easConfig.build?.preview?.env?.APP_VARIANT).toBe('customer');
    });
  });

  // =========================================================================
  // 5. EDGE FUNCTIONS SERVER ENV & DOMAIN ENFORCEMENT
  // =========================================================================
  describe('5. Edge Function Server Environment, Key Prefix & Transaction Domain Enforcement', () => {
    it('rejects missing or invalid APP_ENV on server Edge Functions', () => {
      for (const badEnv of [undefined, '', '   ', 'development', 'dev', 'uat']) {
        const res = validatePaystackServerEnv(badEnv, VALID_TEST_SK);
        expect(res.valid).toBe(false);
        if (!res.valid) {
          expect(res.status).toBe(500);
          expect(res.error).toMatch(/APP_ENV/);
        }
      }
    });

    it('rejects sk_test_ in production, sk_live_ in staging, public keys (pk_*), placeholders, and malformed secret keys', () => {
      const prodWithTest = validatePaystackServerEnv('production', VALID_TEST_SK);
      expect(prodWithTest.valid).toBe(false);
      if (!prodWithTest.valid) {
        expect(prodWithTest.error).toMatch(/production.*sk_test_/i);
        expect(prodWithTest.error).not.toContain(VALID_TEST_SK);
      }

      const stagingWithLive = validatePaystackServerEnv('staging', VALID_LIVE_SK);
      expect(stagingWithLive.valid).toBe(false);
      if (!stagingWithLive.valid) {
        expect(stagingWithLive.error).toMatch(/staging.*sk_live_/i);
        expect(stagingWithLive.error).not.toContain(VALID_LIVE_SK);
      }

      const withPublicKey = validatePaystackServerEnv('production', VALID_LIVE_PK);
      expect(withPublicKey.valid).toBe(false);

      const withPlaceholder = validatePaystackServerEnv('production', 'sk_live_placeholder');
      expect(withPlaceholder.valid).toBe(false);

      const validProd = validatePaystackServerEnv('production', VALID_LIVE_SK);
      expect(validProd).toEqual({
        valid: true,
        appEnv: 'production',
        paystackSecretKey: VALID_LIVE_SK,
      });

      const validStaging = validatePaystackServerEnv('staging', VALID_TEST_SK);
      expect(validStaging).toEqual({
        valid: true,
        appEnv: 'staging',
        paystackSecretKey: VALID_TEST_SK,
      });
    });

    it('rejects Paystack transaction domain mismatches and missing domains', () => {
      expect(validatePaystackTransactionDomain('live', 'production')).toEqual({
        valid: true,
        expectedDomain: 'live',
      });
      expect(validatePaystackTransactionDomain('test', 'staging')).toEqual({
        valid: true,
        expectedDomain: 'test',
      });

      const testInProd = validatePaystackTransactionDomain('test', 'production');
      expect(testInProd.valid).toBe(false);
      if (!testInProd.valid) {
        expect(testInProd.error).toMatch(/domain mismatch.*production/i);
      }

      const liveInStaging = validatePaystackTransactionDomain('live', 'staging');
      expect(liveInStaging.valid).toBe(false);
      if (!liveInStaging.valid) {
        expect(liveInStaging.error).toMatch(/domain mismatch.*staging/i);
      }

      expect(validatePaystackTransactionDomain(undefined, 'production').valid).toBe(false);
      expect(validatePaystackTransactionDomain('', 'staging').valid).toBe(false);
    });

    it('executes paystack-init handler for APP_ENV/key validation and PRE-DEPLOY-01 ambiguous reconciliation (RECOVERED, NOT_FOUND_ON_GATEWAY, domain/network failures)', async () => {
      // 1. Missing/invalid APP_ENV and key-prefix mismatch fail closed HTTP 500 before Supabase or Paystack calls
      const createSupabaseClientSpy = jest.fn();
      const fetchSpy = jest.fn();

      const badEnvHandler = createPaystackInitHandler({
        getEnv: (name) =>
          ({
            SUPABASE_URL: VALID_PROD_URL,
            SUPABASE_SERVICE_ROLE_KEY: 'service-role-key',
            APP_ENV: 'production',
            PAYSTACK_SECRET_KEY: VALID_TEST_SK,
          })[name],
        createSupabaseClient: createSupabaseClientSpy,
        fetchFn: fetchSpy,
        validatePaystackServerEnv,
        validatePaystackTransactionDomain,
      });

      const badEnvRes = await badEnvHandler(
        new Request('https://example.test/paystack-init', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ orderId: SAMPLE_ORDER_PARAMS.orderId }),
        })
      );
      expect(badEnvRes.status).toBe(500);
      const badEnvJson = await badEnvRes.json();
      expect(badEnvJson.error).toMatch(/sk_test_/);
      expect(badEnvJson.error).not.toContain(VALID_TEST_SK);
      expect(createSupabaseClientSpy).not.toHaveBeenCalled();
      expect(fetchSpy).not.toHaveBeenCalled();

      // 2. PRE-DEPLOY-01 RECOVERED path: passes p_transaction_id: transaction_id to reconcile_payment_attempt
      const recoveredRpcCalls: { fn: string; params: Record<string, any> }[] = [];
      const recoveredSupabase = {
        rpc: jest.fn(async (fn: string, params: Record<string, any>) => {
          recoveredRpcCalls.push({ fn, params });
          if (fn === 'begin_or_reuse_payment_attempt') {
            return {
              data: {
                success: true,
                action: 'RECONCILIATION_REQUIRED',
                transaction_id: 'tx-predeploy-recovered-001',
                reference: 'ay_ord_recover_ref_001',
                amount_in_kobo: 850000,
                order_id: SAMPLE_ORDER_PARAMS.orderId,
              },
              error: null,
            };
          }
          if (fn === 'reconcile_payment_attempt') {
            return {
              data: {
                success: true,
                authorization_url: 'https://checkout.paystack.com/recovered-auth-url',
                access_code: 'recovered_access_001',
                reference: 'ay_ord_recover_ref_001',
                amount: 8500,
                amount_in_kobo: 850000,
              },
              error: null,
            };
          }
          return { data: null, error: null };
        }),
      };

      const recoveredHandler = createPaystackInitHandler({
        getEnv: (name) =>
          ({
            SUPABASE_URL: VALID_STAGING_URL,
            SUPABASE_SERVICE_ROLE_KEY: 'service-role-key',
            APP_ENV: 'staging',
            PAYSTACK_SECRET_KEY: VALID_TEST_SK,
          })[name],
        createSupabaseClient: () => recoveredSupabase,
        fetchFn: async () =>
          new Response(
            JSON.stringify({
              status: true,
              data: {
                status: 'abandoned',
                reference: 'ay_ord_recover_ref_001',
                amount: 850000,
                currency: 'NGN',
                domain: 'test',
                access_code: 'recovered_access_001',
                authorization_url: 'https://checkout.paystack.com/recovered-auth-url',
              },
            }),
            { status: 200 }
          ),
        validatePaystackServerEnv,
        validatePaystackTransactionDomain,
      });

      const recoveredRes = await recoveredHandler(
        new Request('https://example.test/paystack-init', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ orderId: SAMPLE_ORDER_PARAMS.orderId }),
        })
      );
      expect(recoveredRes.status).toBe(200);
      const recoveredBody = await recoveredRes.json();
      expect(recoveredBody.isRecovered).toBe(true);
      expect(recoveredBody.authorizationUrl).toBe('https://checkout.paystack.com/recovered-auth-url');
      expect(recoveredRpcCalls.find((c) => c.fn === 'reconcile_payment_attempt')?.params).toMatchObject({
        p_transaction_id: 'tx-predeploy-recovered-001',
        p_outcome: 'RECOVERED',
      });

      // 3. PRE-DEPLOY-01 NOT_FOUND_ON_GATEWAY path: passes p_transaction_id: transaction_id then reserves fresh attempt
      const notFoundRpcCalls: { fn: string; params: Record<string, any> }[] = [];
      let attemptCalls = 0;
      const notFoundSupabase = {
        rpc: jest.fn(async (fn: string, params: Record<string, any>) => {
          notFoundRpcCalls.push({ fn, params });
          if (fn === 'begin_or_reuse_payment_attempt') {
            attemptCalls += 1;
            if (attemptCalls === 1) {
              return {
                data: {
                  success: true,
                  action: 'RECONCILIATION_REQUIRED',
                  transaction_id: 'tx-predeploy-notfound-002',
                  reference: 'ay_ord_missing_ref_002',
                  amount_in_kobo: 850000,
                  order_id: SAMPLE_ORDER_PARAMS.orderId,
                },
                error: null,
              };
            }
            return {
              data: {
                success: true,
                action: 'RESERVED',
                transaction_id: 'tx-fresh-003',
                reservation_token: 'res-tok-003',
                reference: 'ay_ord_fresh_ref_003',
                total_in_kobo: 850000,
                order_id: SAMPLE_ORDER_PARAMS.orderId,
                order_number: SAMPLE_ORDER_PARAMS.orderNumber,
              },
              error: null,
            };
          }
          if (fn === 'reconcile_payment_attempt') {
            return { data: { success: true }, error: null };
          }
          if (fn === 'commit_payment_attempt') {
            return {
              data: {
                success: true,
                authorization_url: 'https://checkout.paystack.com/fresh-url-003',
                access_code: 'fresh_code_003',
                reference: 'ay_ord_fresh_ref_003',
                amount: 8500,
                amount_in_kobo: 850000,
              },
              error: null,
            };
          }
          return { data: null, error: null };
        }),
      };

      const notFoundHandler = createPaystackInitHandler({
        getEnv: (name) =>
          ({
            SUPABASE_URL: VALID_STAGING_URL,
            SUPABASE_SERVICE_ROLE_KEY: 'service-role-key',
            APP_ENV: 'staging',
            PAYSTACK_SECRET_KEY: VALID_TEST_SK,
          })[name],
        createSupabaseClient: () => notFoundSupabase,
        fetchFn: async (url: string) => {
          if (url.includes('/transaction/verify/')) {
            return new Response(JSON.stringify({ status: false, message: 'Transaction reference not found' }), {
              status: 404,
            });
          }
          return new Response(
            JSON.stringify({
              status: true,
              data: {
                access_code: 'fresh_code_003',
                authorization_url: 'https://checkout.paystack.com/fresh-url-003',
              },
            }),
            { status: 200 }
          );
        },
        validatePaystackServerEnv,
        validatePaystackTransactionDomain,
      });

      const notFoundRes = await notFoundHandler(
        new Request('https://example.test/paystack-init', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ orderId: SAMPLE_ORDER_PARAMS.orderId }),
        })
      );
      expect(notFoundRes.status).toBe(200);
      const notFoundBody = await notFoundRes.json();
      expect(notFoundBody.isReused).toBe(false);
      expect(notFoundBody.authorizationUrl).toBe('https://checkout.paystack.com/fresh-url-003');
      expect(notFoundRpcCalls.find((c) => c.fn === 'reconcile_payment_attempt')?.params).toMatchObject({
        p_transaction_id: 'tx-predeploy-notfound-002',
        p_outcome: 'NOT_FOUND_ON_GATEWAY',
      });

      // 4. Reconciliation failure paths (domain mismatch & network error) stay HTTP 504 ambiguous and never settle
      const domainMismatchRpcCalls: string[] = [];
      const domainMismatchHandler = createPaystackInitHandler({
        getEnv: (name) =>
          ({
            SUPABASE_URL: VALID_PROD_URL,
            SUPABASE_SERVICE_ROLE_KEY: 'service-role-key',
            APP_ENV: 'production',
            PAYSTACK_SECRET_KEY: VALID_LIVE_SK,
          })[name],
        createSupabaseClient: () => ({
          rpc: jest.fn(async (fn: string) => {
            domainMismatchRpcCalls.push(fn);
            return {
              data: {
                success: true,
                action: 'RECONCILIATION_REQUIRED',
                transaction_id: 'tx-domain-mismatch',
                reference: 'ay_ord_mismatch_ref',
                amount_in_kobo: 850000,
                order_id: SAMPLE_ORDER_PARAMS.orderId,
              },
              error: null,
            };
          }),
        }),
        fetchFn: async () =>
          new Response(
            JSON.stringify({
              status: true,
              data: {
                status: 'success',
                reference: 'ay_ord_mismatch_ref',
                amount: 850000,
                currency: 'NGN',
                domain: 'test',
              },
            }),
            { status: 200 }
          ),
        validatePaystackServerEnv,
        validatePaystackTransactionDomain,
      });

      const mismatchRes = await domainMismatchHandler(
        new Request('https://example.test/paystack-init', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ orderId: SAMPLE_ORDER_PARAMS.orderId }),
        })
      );
      expect(mismatchRes.status).toBe(504);
      expect(domainMismatchRpcCalls).not.toContain('settle_order_payment');
      expect(domainMismatchRpcCalls).not.toContain('reconcile_payment_attempt');

      // 5. Inline network timeout during /transaction/initialize triggers mark_payment_ambiguous + inlineReconcile with p_transaction_id
      const inlineRpcCalls: { fn: string; params: Record<string, any> }[] = [];
      const inlineHandler = createPaystackInitHandler({
        getEnv: (name) =>
          ({
            SUPABASE_URL: VALID_STAGING_URL,
            SUPABASE_SERVICE_ROLE_KEY: 'service-role-key',
            APP_ENV: 'staging',
            PAYSTACK_SECRET_KEY: VALID_TEST_SK,
          })[name],
        createSupabaseClient: () => ({
          rpc: jest.fn(async (fn: string, params: Record<string, any>) => {
            inlineRpcCalls.push({ fn, params });
            if (fn === 'begin_or_reuse_payment_attempt') {
              return {
                data: {
                  success: true,
                  action: 'RESERVED',
                  transaction_id: 'tx-inline-timeout-004',
                  reservation_token: 'res-tok-004',
                  reference: 'ay_ord_inline_ref_004',
                  total_in_kobo: 850000,
                  order_id: SAMPLE_ORDER_PARAMS.orderId,
                  order_number: SAMPLE_ORDER_PARAMS.orderNumber,
                },
                error: null,
              };
            }
            if (fn === 'reconcile_payment_attempt') {
              return { data: { success: true }, error: null };
            }
            return { data: { success: true }, error: null };
          }),
        }),
        fetchFn: async (url: string) => {
          if (url.includes('/transaction/initialize')) {
            throw new Error('Socket hangup contacting Paystack');
          }
          return new Response(JSON.stringify({ status: false, message: 'Transaction not found' }), { status: 404 });
        },
        validatePaystackServerEnv,
        validatePaystackTransactionDomain,
      });

      const inlineRes = await inlineHandler(
        new Request('https://example.test/paystack-init', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ orderId: SAMPLE_ORDER_PARAMS.orderId }),
        })
      );
      expect(inlineRes.status).toBe(504);
      const inlineBody = await inlineRes.json();
      expect(inlineBody.ambiguous).toBe(true);
      expect(inlineRpcCalls.find((c) => c.fn === 'mark_payment_ambiguous')?.params).toMatchObject({
        p_transaction_id: 'tx-inline-timeout-004',
      });
      expect(inlineRpcCalls.find((c) => c.fn === 'reconcile_payment_attempt')?.params).toMatchObject({
        p_transaction_id: 'tx-inline-timeout-004',
        p_outcome: 'NOT_FOUND_ON_GATEWAY',
      });
    });

    it('executes paystack-verify handler to reject invalid env/key prefix, domain mismatch, and unpaid states before settlement', async () => {
      const verifyMod = loadDenoEdgeModule('supabase/functions/paystack-verify/index.ts');
      const createPaystackVerifyHandler = verifyMod.exports.createPaystackVerifyHandler;
      expect(typeof createPaystackVerifyHandler).toBe('function');

      // 1. Invalid APP_ENV fails closed HTTP 500 without touching Supabase or Paystack
      const supabaseSpy = jest.fn();
      const fetchSpy = jest.fn();
      const invalidEnvVerify = createPaystackVerifyHandler({
        getEnv: (name: string) =>
          ({
            SUPABASE_URL: VALID_STAGING_URL,
            SUPABASE_SERVICE_ROLE_KEY: 'service-role-key',
            APP_ENV: 'development',
            PAYSTACK_SECRET_KEY: VALID_TEST_SK,
          })[name],
        createSupabaseClient: supabaseSpy,
        fetchFn: fetchSpy,
        validatePaystackServerEnvFn: validatePaystackServerEnv,
        validatePaystackTransactionDomainFn: validatePaystackTransactionDomain,
      });

      const invalidEnvRes = await invalidEnvVerify(
        new Request('https://example.test/paystack-verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ reference: 'ref_1', orderId: SAMPLE_ORDER_PARAMS.orderId }),
        })
      );
      expect(invalidEnvRes.status).toBe(500);
      expect(supabaseSpy).not.toHaveBeenCalled();
      expect(fetchSpy).not.toHaveBeenCalled();

      // 2. Authorized caller + transaction domain mismatch rejects HTTP 400 and NEVER reaches settle_order_payment
      const verifyRpcSpy = jest.fn();
      const tokenHash = crypto.createHash('sha256').update(SAMPLE_ORDER_PARAMS.receiptToken).digest('hex');
      const makeOrderSupabase = () => ({
        from: () => ({
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: SAMPLE_ORDER_PARAMS.orderId,
                  order_number: SAMPLE_ORDER_PARAMS.orderNumber,
                  customer_id: null,
                  receipt_token_hash: tokenHash,
                  total: 8500,
                  status: 'PENDING_PAYMENT',
                },
                error: null,
              }),
            }),
          }),
        }),
        rpc: verifyRpcSpy,
      });

      const mismatchVerify = createPaystackVerifyHandler({
        getEnv: (name: string) =>
          ({
            SUPABASE_URL: VALID_PROD_URL,
            SUPABASE_SERVICE_ROLE_KEY: 'service-role-key',
            APP_ENV: 'production',
            PAYSTACK_SECRET_KEY: VALID_LIVE_SK,
          })[name],
        createSupabaseClient: makeOrderSupabase,
        hashSha256Fn: async (s: string) => crypto.createHash('sha256').update(s.trim()).digest('hex'),
        fetchFn: async () =>
          new Response(
            JSON.stringify({
              status: true,
              data: {
                status: 'success',
                reference: 'ay_ord_ref_prod',
                domain: 'test',
                currency: 'NGN',
                amount: 850000,
                metadata: { order_id: SAMPLE_ORDER_PARAMS.orderId },
              },
            }),
            { status: 200 }
          ),
        validatePaystackServerEnvFn: validatePaystackServerEnv,
        validatePaystackTransactionDomainFn: validatePaystackTransactionDomain,
      });

      const mismatchVerifyRes = await mismatchVerify(
        new Request('https://example.test/paystack-verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            reference: 'ay_ord_ref_prod',
            orderId: SAMPLE_ORDER_PARAMS.orderId,
            receiptToken: SAMPLE_ORDER_PARAMS.receiptToken,
          }),
        })
      );
      expect(mismatchVerifyRes.status).toBe(400);
      expect((await mismatchVerifyRes.json()).error).toMatch(/domain mismatch/i);
      expect(verifyRpcSpy).not.toHaveBeenCalled();

      // 3. Valid production transaction reaches settle_order_payment cleanly
      verifyRpcSpy.mockResolvedValueOnce({
        data: {
          success: true,
          order_id: SAMPLE_ORDER_PARAMS.orderId,
          order_number: SAMPLE_ORDER_PARAMS.orderNumber,
          status: 'CONFIRMED',
        },
        error: null,
      });

      const validVerify = createPaystackVerifyHandler({
        getEnv: (name: string) =>
          ({
            SUPABASE_URL: VALID_PROD_URL,
            SUPABASE_SERVICE_ROLE_KEY: 'service-role-key',
            APP_ENV: 'production',
            PAYSTACK_SECRET_KEY: VALID_LIVE_SK,
          })[name],
        createSupabaseClient: makeOrderSupabase,
        hashSha256Fn: async (s: string) => crypto.createHash('sha256').update(s.trim()).digest('hex'),
        fetchFn: async () =>
          new Response(
            JSON.stringify({
              status: true,
              data: {
                status: 'success',
                reference: 'ay_ord_ref_prod',
                domain: 'live',
                currency: 'NGN',
                amount: 850000,
                channel: 'card',
                metadata: { order_id: SAMPLE_ORDER_PARAMS.orderId },
              },
            }),
            { status: 200 }
          ),
        validatePaystackServerEnvFn: validatePaystackServerEnv,
        validatePaystackTransactionDomainFn: validatePaystackTransactionDomain,
      });

      const validVerifyRes = await validVerify(
        new Request('https://example.test/paystack-verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            reference: 'ay_ord_ref_prod',
            orderId: SAMPLE_ORDER_PARAMS.orderId,
            receiptToken: SAMPLE_ORDER_PARAMS.receiptToken,
          }),
        })
      );
      expect(validVerifyRes.status).toBe(200);
      expect(verifyRpcSpy).toHaveBeenCalledWith(
        'settle_order_payment',
        expect.objectContaining({
          p_order_id: SAMPLE_ORDER_PARAMS.orderId,
          p_reference: 'ay_ord_ref_prod',
          p_amount_in_kobo: 850000,
        })
      );
    });

    it('executes paystack-webhook handler to enforce server env, HMAC-SHA512, domain, NGN/kobo checks, and settle_order_payment idempotency', async () => {
      const signBody = (secret: string, body: string) =>
        crypto.createHmac('sha512', secret).update(body).digest('hex');

      const webhookRpcSpy = jest.fn(async () => ({
        data: { success: true, already_settled: true },
        error: null,
      }));
      const webhookFetchSpy = jest.fn();

      // 1. Key-prefix mismatch rejected HTTP 500 before signature/network/RPC
      const badSecretWebhook = createPaystackWebhookHandler({
        getEnv: (name) =>
          ({
            SUPABASE_URL: VALID_STAGING_URL,
            SUPABASE_SERVICE_ROLE_KEY: 'service-role-key',
            APP_ENV: 'staging',
            PAYSTACK_SECRET_KEY: VALID_LIVE_SK,
          })[name],
        createSupabaseClient: () => ({ rpc: webhookRpcSpy }),
        fetchFn: webhookFetchSpy,
        subtleCrypto: globalThis.crypto.subtle,
        validatePaystackServerEnv,
        validatePaystackTransactionDomain,
      });

      const rawProdPayload = JSON.stringify({
        event: 'charge.success',
        data: {
          reference: 'ref_wh_1',
          amount: 850000,
          domain: 'test',
          metadata: { order_id: SAMPLE_ORDER_PARAMS.orderId },
        },
      });
      const badSecretRes = await badSecretWebhook(
        new Request('https://example.test/paystack-webhook', {
          method: 'POST',
          headers: { 'x-paystack-signature': signBody(VALID_LIVE_SK, rawProdPayload) },
          body: rawProdPayload,
        })
      );
      expect(badSecretRes.status).toBe(500);
      expect(webhookFetchSpy).not.toHaveBeenCalled();
      expect(webhookRpcSpy).not.toHaveBeenCalled();

      // 2. Invalid HMAC signature rejected HTTP 401
      const prodWebhook = createPaystackWebhookHandler({
        getEnv: (name) =>
          ({
            SUPABASE_URL: VALID_PROD_URL,
            SUPABASE_SERVICE_ROLE_KEY: 'service-role-key',
            APP_ENV: 'production',
            PAYSTACK_SECRET_KEY: VALID_LIVE_SK,
          })[name],
        createSupabaseClient: () => ({ rpc: webhookRpcSpy }),
        fetchFn: webhookFetchSpy,
        subtleCrypto: globalThis.crypto.subtle,
        validatePaystackServerEnv,
        validatePaystackTransactionDomain,
      });

      const forgedRes = await prodWebhook(
        new Request('https://example.test/paystack-webhook', {
          method: 'POST',
          headers: { 'x-paystack-signature': signBody(VALID_TEST_SK, rawProdPayload) },
          body: rawProdPayload,
        })
      );
      expect(forgedRes.status).toBe(401);
      expect(webhookRpcSpy).not.toHaveBeenCalled();

      // 3. Domain mismatch in webhook payload rejected HTTP 400 before Paystack API fetch or settlement
      const badDomainRes = await prodWebhook(
        new Request('https://example.test/paystack-webhook', {
          method: 'POST',
          headers: { 'x-paystack-signature': signBody(VALID_LIVE_SK, rawProdPayload) },
          body: rawProdPayload,
        })
      );
      expect(badDomainRes.status).toBe(400);
      expect(webhookFetchSpy).not.toHaveBeenCalled();
      expect(webhookRpcSpy).not.toHaveBeenCalled();

      // 4. Currency / kobo mismatch from authoritative Paystack API rejected HTTP 400 before settlement
      const validProdEvent = JSON.stringify({
        event: 'charge.success',
        data: {
          reference: 'ref_wh_valid',
          amount: 850000,
          domain: 'live',
          channel: 'card',
          metadata: { order_id: SAMPLE_ORDER_PARAMS.orderId },
        },
      });
      webhookFetchSpy.mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            status: true,
            data: {
              status: 'success',
              currency: 'USD',
              domain: 'live',
              amount: 850000,
            },
          }),
          { status: 200 }
        )
      );
      const wrongCurrencyRes = await prodWebhook(
        new Request('https://example.test/paystack-webhook', {
          method: 'POST',
          headers: { 'x-paystack-signature': signBody(VALID_LIVE_SK, validProdEvent) },
          body: validProdEvent,
        })
      );
      expect(wrongCurrencyRes.status).toBe(400);
      expect(webhookRpcSpy).not.toHaveBeenCalled();

      webhookFetchSpy.mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            status: true,
            data: {
              status: 'success',
              currency: 'NGN',
              domain: 'live',
              amount: 900000,
            },
          }),
          { status: 200 }
        )
      );
      const wrongAmountRes = await prodWebhook(
        new Request('https://example.test/paystack-webhook', {
          method: 'POST',
          headers: { 'x-paystack-signature': signBody(VALID_LIVE_SK, validProdEvent) },
          body: validProdEvent,
        })
      );
      expect(wrongAmountRes.status).toBe(400);
      expect(webhookRpcSpy).not.toHaveBeenCalled();

      // 5. Authoritative match reaches settle_order_payment cleanly and preserves idempotent response
      webhookFetchSpy.mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            status: true,
            data: {
              status: 'success',
              currency: 'NGN',
              domain: 'live',
              amount: 850000,
              channel: 'card',
            },
          }),
          { status: 200 }
        )
      );
      const settledRes = await prodWebhook(
        new Request('https://example.test/paystack-webhook', {
          method: 'POST',
          headers: { 'x-paystack-signature': signBody(VALID_LIVE_SK, validProdEvent) },
          body: validProdEvent,
        })
      );
      expect(settledRes.status).toBe(200);
      expect(webhookRpcSpy).toHaveBeenCalledWith(
        'settle_order_payment',
        expect.objectContaining({
          p_order_id: SAMPLE_ORDER_PARAMS.orderId,
          p_reference: 'ref_wh_valid',
          p_amount_in_kobo: 850000,
        })
      );
    });
  });
});
