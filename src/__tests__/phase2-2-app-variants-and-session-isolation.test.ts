/**
 * Phase 2.2: Separate Operations App Foundation & Session Isolation Tests
 *
 * Verifies:
 * 1. Dynamic Expo configuration resolution (app.config.ts) for 'customer' and 'ops' variants.
 * 2. Identity separation (App names, Android packages, iOS bundle IDs, extra.appVariant).
 * 3. Configuration preservation (projectId, version, versionCode, fingerprint runtime policy, plugins).
 * 4. Authentication storage key isolation between Customer and Operations apps.
 * 5. EAS build profiles (preview vs preview-ops) in eas.json.
 */

import appConfigFactory from '../../app.config';
import {
  getAppVariant,
  isOperationsApp,
  isCustomerApp,
  getAuthStorageKey,
  getEffectiveAuthStorageKey,
  getAppDisplayName,
  getAppPackageName,
  OPS_AUTH_STORAGE_KEY,
} from '../config/app-variant';

/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require('fs');
const path = require('path');

declare const __dirname: string;

describe('Phase 2.2: Separate Operations App Foundation', () => {
  const originalEnv = { ...process.env };
  const baseJsonConfig = JSON.parse(
    fs.readFileSync(path.resolve(__dirname, '../../app.json'), 'utf-8')
  ).expo;

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.APP_VARIANT;
    delete process.env.EXPO_PUBLIC_APP_VARIANT;
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  describe('1. Dynamic Expo Configuration (app.config.ts)', () => {
    it('defaults to Customer App when APP_VARIANT is unset', () => {
      const resolved = appConfigFactory({ config: baseJsonConfig } as any);

      expect(resolved.name).toBe('AY Pizza');
      expect(resolved.slug).toBe('ay-pizza');
      expect(resolved.android?.package).toBe('ng.aypizza.app');
      expect(resolved.ios?.bundleIdentifier).toBe('ng.aypizza.app');
      expect(resolved.extra?.appVariant).toBe('customer');
    });

    it('resolves Customer App when APP_VARIANT="customer"', () => {
      process.env.APP_VARIANT = 'customer';
      const resolved = appConfigFactory({ config: baseJsonConfig } as any);

      expect(resolved.name).toBe('AY Pizza');
      expect(resolved.slug).toBe('ay-pizza');
      expect(resolved.android?.package).toBe('ng.aypizza.app');
      expect(resolved.ios?.bundleIdentifier).toBe('ng.aypizza.app');
      expect(resolved.extra?.appVariant).toBe('customer');
    });

    it('resolves Operations App when APP_VARIANT="ops"', () => {
      process.env.APP_VARIANT = 'ops';
      const resolved = appConfigFactory({ config: baseJsonConfig } as any);

      expect(resolved.name).toBe('AY Pizza Operations');
      expect(resolved.slug).toBe('ay-pizza');
      expect(resolved.android?.package).toBe('ng.aypizza.ops');
      expect(resolved.ios?.bundleIdentifier).toBe('ng.aypizza.ops');
      expect(resolved.extra?.appVariant).toBe('ops');
    });

    it('resolves Operations App when EXPO_PUBLIC_APP_VARIANT="ops"', () => {
      process.env.EXPO_PUBLIC_APP_VARIANT = 'ops';
      const resolved = appConfigFactory({ config: baseJsonConfig } as any);

      expect(resolved.name).toBe('AY Pizza Operations');
      expect(resolved.slug).toBe('ay-pizza');
      expect(resolved.android?.package).toBe('ng.aypizza.ops');
      expect(resolved.ios?.bundleIdentifier).toBe('ng.aypizza.ops');
      expect(resolved.extra?.appVariant).toBe('ops');
    });

    it('preserves all core settings across both variants', () => {
      for (const variant of ['customer', 'ops'] as const) {
        process.env.APP_VARIANT = variant;
        const resolved = appConfigFactory({ config: baseJsonConfig } as any);

        expect(resolved.slug).toBe('ay-pizza');
        expect(resolved.version).toBe('1.1.0');
        expect(resolved.android?.versionCode).toBe(2);
        expect(resolved.runtimeVersion).toEqual({ policy: 'fingerprint' });
        expect(resolved.extra?.eas?.projectId).toBe('a0aaa783-3f92-4b05-b32f-e44ccc7bfd38');
        expect(resolved.updates?.url).toBe('https://u.expo.dev/a0aaa783-3f92-4b05-b32f-e44ccc7bfd38');
        expect(resolved.plugins).toBeDefined();
        expect(resolved.plugins?.length).toBeGreaterThan(0);
      }
    });
  });

  describe('2. Runtime App Variant Helpers (src/config/app-variant.ts)', () => {
    it('correctly detects Customer variant by default', () => {
      expect(getAppVariant()).toBe('customer');
      expect(isCustomerApp()).toBe(true);
      expect(isOperationsApp()).toBe(false);
      expect(getAppDisplayName()).toBe('AY Pizza');
      expect(getAppPackageName()).toBe('ng.aypizza.app');
    });

    it('correctly detects Operations variant via process.env.APP_VARIANT', () => {
      process.env.APP_VARIANT = 'ops';
      expect(getAppVariant()).toBe('ops');
      expect(isOperationsApp()).toBe(true);
      expect(isCustomerApp()).toBe(false);
      expect(getAppDisplayName()).toBe('AY Pizza Operations');
      expect(getAppPackageName()).toBe('ng.aypizza.ops');
    });

    it('correctly detects Operations variant via EXPO_PUBLIC_APP_VARIANT', () => {
      process.env.EXPO_PUBLIC_APP_VARIANT = 'ops';
      expect(getAppVariant()).toBe('ops');
      expect(isOperationsApp()).toBe(true);
      expect(isCustomerApp()).toBe(false);
    });

    it('falls back to customer if unrecognized string is provided', () => {
      process.env.APP_VARIANT = 'unrecognized_variant';
      expect(getAppVariant()).toBe('customer');
      expect(isCustomerApp()).toBe(true);
      expect(isOperationsApp()).toBe(false);
    });
  });

  describe('3. Authentication Storage Key Isolation', () => {
    it('returns undefined storageKey for customer app to preserve Supabase default', () => {
      process.env.APP_VARIANT = 'customer';
      expect(getAuthStorageKey()).toBeUndefined();
    });

    it('returns dedicated storageKey for operations app', () => {
      process.env.APP_VARIANT = 'ops';
      expect(getAuthStorageKey()).toBe(OPS_AUTH_STORAGE_KEY);
      expect(getAuthStorageKey()).toBe('sb-ay-pizza-ops-auth-token');
    });

    it('guarantees that effective customer and operations keys are completely distinct', () => {
      process.env.APP_VARIANT = 'customer';
      const customerKey = getEffectiveAuthStorageKey('https://gmtlwewpblnnkzuwfcib.supabase.co');

      process.env.APP_VARIANT = 'ops';
      const opsKey = getEffectiveAuthStorageKey('https://gmtlwewpblnnkzuwfcib.supabase.co');

      expect(customerKey).toBe('sb-gmtlwewpblnnkzuwfcib-auth-token');
      expect(opsKey).toBe('sb-ay-pizza-ops-auth-token');
      expect(customerKey).not.toBe(opsKey);
    });
  });

  describe('4. EAS Profiles (eas.json)', () => {
    const easConfig = JSON.parse(
      fs.readFileSync(path.resolve(__dirname, '../../eas.json'), 'utf-8')
    );

    it('contains preview profile configured for customer staging APK', () => {
      const preview = easConfig.build?.preview;
      expect(preview).toBeDefined();
      expect(preview.distribution).toBe('internal');
      expect(preview.android?.buildType).toBe('apk');
      expect(preview.channel).toBe('customer-staging');
      expect(preview.env?.APP_VARIANT).toBe('customer');
      expect(preview.env?.EXPO_PUBLIC_APP_ENV).toBe('staging');
    });

    it('contains preview-ops profile configured for operations staging APK', () => {
      const previewOps = easConfig.build?.['preview-ops'];
      expect(previewOps).toBeDefined();
      expect(previewOps.distribution).toBe('internal');
      expect(previewOps.android?.buildType).toBe('apk');
      expect(previewOps.channel).toBe('ops-staging');
      expect(previewOps.channel).not.toBe(easConfig.build?.preview?.channel);
      expect(previewOps.env?.APP_VARIANT).toBe('ops');
      expect(previewOps.env?.EXPO_PUBLIC_APP_ENV).toBe('staging');
    });
  });
});
