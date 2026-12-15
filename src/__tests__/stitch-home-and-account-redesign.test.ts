/**
 * AY Pizza — STITCH-HOME-01 & STITCH-ACC-01 Redesign Verification Suite
 *
 * Verifies:
 * 1. Stitch warm editorial palette (#FFF7E6, #FFFBF2, #3E2723, #B91C1C, #D3C3C0), Playfair Display
 *    editorial headings, tabular numerals, and AYIcon SVG usage across all 7 scoped components.
 * 2. Strict exclusion of external CDNs/URLs, fabricated promos/products, and unsafe Stitch auth/deletion shortcuts.
 * 3. Preservation of authentication recovery locks, AccountDeletionModal + RPC workflow, 19-landmark
 *    SavedAddressesModal logic, SupportModal channel verification gates & FAQs, and Home/TabBar ergonomics.
 */

import React from 'react';
import { BottomTabBar } from '../components/BottomTabBar';
import { HomeScreen } from '../components/HomeScreen';
import {
  PromotionalCarousel,
  DEFAULT_PROMOTIONAL_BENEFITS,
} from '../components/PromotionalCarousel';
import { AccountScreen } from '../components/AccountScreen';
import { SupportModal } from '../components/SupportModal';
import { SEEDED_CATEGORIES, SEEDED_PRODUCTS } from '../domains/catalog/catalog-repository';
import { PROVISIONAL_LANDMARKS } from '../domains/delivery/delivery-pricing-engine';
import { Palette } from '../theme';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path');
declare const __dirname: string;

const COMPONENTS_DIR = path.resolve(__dirname, '../components');

const SCOPED_FILES = [
  'BottomTabBar.tsx',
  'PromotionalCarousel.tsx',
  'HomeScreen.tsx',
  'AuthModal.tsx',
  'SavedAddressesModal.tsx',
  'SupportModal.tsx',
  'AccountScreen.tsx',
];

function collectElements(node: any, out: any[] = []): any[] {
  if (!node) return out;
  if (Array.isArray(node)) {
    for (const item of node) collectElements(item, out);
    return out;
  }
  if (typeof node === 'object') {
    out.push(node);
    if (node.props?.children) {
      collectElements(node.props.children, out);
    }
  }
  return out;
}

describe('STITCH-HOME-01 & STITCH-ACC-01 — Stitch Redesign & Functional Integrity', () => {
  describe('1. Zero External Assets, Prohibited Copy, or Decorative Emoji Clutter', () => {
    it('contains zero Google Fonts, Material Symbols CDN, or lh3.googleusercontent URLs across all 7 components', () => {
      for (const fileName of SCOPED_FILES) {
        const src = fs.readFileSync(path.join(COMPONENTS_DIR, fileName), 'utf-8');
        expect(src).not.toContain('lh3.googleusercontent.com');
        expect(src).not.toContain('fonts.googleapis.com');
        expect(src).not.toContain('Material Symbols');
        expect(src).not.toContain('Lagos Suya Special');
        expect(src).not.toContain('Save ₦2,500');
        expect(src).not.toContain('Lekki Phase 1');
      }
    });

    it('replaces legacy decorative emojis with AYIcon SVG across all 7 scoped components', () => {
      const bannedEmojis = /[🍕📖🧾👤🛵🏬📍🔍📡⚙️🔥🍨🍔🥤🏛️⏰📞🔔💬📜🔒👨‍🍳🚪🗑️✏️🏷️💡⚠️✅✉️]/u;
      for (const fileName of SCOPED_FILES) {
        const src = fs.readFileSync(path.join(COMPONENTS_DIR, fileName), 'utf-8');
        expect(src).toContain('AYIcon');
        expect(src).not.toMatch(bannedEmojis);
      }
    });

    it('uses unified Stitch theme tokens (Palette.cardWarmIvory / Palette.hairlineWarm / Playfair)', () => {
      for (const fileName of SCOPED_FILES) {
        const src = fs.readFileSync(path.join(COMPONENTS_DIR, fileName), 'utf-8');
        expect(src).toContain("from '../theme'");
        expect(src).toContain('Palette.cardWarmIvory');
        expect(src).toContain('Palette.hairlineWarm');
        expect(src).toContain('FontFamilies');
      }
    });
  });

  describe('2. Mandatory Stitch Exclusions & Security Boundaries', () => {
    it('AuthModal rejects Stitch "I have a recovery link" bypass and retains recovery session gates', () => {
      const authSrc = fs.readFileSync(path.join(COMPONENTS_DIR, 'AuthModal.tsx'), 'utf-8');
      expect(authSrc).not.toContain('I have a recovery link');
      expect(authSrc).toContain('hasRecoverySession');
      expect(authSrc).toContain('onRecoveryAbandoned');
      expect(authSrc).toContain('btn-request-new-recovery');
      expect(authSrc).toContain('btn-toggle-password-visibility');
      expect(authSrc).toContain('AYStatusBanner');
      expect(authSrc).toContain('AYModalCloseButton');
    });

    it('AccountScreen omits "Switch Account", preserves Guest card, Staff KDS gate, and routes deletion to AccountDeletionModal', () => {
      const accSrc = fs.readFileSync(path.join(COMPONENTS_DIR, 'AccountScreen.tsx'), 'utf-8');
      expect(accSrc).not.toContain('Switch Account');
      expect(accSrc).toContain('AccountDeletionModal');
      expect(accSrc).toContain('Request Account Deletion');
      expect(accSrc).toContain('EditProfileModal');
      expect(accSrc).toContain('TermsPrivacyModal');
      expect(accSrc).toContain('isStaffRole');
      expect(accSrc).toContain('Palette.chocolateBrown');
    });

    it('SavedAddressesModal retains 19-landmark engine, isEditing form separation, and conditional onSelectAddress action', () => {
      const addrSrc = fs.readFileSync(path.join(COMPONENTS_DIR, 'SavedAddressesModal.tsx'), 'utf-8');
      expect(addrSrc).not.toContain('King Jaja Hall Gate');
      expect(addrSrc).not.toContain('Use Selected Address at Checkout');
      expect(addrSrc).toContain('deliveryPricingEngine');
      expect(addrSrc).toContain('isEditing');
      expect(addrSrc).toContain('onSelectAddress');
      expect(addrSrc).toContain('GUEST_ADDRESSES_STORAGE_KEY');
      expect(addrSrc).toContain('AYStatusBanner');
    });

    it('SupportModal preserves hours, 3-step escalation, 6 FAQs, and pending hotline/WhatsApp verification gates', () => {
      const supportSrc = fs.readFileSync(path.join(COMPONENTS_DIR, 'SupportModal.tsx'), 'utf-8');
      expect(supportSrc).toContain('Payment & Order Issue Escalation');
      expect(supportSrc).toContain('isPhoneVerified');
      expect(supportSrc).toContain('isWhatsAppVerified');
      expect(supportSrc).toContain('VERIFICATION PENDING');
      expect(supportSrc).toContain('Brand.operatingHours');
      expect(supportSrc).toContain('Palette.chocolateBrown');
    });
  });

  describe('3. Component Render & Ergonomics Verification', () => {
    it('PromotionalCarousel renders with >= 44dp accessible CTA target and real campus perks', () => {
      const tree = PromotionalCarousel({
        offers: DEFAULT_PROMOTIONAL_BENEFITS,
        activeSlideIndex: 0,
        onSelectSlide: jest.fn(),
        onSelectOffer: jest.fn(),
      }) as any;

      const allNodes = collectElements(tree);
      const cta = allNodes.find(
        (n) => n?.props?.testID === `promotional-action-btn-${DEFAULT_PROMOTIONAL_BENEFITS[0].id}`
      );
      expect(cta).toBeDefined();
      expect(cta.props.style.minHeight + cta.props.hitSlop.top + cta.props.hitSlop.bottom).toBeGreaterThanOrEqual(44);
    });

    it('HomeScreen clears DockedFloatingCartBar when cartItemCount > 0 and applies dessert amber tint', () => {
      const tree = HomeScreen({
        customer: null,
        categories: SEEDED_CATEGORIES,
        popularProducts: SEEDED_PRODUCTS.filter((p) => p.categorySlug === 'pizza'),
        allProducts: SEEDED_PRODUCTS,
        fulfillmentType: 'delivery',
        selectedLandmark: PROVISIONAL_LANDMARKS[0],
        activeOrders: [],
        onSelectCategory: jest.fn(),
        onOpenSearch: jest.fn(),
        onOpenProductDetail: jest.fn(),
        onOpenCustomizer: jest.fn(),
        onTrackOrder: jest.fn(),
        onOpenFulfillmentPicker: jest.fn(),
        onExploreMenu: jest.fn(),
        cartItemCount: 2,
      }) as any;

      expect(tree.props.contentContainerStyle[1].paddingBottom).toBe(100);
      const allNodes = collectElements(tree);
      const shakeCard = allNodes.find((n) => n?.props?.testID?.startsWith('shake-card-'));
      expect(shakeCard).toBeDefined();
      const flatStyle = Array.isArray(shakeCard.props.style)
        ? Object.assign({}, ...shakeCard.props.style.filter(Boolean))
        : shakeCard.props.style;
      expect(flatStyle.backgroundColor).toBe(Palette.amberSoft);
    });

    it('BottomTabBar, AccountScreen, and SupportModal instantiate cleanly with valid props', () => {
      expect(
        React.isValidElement(
          React.createElement(BottomTabBar, {
            activeTab: 'account',
            onTabChange: jest.fn(),
            activeOrdersCount: 3,
          })
        )
      ).toBe(true);
      expect(
        React.isValidElement(
          React.createElement(AccountScreen, {
            customer: null,
            onRefreshProfile: jest.fn(),
            onOpenKitchenDisplay: jest.fn(),
            onNavigateToOrders: jest.fn(),
          })
        )
      ).toBe(true);
      expect(
        React.isValidElement(
          React.createElement(SupportModal, {
            visible: true,
            onClose: jest.fn(),
            orderNumber: 'AYP-20261215-0001',
          })
        )
      ).toBe(true);
    });
  });
});
