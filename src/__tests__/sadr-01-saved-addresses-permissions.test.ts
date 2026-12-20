/**
 * SADR-01 — Saved Addresses & Delivery Landmarks Permission Remediation Tests
 *
 * 1. Parses and executes the PostgreSQL migration chain (initial schema -> phase 5.4 -> SADR-01)
 *    against an in-memory two-phase Privilege + RLS evaluator (Table GRANTs before RLS USING / WITH CHECK)
 *    matching Supabase staging's default ACLs.
 * 2. Tests CustomerService unset-default UPDATE and CRUD error propagation.
 * 3. Mounts SavedAddressesModal to verify loading, save, delete, default-switch error surfacing,
 *    duplicate-submission guards, guest AsyncStorage isolation, and 19-landmark fallback.
 */

import React, { act } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { GUEST_ADDRESSES_STORAGE_KEY } from '../domains/auth/local-data-cleanup';
import { customerService } from '../domains/customer/customer-service';
import {
  deliveryPricingEngine,
  PROVISIONAL_LANDMARKS,
} from '../domains/delivery/delivery-pricing-engine';
import { supabase } from '../config/supabase';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { createRoot } = require('react-dom/client') as {
  createRoot: (container: unknown) => { render: (node: React.ReactNode) => void; unmount: () => void };
};

declare const __dirname: string;
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

// =============================================================================
// Minimal React-DOM Test Host (matching phase4-targeted-remediation pattern)
// =============================================================================

class MockTextNode {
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
}

class MockElementNode {
  nodeType = 1;
  tagName: string;
  ownerDocument: any;
  parentNode: any = null;
  childNodes: any[] = [];
  props: Record<string, any> = {};
  style: Record<string, any> = {};
  eventListeners: Record<string, ((...args: any[]) => void)[]> = {};
  namespaceURI = 'http://www.w3.org/1999/xhtml';

  constructor(tagName: string, doc: any) {
    this.tagName = tagName;
    this.ownerDocument = doc;
  }
  get textContent(): string {
    return this.childNodes.map((c) => c.textContent || '').join('');
  }
  set textContent(val: string) {
    this.childNodes = val ? [new MockTextNode(String(val), this.ownerDocument)] : [];
  }
  appendChild(node: any) {
    if (node.parentNode) node.parentNode.removeChild(node);
    node.parentNode = this;
    this.childNodes.push(node);
    return node;
  }
  removeChild(node: any) {
    const idx = this.childNodes.indexOf(node);
    if (idx >= 0) {
      this.childNodes.splice(idx, 1);
      node.parentNode = null;
    }
    return node;
  }
  insertBefore(newNode: any, refNode: any) {
    if (!refNode) return this.appendChild(newNode);
    if (newNode.parentNode) newNode.parentNode.removeChild(newNode);
    const idx = this.childNodes.indexOf(refNode);
    if (idx >= 0) {
      newNode.parentNode = this;
      this.childNodes.splice(idx, 0, newNode);
    } else {
      this.appendChild(newNode);
    }
    return newNode;
  }
  setAttribute(name: string, value: any) {
    this.props[name] = value;
  }
  removeAttribute(name: string) {
    delete this.props[name];
  }
  addEventListener(type: string, fn: (...args: any[]) => void) {
    this.eventListeners[type] = this.eventListeners[type] || [];
    this.eventListeners[type].push(fn);
  }
  removeEventListener(type: string, fn: (...args: any[]) => void) {
    if (!this.eventListeners[type]) return;
    this.eventListeners[type] = this.eventListeners[type].filter((f) => f !== fn);
  }
}

const domDoc: any = {
  nodeType: 9,
  documentElement: null,
  body: null,
  activeElement: null,
  defaultView: globalThis,
  addEventListener: () => {},
  removeEventListener: () => {},
  createElement(tag: string) {
    return new MockElementNode(tag, domDoc);
  },
  createElementNS(_ns: string, tag: string) {
    return new MockElementNode(tag, domDoc);
  },
  createTextNode(text: string) {
    return new MockTextNode(text, domDoc);
  },
  createComment() {
    return new MockTextNode('', domDoc);
  },
};
domDoc.documentElement = new MockElementNode('html', domDoc);
domDoc.body = new MockElementNode('body', domDoc);
domDoc.activeElement = domDoc.body;
(globalThis as any).document = domDoc;
(globalThis as any).window = globalThis;
(globalThis as any).Node = MockElementNode;
(globalThis as any).HTMLIFrameElement = class HTMLIFrameElement {};

const rnPropsRegistry = new WeakMap<object, Record<string, any>>();
function getProps(el: any): Record<string, any> {
  return (el && rnPropsRegistry.get(el)) || el?.props || {};
}
function findAll(root: MockElementNode, predicate: (el: MockElementNode) => boolean): MockElementNode[] {
  const out: MockElementNode[] = [];
  const walk = (n: any) => {
    if (!n || typeof n !== 'object') return;
    if (n.nodeType === 1) {
      if (predicate(n)) out.push(n);
      for (const c of n.childNodes || []) walk(c);
    }
  };
  walk(root);
  return out;
}
function findByTestId(root: MockElementNode, testID: string): MockElementNode | null {
  return findAll(root, (el) => getProps(el).testID === testID)[0] || null;
}

const mockAlert = jest.fn();

jest.mock('react-native', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const ReactLocal = require('react');
  const host = (name: string) => {
    const Comp = ReactLocal.forwardRef((props: any, forwardedRef: any) => {
      ReactLocal.useImperativeHandle(forwardedRef, () => ({ focus: jest.fn(), scrollTo: jest.fn() }));
      const domRef = ReactLocal.useCallback(
        (el: any) => {
          if (el) rnPropsRegistry.set(el, props);
        },
        [props]
      );
      return ReactLocal.createElement(`rn-${name.toLowerCase()}`, { ...props, ref: domRef }, props?.children);
    });
    Comp.displayName = name;
    return Comp;
  };
  return {
    Platform: { OS: 'android', select: (obj: Record<string, any>) => obj.android ?? obj.default },
    StyleSheet: {
      create: <T extends Record<string, any>>(s: T) => s,
      flatten: (s: any) => Object.assign({}, ...[s].flat(Infinity).filter(Boolean)),
    },
    Dimensions: { get: () => ({ width: 360, height: 780 }) },
    useWindowDimensions: () => ({ width: 360, height: 780 }),
    View: host('View'),
    Text: host('Text'),
    TextInput: host('TextInput'),
    TouchableOpacity: host('TouchableOpacity'),
    ScrollView: host('ScrollView'),
    ActivityIndicator: host('ActivityIndicator'),
    Switch: host('Switch'),
    KeyboardAvoidingView: host('KeyboardAvoidingView'),
    Modal: ({ visible, children }: any) => (visible ? ReactLocal.createElement('rn-modal', null, children) : null),
    Alert: { alert: (...args: any[]) => mockAlert(...args) },
  };
});

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 16, left: 0, right: 0 }),
  SafeAreaProvider: ({ children }: any) => children,
}));

jest.mock('../config/supabase', () => ({
  supabase: {
    auth: {
      getUser: jest.fn(),
      getSession: jest.fn(),
    },
    from: jest.fn(),
    rpc: jest.fn(),
  },
}));

jest.mock('react-native-svg', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const ReactLocal = require('react');
  const svgHost = (name: string) => {
    const Comp = (props: any) =>
      ReactLocal.createElement(`svg-${name.toLowerCase()}`, props, props?.children);
    Comp.displayName = name;
    return Comp;
  };
  return new Proxy(
    { __esModule: true, default: svgHost('svg') },
    {
      get(target: any, prop: string) {
        if (prop in target) return target[prop];
        return svgHost(String(prop));
      },
    }
  );
});

// Require component after react-native & supabase mocks
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { SavedAddressesModal } = require('../components/SavedAddressesModal');

async function mountElement(element: React.ReactElement) {
  const container = domDoc.createElement('div');
  const root = createRoot(container);
  await act(async () => {
    root.render(element);
    for (let i = 0; i < 6; i++) {
      await Promise.resolve();
    }
  });
  return {
    container,
    rerender: async (nextEl: React.ReactElement) => {
      await act(async () => {
        root.render(nextEl);
        for (let i = 0; i < 6; i++) {
          await Promise.resolve();
        }
      });
    },
    unmount: () => {
      act(() => {
        root.unmount();
      });
    },
  };
}

// =============================================================================
// PostgreSQL Table Privilege + RLS Policy Evaluator (Migration-Driven)
// =============================================================================

type SqlPrivilege = 'SELECT' | 'INSERT' | 'UPDATE' | 'DELETE' | 'TRUNCATE' | 'REFERENCES' | 'TRIGGER';
type SqlRole = 'PUBLIC' | 'anon' | 'authenticated' | 'service_role';
type SqlCommand = 'SELECT' | 'INSERT' | 'UPDATE' | 'DELETE' | 'ALL';

interface PolicyDef {
  name: string;
  table: string;
  command: SqlCommand;
  roles: string[]; // ['public'] or ['anon', 'authenticated'] or ['authenticated']
  usingExpr: string | null;
  withCheckExpr: string | null;
}

interface ActorContext {
  pgRole: 'anon' | 'authenticated' | 'service_role';
  uid: string | null;
  appRole: 'anon' | 'customer' | 'staff' | 'admin';
}

const ALL_PRIVILEGES: SqlPrivilege[] = [
  'SELECT',
  'INSERT',
  'UPDATE',
  'DELETE',
  'TRUNCATE',
  'REFERENCES',
  'TRIGGER',
];

class PostgresSecuritySimulator {
  grants = new Map<string, Record<SqlRole, Set<SqlPrivilege>>>();
  rlsEnabled = new Map<string, boolean>();
  policies: PolicyDef[] = [];
  appliedMigrations: string[] = [];

  private ensureTable(table: string) {
    if (!this.grants.has(table)) {
      // Mirrors observed staging pg_default_acl for role postgres in schema public:
      // {postgres=arwdDxtm, anon=Dxtm, authenticated=Dxtm, service_role=Dxtm}
      this.grants.set(table, {
        PUBLIC: new Set<SqlPrivilege>(),
        anon: new Set<SqlPrivilege>(['TRUNCATE', 'REFERENCES', 'TRIGGER']),
        authenticated: new Set<SqlPrivilege>(['TRUNCATE', 'REFERENCES', 'TRIGGER']),
        service_role: new Set<SqlPrivilege>(['TRUNCATE', 'REFERENCES', 'TRIGGER']),
      });
      this.rlsEnabled.set(table, false);
    }
  }

  private normalizeTableName(raw: string): string {
    return raw.trim().replace(/^public\./i, '').toLowerCase();
  }

  private expandPrivileges(rawList: string): SqlPrivilege[] {
    const upper = rawList.toUpperCase().trim();
    if (upper === 'ALL' || upper === 'ALL PRIVILEGES') return [...ALL_PRIVILEGES];
    return upper
      .split(',')
      .map((s) => s.trim() as SqlPrivilege)
      .filter((p) => ALL_PRIVILEGES.includes(p));
  }

  private parseRoles(rawRoles: string): SqlRole[] {
    return rawRoles
      .split(',')
      .map((r) => r.trim())
      .map((r) => (r.toUpperCase() === 'PUBLIC' ? 'PUBLIC' : (r.toLowerCase() as SqlRole)));
  }

  applySql(filename: string, rawSql: string) {
    this.appliedMigrations.push(filename);
    const cleaned = rawSql
      .split('\n')
      .map((line) => line.replace(/--.*$/, ''))
      .join('\n');

    const statements = cleaned
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);

    for (const stmt of statements) {
      const createTableMatch = stmt.match(/^CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(public\.[a-zA-Z0-9_]+)/i);
      if (createTableMatch) {
        this.ensureTable(this.normalizeTableName(createTableMatch[1]));
        continue;
      }

      const rlsMatch = stmt.match(
        /^ALTER\s+TABLE\s+(public\.[a-zA-Z0-9_]+)\s+ENABLE\s+ROW\s+LEVEL\s+SECURITY/i
      );
      if (rlsMatch) {
        const t = this.normalizeTableName(rlsMatch[1]);
        this.ensureTable(t);
        this.rlsEnabled.set(t, true);
        continue;
      }

      const revokeMatch = stmt.match(
        /^REVOKE\s+([A-Z,\s]+?)\s+ON\s+(?:TABLE\s+)?(public\.[a-zA-Z0-9_]+)\s+FROM\s+([a-zA-Z0-9_,\s]+)$/i
      );
      if (revokeMatch) {
        const privs = this.expandPrivileges(revokeMatch[1]);
        const t = this.normalizeTableName(revokeMatch[2]);
        this.ensureTable(t);
        const roles = this.parseRoles(revokeMatch[3]);
        const tableGrants = this.grants.get(t)!;
        for (const role of roles) {
          for (const p of privs) tableGrants[role].delete(p);
        }
        continue;
      }

      const grantMatch = stmt.match(
        /^GRANT\s+([A-Z,\s]+?)\s+ON\s+(?:TABLE\s+)?(public\.[a-zA-Z0-9_]+)\s+TO\s+([a-zA-Z0-9_,\s]+)$/i
      );
      if (grantMatch) {
        const privs = this.expandPrivileges(grantMatch[1]);
        const t = this.normalizeTableName(grantMatch[2]);
        this.ensureTable(t);
        const roles = this.parseRoles(grantMatch[3]);
        const tableGrants = this.grants.get(t)!;
        for (const role of roles) {
          for (const p of privs) tableGrants[role].add(p);
        }
        continue;
      }

      const dropPolicyMatch = stmt.match(
        /^DROP\s+POLICY\s+(?:IF\s+EXISTS\s+)?"([^"]+)"\s+ON\s+(public\.[a-zA-Z0-9_]+)$/i
      );
      if (dropPolicyMatch) {
        const name = dropPolicyMatch[1];
        const t = this.normalizeTableName(dropPolicyMatch[2]);
        this.policies = this.policies.filter((p) => !(p.table === t && p.name === name));
        continue;
      }

      const createPolicyMatch = stmt.match(
        /^CREATE\s+POLICY\s+"([^"]+)"\s+ON\s+(public\.[a-zA-Z0-9_]+)\s+FOR\s+(SELECT|INSERT|UPDATE|DELETE|ALL)\s*(?:TO\s+([a-zA-Z0-9_,\s]+?))?(?=\s+USING|\s+WITH\s+CHECK|$)(?:\s+USING\s+\(([\s\S]*?)\))?(?:\s+WITH\s+CHECK\s+\(([\s\S]*?)\))?$/i
      );
      if (createPolicyMatch) {
        const name = createPolicyMatch[1];
        const t = this.normalizeTableName(createPolicyMatch[2]);
        this.ensureTable(t);
        const cmd = createPolicyMatch[3].toUpperCase() as SqlCommand;
        const roles = createPolicyMatch[4]
          ? createPolicyMatch[4].split(',').map((r) => r.trim().toLowerCase())
          : ['public'];
        this.policies.push({
          name,
          table: t,
          command: cmd,
          roles,
          usingExpr: createPolicyMatch[5] ? createPolicyMatch[5].trim() : null,
          withCheckExpr: createPolicyMatch[6] ? createPolicyMatch[6].trim() : null,
        });
      }
    }
  }

  hasPrivilege(table: string, pgRole: 'anon' | 'authenticated' | 'service_role', priv: SqlPrivilege): boolean {
    const t = this.normalizeTableName(table);
    const tableGrants = this.grants.get(t);
    if (!tableGrants) return false;
    return tableGrants.PUBLIC.has(priv) || tableGrants[pgRole].has(priv);
  }

  private evalExpr(expr: string, actor: ActorContext, row: Record<string, any>): boolean {
    const normalized = expr.replace(/\s+/g, ' ').trim();
    const isStaff = actor.appRole === 'staff' || actor.appRole === 'admin';

    if (normalized === 'TRUE') return true;
    if (normalized === 'public.is_staff_or_admin()') return isStaff;
    if (normalized === 'is_active = TRUE OR public.is_staff_or_admin()') {
      return row.is_active === true || isStaff;
    }
    if (normalized === 'auth.uid() = customer_id') {
      return actor.uid !== null && actor.uid === row.customer_id;
    }
    if (normalized === 'auth.uid() IS NOT NULL AND auth.uid() = customer_id') {
      return actor.uid !== null && actor.uid === row.customer_id;
    }
    throw new Error(`Unsupported RLS expression in test evaluator: ${normalized}`);
  }

  private getMatchingPolicies(table: string, actor: ActorContext, cmd: SqlCommand): PolicyDef[] {
    const t = this.normalizeTableName(table);
    return this.policies.filter(
      (p) =>
        p.table === t &&
        (p.command === 'ALL' || p.command === cmd) &&
        (p.roles.includes('public') || p.roles.includes(actor.pgRole))
    );
  }

  assertPrivilege(table: string, actor: ActorContext, priv: SqlPrivilege) {
    if (!this.hasPrivilege(table, actor.pgRole, priv)) {
      throw new Error(`42501: permission denied for table ${this.normalizeTableName(table)}`);
    }
  }

  selectRows(table: string, actor: ActorContext, rows: Record<string, any>[]): Record<string, any>[] {
    this.assertPrivilege(table, actor, 'SELECT');
    const t = this.normalizeTableName(table);
    if (!this.rlsEnabled.get(t) || actor.pgRole === 'service_role') return rows;

    const matching = this.getMatchingPolicies(t, actor, 'SELECT');
    if (matching.length === 0) return [];
    return rows.filter((row) =>
      matching.some((p) => p.usingExpr !== null && this.evalExpr(p.usingExpr, actor, row))
    );
  }

  insertRow(table: string, actor: ActorContext, newRow: Record<string, any>) {
    this.assertPrivilege(table, actor, 'INSERT');
    const t = this.normalizeTableName(table);
    if (!this.rlsEnabled.get(t) || actor.pgRole === 'service_role') return newRow;

    const matching = this.getMatchingPolicies(t, actor, 'INSERT');
    const allowed = matching.some((p) => {
      const checkExpr = p.withCheckExpr ?? (p.command === 'ALL' ? p.usingExpr : null);
      return checkExpr !== null && this.evalExpr(checkExpr, actor, newRow);
    });
    if (!allowed) {
      throw new Error(`42501: new row violates row-level security policy for table "${t}"`);
    }
    return newRow;
  }

  updateRow(
    table: string,
    actor: ActorContext,
    existingRow: Record<string, any>,
    patch: Record<string, any>
  ) {
    this.assertPrivilege(table, actor, 'UPDATE');
    // PostgREST UPDATE with WHERE filter also checks SELECT privilege on filtered columns
    this.assertPrivilege(table, actor, 'SELECT');
    const t = this.normalizeTableName(table);
    if (!this.rlsEnabled.get(t) || actor.pgRole === 'service_role') {
      return { ...existingRow, ...patch };
    }

    const matching = this.getMatchingPolicies(t, actor, 'UPDATE');
    const visibleToUpdate = matching.some(
      (p) => p.usingExpr !== null && this.evalExpr(p.usingExpr, actor, existingRow)
    );
    if (!visibleToUpdate) {
      return null; // Filtered out silently by RLS USING
    }

    const candidateRow = { ...existingRow, ...patch };
    const passesCheck = matching.some((p) => {
      const checkExpr = p.withCheckExpr ?? p.usingExpr;
      return checkExpr !== null && this.evalExpr(checkExpr, actor, candidateRow);
    });
    if (!passesCheck) {
      throw new Error(`42501: new row violates row-level security policy for table "${t}"`);
    }
    return candidateRow;
  }

  deleteRow(table: string, actor: ActorContext, existingRow: Record<string, any>): boolean {
    this.assertPrivilege(table, actor, 'DELETE');
    const t = this.normalizeTableName(table);
    if (!this.rlsEnabled.get(t) || actor.pgRole === 'service_role') return true;

    const matching = this.getMatchingPolicies(t, actor, 'DELETE');
    return matching.some((p) => p.usingExpr !== null && this.evalExpr(p.usingExpr, actor, existingRow));
  }
}

const migrationsDir = path.resolve(__dirname, '../../supabase/migrations');
const initialSql = fs.readFileSync(path.join(migrationsDir, '20261021000001_initial_schema.sql'), 'utf8');
const phase54Sql = fs.readFileSync(
  path.join(migrationsDir, '20261103000001_phase5_4_delivery_and_addresses.sql'),
  'utf8'
);
const sadr01Sql = fs.readFileSync(
  path.join(migrationsDir, '20261218000001_sadr_01_saved_addresses_permissions.sql'),
  'utf8'
);

describe('SADR-01: Saved Addresses & Landmarks Permission Remediation', () => {
  const anonActor: ActorContext = { pgRole: 'anon', uid: null, appRole: 'anon' };
  const custA: ActorContext = { pgRole: 'authenticated', uid: 'cust-a-uuid', appRole: 'customer' };
  const custB: ActorContext = { pgRole: 'authenticated', uid: 'cust-b-uuid', appRole: 'customer' };
  const staffAdmin: ActorContext = { pgRole: 'authenticated', uid: 'staff-uuid', appRole: 'staff' };

  const sampleLandmarks = [
    { id: 'lm-1', name: 'Inside School (UNILAG Campus)', is_active: true },
    { id: 'lm-inactive', name: 'Archived Zone Landmark', is_active: false },
  ];
  const sampleZones = [
    { id: 'zone-1', name: 'UNILAG Campus', is_active: true },
    { id: 'zone-inactive', name: 'Paused Outer Zone', is_active: false },
  ];
  const addressCustA = {
    id: 'addr-a1',
    customer_id: 'cust-a-uuid',
    landmark_id: 'lm-1',
    detailed_address: 'King Jaja Hall, Room 12',
  };
  const addressCustB = {
    id: 'addr-b1',
    customer_id: 'cust-b-uuid',
    landmark_id: 'lm-1',
    detailed_address: 'Moremi Hall, Room 204',
  };

  describe('1. Database Privileges & RLS Enforcement (Simulated Migration Chain)', () => {
    it('reproduces pre-remediation staging 42501 defect before applying SADR-01', () => {
      const preSim = new PostgresSecuritySimulator();
      preSim.applySql('20261021000001_initial_schema.sql', initialSql);
      preSim.applySql('20261103000001_phase5_4_delivery_and_addresses.sql', phase54Sql);

      expect(() => preSim.selectRows('delivery_landmarks', anonActor, sampleLandmarks)).toThrow(
        '42501: permission denied for table delivery_landmarks'
      );
      expect(() => preSim.selectRows('customer_addresses', custA, [addressCustA])).toThrow(
        '42501: permission denied for table customer_addresses'
      );
    });

    it('permits anon & authenticated active reads, blocks customer landmark writes via RLS, enables staff landmark INSERT/UPDATE, and keeps delivery_zones SELECT-only', () => {
      const sim = new PostgresSecuritySimulator();
      sim.applySql('20261021000001_initial_schema.sql', initialSql);
      sim.applySql('20261103000001_phase5_4_delivery_and_addresses.sql', phase54Sql);
      sim.applySql('20261218000001_sadr_01_saved_addresses_permissions.sql', sadr01Sql);

      // Anonymous landmark & zone SELECT exposes only active records
      expect(sim.selectRows('delivery_landmarks', anonActor, sampleLandmarks).map((r) => r.id)).toEqual(['lm-1']);
      expect(sim.selectRows('delivery_zones', anonActor, sampleZones).map((r) => r.id)).toEqual(['zone-1']);

      // Authenticated customer landmark & zone SELECT exposes only active records
      expect(sim.selectRows('delivery_landmarks', custA, sampleLandmarks).map((r) => r.id)).toEqual(['lm-1']);
      expect(sim.selectRows('delivery_zones', custA, sampleZones).map((r) => r.id)).toEqual(['zone-1']);

      // Staff/Admin read visibility includes inactive landmarks & zones via is_staff_or_admin()
      expect(sim.selectRows('delivery_landmarks', staffAdmin, sampleLandmarks).map((r) => r.id)).toEqual([
        'lm-1',
        'lm-inactive',
      ]);
      expect(sim.selectRows('delivery_zones', staffAdmin, sampleZones).map((r) => r.id)).toEqual([
        'zone-1',
        'zone-inactive',
      ]);

      // delivery_zones remains strictly SELECT-only for both anon and authenticated
      for (const role of ['anon', 'authenticated'] as const) {
        expect(sim.hasPrivilege('delivery_zones', role, 'SELECT')).toBe(true);
        for (const priv of ['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'] as const) {
          expect(sim.hasPrivilege('delivery_zones', role, priv)).toBe(false);
        }
      }
      expect(() =>
        sim.insertRow('delivery_zones', custA, { id: 'z', name: 'Tampered', is_active: true })
      ).toThrow('42501: permission denied for table delivery_zones');
      expect(() => sim.updateRow('delivery_zones', staffAdmin, sampleZones[0], { base_fee: 0 })).toThrow(
        '42501: permission denied for table delivery_zones'
      );
      expect(() => sim.deleteRow('delivery_zones', staffAdmin, sampleZones[0])).toThrow(
        '42501: permission denied for table delivery_zones'
      );

      // delivery_landmarks: anon stays strictly SELECT-only (blocked at privilege gate)
      expect(sim.hasPrivilege('delivery_landmarks', 'anon', 'SELECT')).toBe(true);
      for (const priv of ['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'] as const) {
        expect(sim.hasPrivilege('delivery_landmarks', 'anon', priv)).toBe(false);
      }
      expect(() =>
        sim.insertRow('delivery_landmarks', anonActor, { id: 'x', name: 'Anon', is_active: true })
      ).toThrow('42501: permission denied for table delivery_landmarks');
      expect(() => sim.updateRow('delivery_landmarks', anonActor, sampleLandmarks[0], { fee: 0 })).toThrow(
        '42501: permission denied for table delivery_landmarks'
      );

      // delivery_landmarks: authenticated holds SELECT/INSERT/UPDATE only (never DELETE/TRUNCATE/REFERENCES/TRIGGER)
      for (const priv of ['SELECT', 'INSERT', 'UPDATE'] as const) {
        expect(sim.hasPrivilege('delivery_landmarks', 'authenticated', priv)).toBe(true);
      }
      for (const priv of ['DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'] as const) {
        expect(sim.hasPrivilege('delivery_landmarks', 'authenticated', priv)).toBe(false);
      }

      // Ordinary authenticated customer is blocked from INSERT & UPDATE by existing Staff/Admin RLS policies,
      // and blocked from DELETE at SQL privilege gate
      expect(() =>
        sim.insertRow('delivery_landmarks', custA, { id: 'x', name: 'Tampered', is_active: true })
      ).toThrow(/violates row-level security policy/);
      expect(sim.updateRow('delivery_landmarks', custA, sampleLandmarks[0], { fee: 0 })).toBeNull();
      expect(() => sim.deleteRow('delivery_landmarks', custA, sampleLandmarks[0])).toThrow(
        '42501: permission denied for table delivery_landmarks'
      );

      // Authenticated Staff/Admin CAN INSERT and UPDATE delivery_landmarks under existing RLS policies,
      // while DELETE stays revoked at table-privilege level
      expect(
        sim.insertRow('delivery_landmarks', staffAdmin, {
          id: 'lm-new',
          name: 'Faculty of Science Gate',
          is_active: true,
        }).id
      ).toBe('lm-new');
      expect(
        sim.updateRow('delivery_landmarks', staffAdmin, sampleLandmarks[1], {
          fee: 1500,
          is_active: true,
        })?.is_active
      ).toBe(true);
      expect(() => sim.deleteRow('delivery_landmarks', staffAdmin, sampleLandmarks[0])).toThrow(
        '42501: permission denied for table delivery_landmarks'
      );

      // Preserves existing staff/admin RLS policies on delivery_landmarks intact
      const landmarkPolicies = sim.policies.filter((p) => p.table === 'delivery_landmarks');
      expect(landmarkPolicies.some((p) => p.name === 'Staff or Admin insert delivery landmarks')).toBe(true);
      expect(landmarkPolicies.some((p) => p.name === 'Staff or Admin update delivery landmarks')).toBe(true);
    });

    it('grants strictly CRUD on customer_addresses to authenticated, blocks anon, and enforces RLS ownership across Customer A & B', () => {
      const sim = new PostgresSecuritySimulator();
      sim.applySql('20261021000001_initial_schema.sql', initialSql);
      sim.applySql('20261103000001_phase5_4_delivery_and_addresses.sql', phase54Sql);
      sim.applySql('20261218000001_sadr_01_saved_addresses_permissions.sql', sadr01Sql);

      // Anon & PUBLIC cannot touch customer_addresses
      for (const priv of ALL_PRIVILEGES) {
        expect(sim.hasPrivilege('customer_addresses', 'anon', priv)).toBe(false);
        expect(sim.grants.get('customer_addresses')!.PUBLIC.has(priv)).toBe(false);
      }
      expect(() => sim.selectRows('customer_addresses', anonActor, [addressCustA])).toThrow(
        '42501: permission denied for table customer_addresses'
      );

      // Authenticated has SELECT/INSERT/UPDATE/DELETE, never TRUNCATE/REFERENCES/TRIGGER
      for (const priv of ['SELECT', 'INSERT', 'UPDATE', 'DELETE'] as const) {
        expect(sim.hasPrivilege('customer_addresses', 'authenticated', priv)).toBe(true);
      }
      for (const priv of ['TRUNCATE', 'REFERENCES', 'TRIGGER'] as const) {
        expect(sim.hasPrivilege('customer_addresses', 'authenticated', priv)).toBe(false);
      }

      // Customer A can SELECT only Customer A rows (Customer B hidden by RLS)
      expect(
        sim.selectRows('customer_addresses', custA, [addressCustA, addressCustB]).map((r) => r.id)
      ).toEqual(['addr-a1']);

      // Customer A can INSERT own address, CANNOT insert with Customer B's customer_id
      expect(
        sim.insertRow('customer_addresses', custA, {
          id: 'addr-a2',
          customer_id: 'cust-a-uuid',
          landmark_id: 'lm-1',
        }).id
      ).toBe('addr-a2');
      expect(() =>
        sim.insertRow('customer_addresses', custA, {
          id: 'addr-spoof',
          customer_id: 'cust-b-uuid',
          landmark_id: 'lm-1',
        })
      ).toThrow(/violates row-level security policy/);

      // Customer A can UPDATE own address, CANNOT update Customer B's row or reassign ownership to B (WITH CHECK)
      expect(
        sim.updateRow('customer_addresses', custA, addressCustA, {
          detailed_address: 'King Jaja Hall, Room 99',
        })?.detailed_address
      ).toBe('King Jaja Hall, Room 99');
      expect(
        sim.updateRow('customer_addresses', custA, addressCustB, { detailed_address: 'Hacked' })
      ).toBeNull();
      expect(() =>
        sim.updateRow('customer_addresses', custA, addressCustA, { customer_id: 'cust-b-uuid' })
      ).toThrow(/violates row-level security policy/);

      // Customer A can DELETE own address, CANNOT delete Customer B's address
      expect(sim.deleteRow('customer_addresses', custA, addressCustA)).toBe(true);
      expect(sim.deleteRow('customer_addresses', custA, addressCustB)).toBe(false);

      // Reciprocal check: Customer B can read/delete own address, CANNOT read/delete Customer A's address
      expect(
        sim.selectRows('customer_addresses', custB, [addressCustA, addressCustB]).map((r) => r.id)
      ).toEqual(['addr-b1']);
      expect(sim.deleteRow('customer_addresses', custB, addressCustA)).toBe(false);
      expect(sim.deleteRow('customer_addresses', custB, addressCustB)).toBe(true);
    });

    it('keeps migration strictly scoped without blanket ALTER DEFAULT PRIVILEGES or unrelated table grants', () => {
      const simPre = new PostgresSecuritySimulator();
      simPre.applySql('20261021000001_initial_schema.sql', initialSql);
      simPre.applySql('20261103000001_phase5_4_delivery_and_addresses.sql', phase54Sql);

      const simPost = new PostgresSecuritySimulator();
      simPost.applySql('20261021000001_initial_schema.sql', initialSql);
      simPost.applySql('20261103000001_phase5_4_delivery_and_addresses.sql', phase54Sql);
      simPost.applySql('20261218000001_sadr_01_saved_addresses_permissions.sql', sadr01Sql);

      const executableSadr01Sql = sadr01Sql
        .split('\n')
        .map((line: string) => line.replace(/--.*$/, ''))
        .join('\n');
      expect(executableSadr01Sql).not.toMatch(/ALTER\s+DEFAULT\s+PRIVILEGES/i);
      expect(executableSadr01Sql).not.toMatch(/USING\s*\(\s*TRUE\s*\)/i);

      for (const unrelated of ['categories', 'products', 'orders', 'profiles', 'audit_logs']) {
        for (const role of ['anon', 'authenticated'] as const) {
          expect([...simPost.grants.get(unrelated)![role]]).toEqual([
            ...simPre.grants.get(unrelated)![role],
          ]);
        }
      }
    });
  });

  describe('2. CustomerService Unset-Default & Error Propagation', () => {
    beforeEach(() => {
      jest.clearAllMocks();
    });

    it('surfaces getAddresses permission failures cleanly', async () => {
      const mockOrder2 = jest.fn().mockResolvedValueOnce({
        data: null,
        error: { message: 'permission denied for table customer_addresses' },
      });
      const mockOrder1 = jest.fn().mockReturnValue({ order: mockOrder2 });
      const mockEq = jest.fn().mockReturnValue({ order: mockOrder1 });
      const mockSelect = jest.fn().mockReturnValue({ eq: mockEq });
      (supabase.from as jest.Mock).mockReturnValue({ select: mockSelect });

      const res = await customerService.getAddresses('cust-a-uuid');
      expect(res.success).toBe(false);
      expect(res.addresses).toEqual([]);
      expect(res.error).toContain('permission denied');
    });

    it('aborts and surfaces unset-default UPDATE error in addAddress without inserting a duplicate default', async () => {
      const mockInsert = jest.fn();
      const mockEqUnset = jest
        .fn()
        .mockResolvedValueOnce({ error: { message: 'permission denied for table customer_addresses' } });
      const mockUpdateUnset = jest.fn().mockReturnValue({ eq: mockEqUnset });

      (supabase.from as jest.Mock).mockReturnValue({
        update: mockUpdateUnset,
        insert: mockInsert,
      });

      const res = await customerService.addAddress('cust-a-uuid', {
        landmarkId: PROVISIONAL_LANDMARKS[0].id,
        detailedAddress: 'Room 101',
        contactPhone: '08012345678',
        isDefault: true,
      });

      expect(res.success).toBe(false);
      expect(res.error).toContain('permission denied');
      expect(mockInsert).not.toHaveBeenCalled();
    });

    it('aborts and surfaces unset-default UPDATE error in updateAddress', async () => {
      const mockEqUnset = jest
        .fn()
        .mockResolvedValueOnce({ error: { message: 'Failed clearing previous default' } });
      const mockUpdate = jest.fn().mockReturnValue({ eq: mockEqUnset });
      (supabase.from as jest.Mock).mockReturnValue({ update: mockUpdate });

      const res = await customerService.updateAddress('cust-a-uuid', 'addr-1', {
        isDefault: true,
        detailedAddress: 'New Room',
      });

      expect(res.success).toBe(false);
      expect(res.error).toContain('Failed clearing previous default');
      expect(mockUpdate).toHaveBeenCalledTimes(1);
    });

    it('aborts and surfaces unset-default UPDATE error in setDefaultAddress before setting new default', async () => {
      const mockEqUnset = jest
        .fn()
        .mockResolvedValueOnce({ error: { message: 'permission denied on unset default' } });
      const mockUpdate = jest.fn().mockReturnValue({ eq: mockEqUnset });
      (supabase.from as jest.Mock).mockReturnValue({ update: mockUpdate });

      const res = await customerService.setDefaultAddress('cust-a-uuid', 'addr-2');
      expect(res.success).toBe(false);
      expect(res.error).toContain('permission denied on unset default');
      expect(mockUpdate).toHaveBeenCalledTimes(1);
    });
  });

  describe('3. SavedAddressesModal UI Error Handling, Guest Flow & Pricing Fallback', () => {
    const sampleAddress = {
      id: 'addr-1',
      customerId: 'cust-a-uuid',
      landmarkId: PROVISIONAL_LANDMARKS[0].id,
      title: 'Hostel',
      landmarkName: PROVISIONAL_LANDMARKS[0].name,
      detailedAddress: 'King Jaja Hall, Room 12',
      estateOrHostel: 'King Jaja Hall',
      roomOrPlot: 'Room 12',
      streetAddress: null,
      area: PROVISIONAL_LANDMARKS[0].name,
      contactPhone: '08012345678',
      deliveryNotes: null,
      latitude: null,
      longitude: null,
      isDefault: false,
      createdAt: '2026-12-18T10:00:00Z',
      updatedAt: '2026-12-18T10:00:00Z',
    };

    beforeEach(async () => {
      jest.clearAllMocks();
      await AsyncStorage.clear();
      deliveryPricingEngine.resetConfig();
      jest.spyOn(deliveryPricingEngine, 'initialize').mockResolvedValue(undefined);
      jest.spyOn(deliveryPricingEngine, 'getActiveLandmarks').mockReturnValue(PROVISIONAL_LANDMARKS);
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('surfaces getAddresses failure with Retry instead of discarding the error', async () => {
      const getSpy = jest
        .spyOn(customerService, 'getAddresses')
        .mockResolvedValueOnce({
          success: false,
          addresses: [],
          error: 'permission denied for table customer_addresses',
        })
        .mockResolvedValueOnce({
          success: true,
          addresses: [sampleAddress],
        });

      const mounted = await mountElement(
        React.createElement(SavedAddressesModal, {
          visible: true,
          userId: 'cust-a-uuid',
          onClose: jest.fn(),
        })
      );

      const banner = findByTestId(mounted.container, 'saved-addresses-error-banner');
      expect(banner).not.toBeNull();
      expect(banner!.textContent).toContain('permission denied');
      const retryBtn = findAll(
        banner!,
        (el) => el.tagName === 'rn-touchableopacity' && el.textContent.includes('Retry')
      )[0];
      expect(retryBtn).toBeDefined();
      expect(mounted.container.textContent).not.toContain('No saved addresses yet');

      // Tap Retry -> reloads addresses and clears banner
      await act(async () => {
        await getProps(retryBtn).onPress();
      });

      expect(getSpy).toHaveBeenCalledTimes(2);
      expect(findByTestId(mounted.container, 'saved-addresses-error-banner')).toBeNull();
      expect(mounted.container.textContent).toContain('King Jaja Hall, Room 12');
      mounted.unmount();
    });

    it('surfaces addAddress failure in form banner without closing editor or double-submitting', async () => {
      jest.spyOn(customerService, 'getAddresses').mockResolvedValue({ success: true, addresses: [] });

      let resolveInsert!: (val: any) => void;
      const insertPromise = new Promise((r) => {
        resolveInsert = r;
      });
      const addSpy = jest.spyOn(customerService, 'addAddress').mockReturnValue(insertPromise as any);

      const mounted = await mountElement(
        React.createElement(SavedAddressesModal, {
          visible: true,
          userId: 'cust-a-uuid',
          onClose: jest.fn(),
        })
      );

      // Open add form
      const addBtn = findAll(
        mounted.container,
        (el) => el.tagName === 'rn-touchableopacity' && getProps(el).accessibilityLabel === 'Add new address'
      )[0];
      act(() => {
        getProps(addBtn).onPress();
      });

      // Fill hostel & phone fields
      const inputs = findAll(mounted.container, (el) => el.tagName === 'rn-textinput');
      const hostelInput = inputs.find((i) => /King Jaja Hall/i.test(getProps(i).placeholder || ''));
      const phoneInput = inputs.find((i) => /0812 345 6789/i.test(getProps(i).placeholder || ''));
      expect(hostelInput).toBeDefined();
      expect(phoneInput).toBeDefined();
      act(() => {
        getProps(hostelInput).onChangeText('Moremi Hall');
        getProps(phoneInput).onChangeText('08012345678');
      });

      // Rapid double-tap Save -> only 1 addAddress call
      const saveBtn = findAll(
        mounted.container,
        (el) => el.tagName === 'rn-touchableopacity' && el.textContent.includes('Save Delivery Address')
      )[0];
      act(() => {
        getProps(saveBtn).onPress();
        getProps(saveBtn).onPress();
      });
      expect(addSpy).toHaveBeenCalledTimes(1);

      await act(async () => {
        resolveInsert({ success: false, error: 'permission denied for table customer_addresses' });
        await Promise.resolve();
      });

      // Stays on Add New Address form and displays error banner
      expect(mounted.container.textContent).toContain('Add New Address');
      expect(mounted.container.textContent).toContain('permission denied for table customer_addresses');
      mounted.unmount();
    });

    it('surfaces deleteAddress failure cleanly without wiping address or showing success', async () => {
      jest.spyOn(customerService, 'getAddresses').mockResolvedValue({
        success: true,
        addresses: [sampleAddress],
      });
      jest.spyOn(customerService, 'deleteAddress').mockResolvedValue({
        success: false,
        error: 'permission denied on delete',
      });

      const mounted = await mountElement(
        React.createElement(SavedAddressesModal, {
          visible: true,
          userId: 'cust-a-uuid',
          onClose: jest.fn(),
        })
      );

      const deleteBtn = findAll(
        mounted.container,
        (el) => el.tagName === 'rn-touchableopacity' && el.textContent.includes('Delete')
      )[0];
      act(() => {
        getProps(deleteBtn).onPress();
      });

      expect(mockAlert).toHaveBeenCalledTimes(1);
      const buttons = mockAlert.mock.calls[0][2];
      const confirmDelete = buttons.find((b: any) => b.text === 'Delete');

      await act(async () => {
        await confirmDelete.onPress();
      });

      const banner = findByTestId(mounted.container, 'saved-addresses-error-banner');
      expect(banner).not.toBeNull();
      expect(banner!.textContent).toContain('permission denied on delete');
      expect(mounted.container.textContent).toContain('King Jaja Hall, Room 12');
      mounted.unmount();
    });

    it('surfaces setDefaultAddress failure cleanly when making default fails', async () => {
      jest.spyOn(customerService, 'getAddresses').mockResolvedValue({
        success: true,
        addresses: [sampleAddress],
      });
      jest.spyOn(customerService, 'setDefaultAddress').mockResolvedValue({
        success: false,
        error: 'permission denied while unsetting previous default',
      });

      const mounted = await mountElement(
        React.createElement(SavedAddressesModal, {
          visible: true,
          userId: 'cust-a-uuid',
          onClose: jest.fn(),
        })
      );

      const makeDefaultBtn = findAll(
        mounted.container,
        (el) => el.tagName === 'rn-touchableopacity' && el.textContent.includes('Make Default')
      )[0];
      await act(async () => {
        await getProps(makeDefaultBtn).onPress();
      });

      const banner = findByTestId(mounted.container, 'saved-addresses-error-banner');
      expect(banner).not.toBeNull();
      expect(banner!.textContent).toContain('permission denied while unsetting previous default');
      mounted.unmount();
    });

    it('preserves local AsyncStorage guest addresses without invoking Supabase', async () => {
      const getAddressesSpy = jest.spyOn(customerService, 'getAddresses');
      const addAddressSpy = jest.spyOn(customerService, 'addAddress');

      const mounted = await mountElement(
        React.createElement(SavedAddressesModal, {
          visible: true,
          userId: undefined,
          onClose: jest.fn(),
        })
      );

      expect(getAddressesSpy).not.toHaveBeenCalled();
      expect(mounted.container.textContent).toContain('Guest Addresses: Saved on this device');

      const addBtn = findAll(
        mounted.container,
        (el) => el.tagName === 'rn-touchableopacity' && getProps(el).accessibilityLabel === 'Add new address'
      )[0];
      act(() => {
        getProps(addBtn).onPress();
      });

      const inputs = findAll(mounted.container, (el) => el.tagName === 'rn-textinput');
      const hostelInput = inputs.find((i) => /King Jaja Hall/i.test(getProps(i).placeholder || ''));
      const phoneInput = inputs.find((i) => /0812 345 6789/i.test(getProps(i).placeholder || ''));
      expect(hostelInput).toBeDefined();
      expect(phoneInput).toBeDefined();
      act(() => {
        getProps(hostelInput).onChangeText('Fagunwa Hall');
        getProps(phoneInput).onChangeText('08012345678');
      });

      const saveBtn = findAll(
        mounted.container,
        (el) => el.tagName === 'rn-touchableopacity' && el.textContent.includes('Save Delivery Address')
      )[0];
      await act(async () => {
        await getProps(saveBtn).onPress();
      });

      expect(addAddressSpy).not.toHaveBeenCalled();
      const storedRaw = await AsyncStorage.getItem(GUEST_ADDRESSES_STORAGE_KEY);
      expect(storedRaw).toContain('Fagunwa Hall');
      expect(mounted.container.textContent).toContain('Fagunwa Hall');
      mounted.unmount();
    });

    it('preserves 19-landmark deliveryPricingEngine provisional fallback when DB landmark read errors', async () => {
      jest.restoreAllMocks();
      deliveryPricingEngine.resetConfig();

      (supabase.from as jest.Mock).mockImplementation((table: string) => {
        if (table === 'delivery_config') {
          return {
            select: jest.fn().mockReturnThis(),
            limit: jest.fn().mockReturnThis(),
            maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
          };
        }
        if (table === 'delivery_landmarks') {
          return {
            select: jest.fn().mockReturnThis(),
            order: jest.fn().mockResolvedValue({
              data: null,
              error: { message: 'permission denied for table delivery_landmarks' },
            }),
          };
        }
        return {};
      });

      await deliveryPricingEngine.initialize();
      const active = deliveryPricingEngine.getActiveLandmarks();
      expect(active).toHaveLength(19);
      expect(active[0].name).toBe('Inside School (UNILAG Campus)');
      expect(
        deliveryPricingEngine.calculateQuote({ fulfillmentType: 'delivery', landmarkId: active[0].id }).deliveryFee
      ).toBe(500);
    });
  });

  describe('4. SavedAddressesModal Session-Switch & Stale-Load Hardening', () => {
    function createDeferred<T>() {
      let resolve!: (value: T) => void;
      let reject!: (reason?: unknown) => void;
      const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
      });
      return { promise, resolve, reject };
    }

    const addressA = {
      id: 'addr-a-1',
      customerId: 'cust-a-uuid',
      landmarkId: PROVISIONAL_LANDMARKS[0].id,
      title: 'Account A Hostel',
      landmarkName: PROVISIONAL_LANDMARKS[0].name,
      detailedAddress: 'Moremi Hall, Room 101',
      estateOrHostel: 'Moremi Hall',
      roomOrPlot: 'Room 101',
      streetAddress: null,
      area: PROVISIONAL_LANDMARKS[0].name,
      contactPhone: '08011111111',
      deliveryNotes: null,
      latitude: null,
      longitude: null,
      isDefault: true,
      createdAt: '2026-12-18T10:00:00Z',
      updatedAt: '2026-12-18T10:00:00Z',
    };

    const addressB = {
      id: 'addr-b-1',
      customerId: 'cust-b-uuid',
      landmarkId: PROVISIONAL_LANDMARKS[1].id,
      title: 'Account B Quarters',
      landmarkName: PROVISIONAL_LANDMARKS[1].name,
      detailedAddress: 'New Hall, Block B4',
      estateOrHostel: 'New Hall',
      roomOrPlot: 'Block B4',
      streetAddress: null,
      area: PROVISIONAL_LANDMARKS[1].name,
      contactPhone: '08022222222',
      deliveryNotes: null,
      latitude: null,
      longitude: null,
      isDefault: true,
      createdAt: '2026-12-18T11:00:00Z',
      updatedAt: '2026-12-18T11:00:00Z',
    };

    const guestAddress = {
      id: 'guest-addr-1',
      customerId: 'guest',
      landmarkId: PROVISIONAL_LANDMARKS[2].id,
      title: 'Guest Spot',
      landmarkName: PROVISIONAL_LANDMARKS[2].name,
      detailedAddress: 'Guest Fagunwa Room 7',
      estateOrHostel: 'Fagunwa Hall',
      roomOrPlot: 'Room 7',
      streetAddress: null,
      area: PROVISIONAL_LANDMARKS[2].name,
      contactPhone: '08033333333',
      deliveryNotes: null,
      latitude: null,
      longitude: null,
      isDefault: true,
      createdAt: '2026-12-18T12:00:00Z',
      updatedAt: '2026-12-18T12:00:00Z',
    };

    beforeEach(async () => {
      jest.clearAllMocks();
      await AsyncStorage.clear();
      deliveryPricingEngine.resetConfig();
      jest.spyOn(deliveryPricingEngine, 'initialize').mockResolvedValue(undefined);
      jest.spyOn(deliveryPricingEngine, 'getActiveLandmarks').mockReturnValue(PROVISIONAL_LANDMARKS);
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('ignores delayed Account A response when Account B signs in before Account A resolves', async () => {
      const deferredA = createDeferred<{ success: boolean; addresses: typeof addressA[] }>();
      const deferredB = createDeferred<{ success: boolean; addresses: typeof addressB[] }>();

      jest.spyOn(customerService, 'getAddresses').mockImplementation((uid: string) => {
        if (uid === 'cust-a-uuid') return deferredA.promise;
        if (uid === 'cust-b-uuid') return deferredB.promise;
        return Promise.resolve({ success: true, addresses: [] });
      });

      const mounted = await mountElement(
        React.createElement(SavedAddressesModal, {
          visible: true,
          userId: 'cust-a-uuid',
          onClose: jest.fn(),
        })
      );

      // Switch to Account B while Account A's request is still pending
      await mounted.rerender(
        React.createElement(SavedAddressesModal, {
          visible: true,
          userId: 'cust-b-uuid',
          onClose: jest.fn(),
        })
      );

      // Account B resolves first
      await act(async () => {
        deferredB.resolve({ success: true, addresses: [addressB] });
        for (let i = 0; i < 6; i++) await Promise.resolve();
      });

      expect(mounted.container.textContent).toContain('New Hall, Block B4');
      expect(mounted.container.textContent).not.toContain('Moremi Hall, Room 101');

      // Delayed Account A response arrives last -> must be ignored
      await act(async () => {
        deferredA.resolve({ success: true, addresses: [addressA] });
        for (let i = 0; i < 6; i++) await Promise.resolve();
      });

      expect(mounted.container.textContent).toContain('New Hall, Block B4');
      expect(mounted.container.textContent).not.toContain('Moremi Hall, Room 101');
      mounted.unmount();
    });

    it('clears authenticated Account A addresses immediately when switching to guest mode', async () => {
      jest.spyOn(customerService, 'getAddresses').mockResolvedValue({
        success: true,
        addresses: [addressA],
      });
      const guestStorageDeferred = createDeferred<string | null>();
      jest.spyOn(AsyncStorage, 'getItem').mockImplementation((key: string) => {
        if (key === GUEST_ADDRESSES_STORAGE_KEY) {
          return guestStorageDeferred.promise;
        }
        return Promise.resolve(null);
      });

      const mounted = await mountElement(
        React.createElement(SavedAddressesModal, {
          visible: true,
          userId: 'cust-a-uuid',
          onClose: jest.fn(),
        })
      );
      expect(mounted.container.textContent).toContain('Moremi Hall, Room 101');

      // Switch to guest (userId undefined) while guest storage read is still pending
      await mounted.rerender(
        React.createElement(SavedAddressesModal, {
          visible: true,
          userId: undefined,
          onClose: jest.fn(),
        })
      );

      // Authenticated addresses must be cleared immediately and loading shown
      expect(mounted.container.textContent).not.toContain('Moremi Hall, Room 101');
      expect(mounted.container.textContent).toContain('Loading saved addresses...');

      await act(async () => {
        guestStorageDeferred.resolve(JSON.stringify([guestAddress]));
        for (let i = 0; i < 6; i++) await Promise.resolve();
      });

      expect(mounted.container.textContent).toContain('Guest Fagunwa Room 7');
      expect(mounted.container.textContent).not.toContain('Moremi Hall, Room 101');
      mounted.unmount();
    });

    it('clears guest addresses and loads only Account B addresses when switching Guest -> Account B', async () => {
      await AsyncStorage.setItem(GUEST_ADDRESSES_STORAGE_KEY, JSON.stringify([guestAddress]));
      const deferredB = createDeferred<{ success: boolean; addresses: typeof addressB[] }>();
      jest.spyOn(customerService, 'getAddresses').mockReturnValue(deferredB.promise);

      const mounted = await mountElement(
        React.createElement(SavedAddressesModal, {
          visible: true,
          userId: undefined,
          onClose: jest.fn(),
        })
      );
      expect(mounted.container.textContent).toContain('Guest Fagunwa Room 7');

      await mounted.rerender(
        React.createElement(SavedAddressesModal, {
          visible: true,
          userId: 'cust-b-uuid',
          onClose: jest.fn(),
        })
      );

      // Guest addresses must be cleared immediately while Account B loads
      expect(mounted.container.textContent).not.toContain('Guest Fagunwa Room 7');
      expect(mounted.container.textContent).toContain('Loading saved addresses...');

      await act(async () => {
        deferredB.resolve({ success: true, addresses: [addressB] });
        for (let i = 0; i < 6; i++) await Promise.resolve();
      });

      expect(mounted.container.textContent).toContain('New Hall, Block B4');
      expect(mounted.container.textContent).not.toContain('Guest Fagunwa Room 7');
      mounted.unmount();
    });

    it('handles multiple overlapping requests resolving out of order', async () => {
      const firstReq = createDeferred<{ success: boolean; addresses: typeof addressA[] }>();
      const secondReq = createDeferred<{ success: boolean; addresses: typeof addressA[] }>();
      let callCount = 0;

      jest.spyOn(customerService, 'getAddresses').mockImplementation(() => {
        callCount += 1;
        return callCount === 1 ? firstReq.promise : secondReq.promise;
      });

      const mounted = await mountElement(
        React.createElement(SavedAddressesModal, {
          visible: true,
          userId: 'cust-a-uuid',
          onClose: jest.fn(),
        })
      );

      // Trigger a second overlapping load via modal close/reopen
      await mounted.rerender(
        React.createElement(SavedAddressesModal, {
          visible: false,
          userId: 'cust-a-uuid',
          onClose: jest.fn(),
        })
      );
      await mounted.rerender(
        React.createElement(SavedAddressesModal, {
          visible: true,
          userId: 'cust-a-uuid',
          onClose: jest.fn(),
        })
      );

      const fresherAddress = { ...addressA, id: 'addr-a-fresh', detailedAddress: 'Fresh Updated Address' };

      // Second (newer) request resolves first
      await act(async () => {
        secondReq.resolve({ success: true, addresses: [fresherAddress] });
        for (let i = 0; i < 6; i++) await Promise.resolve();
      });
      expect(mounted.container.textContent).toContain('Fresh Updated Address');

      // First (stale) request resolves last with older list -> must not overwrite
      await act(async () => {
        firstReq.resolve({ success: true, addresses: [addressA] });
        for (let i = 0; i < 6; i++) await Promise.resolve();
      });
      expect(mounted.container.textContent).toContain('Fresh Updated Address');
      expect(mounted.container.textContent).not.toContain('Moremi Hall, Room 101');
      mounted.unmount();
    });

    it('invalidates pending requests on component unmount', async () => {
      const deferredA = createDeferred<{ success: boolean; addresses: typeof addressA[] }>();
      jest.spyOn(customerService, 'getAddresses').mockReturnValue(deferredA.promise);
      const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

      const mounted = await mountElement(
        React.createElement(SavedAddressesModal, {
          visible: true,
          userId: 'cust-a-uuid',
          onClose: jest.fn(),
        })
      );

      mounted.unmount();

      // Resolve after unmount -> must not attempt state updates
      await act(async () => {
        deferredA.resolve({ success: true, addresses: [addressA] });
        for (let i = 0; i < 6; i++) await Promise.resolve();
      });

      expect(consoleErrorSpy).not.toHaveBeenCalled();
    });

    it('prevents stale requests from overwriting current loading or error state', async () => {
      const deferredA = createDeferred<{ success: boolean; addresses: typeof addressA[]; error?: string }>();
      const deferredB = createDeferred<{ success: boolean; addresses: typeof addressB[]; error?: string }>();

      jest.spyOn(customerService, 'getAddresses').mockImplementation((uid: string) => {
        if (uid === 'cust-a-uuid') return deferredA.promise;
        if (uid === 'cust-b-uuid') return deferredB.promise;
        return Promise.resolve({ success: true, addresses: [] });
      });

      const mounted = await mountElement(
        React.createElement(SavedAddressesModal, {
          visible: true,
          userId: 'cust-a-uuid',
          onClose: jest.fn(),
        })
      );

      // Switch to Account B while Account A is still loading
      await mounted.rerender(
        React.createElement(SavedAddressesModal, {
          visible: true,
          userId: 'cust-b-uuid',
          onClose: jest.fn(),
        })
      );
      expect(mounted.container.textContent).toContain('Loading saved addresses...');

      // Stale Account A fails -> must NOT clear Account B's loading state or show Account A's error
      await act(async () => {
        deferredA.resolve({ success: false, addresses: [], error: 'Stale Account A error' });
        for (let i = 0; i < 6; i++) await Promise.resolve();
      });
      expect(mounted.container.textContent).toContain('Loading saved addresses...');
      expect(findByTestId(mounted.container, 'saved-addresses-error-banner')).toBeNull();

      // Account B fails with its own error -> banner shows Account B's error
      await act(async () => {
        deferredB.resolve({ success: false, addresses: [], error: 'Account B load failed' });
        for (let i = 0; i < 6; i++) await Promise.resolve();
      });
      const banner = findByTestId(mounted.container, 'saved-addresses-error-banner');
      expect(banner).not.toBeNull();
      expect(banner!.textContent).toContain('Account B load failed');
      mounted.unmount();
    });
  });
});
