/**
 * Customer Password Recovery Deep-Link & Session Hydration (Phase 4.2.7)
 *
 * Designed specifically for AY Pizza's configured Supabase Auth client (`flowType: 'implicit'`
 * default in `@supabase/auth-js` with `detectSessionInUrl: false` for React Native).
 *
 * Security Invariants:
 * 1. Validates strict `aypizza://reset-password` routing and `type === 'recovery'` before hydrating.
 * 2. Uses `supabase.auth.setSession({ access_token, refresh_token })` exclusively for implicit
 *    recovery tokens; rejects mismatched PKCE `?code=` payloads rather than mixing flows.
 * 3. Deduplicates repeated URLs / initialURL + listener overlaps via in-memory seen keys & lock.
 * 4. Enforces an active recovery session flag + live Supabase session before `updateUser`.
 * 5. Never logs or persists passwords, access tokens, or refresh tokens in plaintext.
 */

import { supabase } from '../../config/supabase';

export const PASSWORD_RESET_HOST = 'reset-password';
export const MIN_CUSTOMER_PASSWORD_LENGTH = 6;

export type ParsedPasswordRecoveryUrl =
  | {
      matched: false;
      reason: 'EMPTY' | 'INVALID_SCHEME' | 'UNRELATED_ROUTE' | 'MALFORMED_URL';
    }
  | {
      matched: true;
      status: 'TOKEN_RECOVERY';
      accessToken: string;
      refreshToken: string;
      dedupeKey: string;
    }
  | {
      matched: true;
      status: 'ERROR' | 'INVALID' | 'UNSUPPORTED_PKCE';
      errorCode?: string;
      errorMessage: string;
      dedupeKey: string;
    };

export interface PasswordRecoveryCompletionResult {
  matched: boolean;
  success: boolean;
  isRecoverySession: boolean;
  isTemporaryRecoverySession: boolean;
  duplicate?: boolean;
  error?: string;
}

export interface PasswordPolicyValidation {
  valid: boolean;
  error?: string;
}

function collectUrlParams(parsed: URL): URLSearchParams {
  const combined = new URLSearchParams();
  parsed.searchParams.forEach((value, key) => {
    combined.set(key, value);
  });

  const rawHash = (parsed.hash || '').replace(/^#/, '');
  if (rawHash) {
    const hashParams = new URLSearchParams(rawHash);
    hashParams.forEach((value, key) => {
      combined.set(key, value);
    });
  }

  return combined;
}

function mapRecoveryErrorMessage(errorCode?: string | null, rawDesc?: string | null): string {
  const code = (errorCode || '').toLowerCase();
  const desc = (rawDesc || '').toLowerCase();

  if (
    code.includes('expired') ||
    code.includes('otp_expired') ||
    desc.includes('expired') ||
    desc.includes('invalid') ||
    desc.includes('already') ||
    desc.includes('used')
  ) {
    return 'This password recovery link is invalid, expired, or has already been used. Please request a new recovery email.';
  }

  return 'Could not validate the password recovery link. Please request a new recovery email.';
}

function computeOpaqueDedupeKey(raw: string): string {
  // Lightweight non-reversible digest so raw JWTs/tokens never appear in memory keys or diagnostics
  let hash = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `reset_${raw.length}_${(hash >>> 0).toString(16)}`;
}

/**
 * Validates and parses an incoming `aypizza://reset-password` URL under Supabase implicit flow.
 */
export function parsePasswordRecoveryUrl(rawUrl?: string | null): ParsedPasswordRecoveryUrl {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { matched: false, reason: 'EMPTY' };
  }

  const trimmed = rawUrl.trim();
  if (!trimmed || /\s/.test(trimmed)) {
    return { matched: false, reason: 'MALFORMED_URL' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { matched: false, reason: 'MALFORMED_URL' };
  }

  if (parsed.protocol.toLowerCase() !== 'aypizza:') {
    return { matched: false, reason: 'INVALID_SCHEME' };
  }

  const normalizedHost = (parsed.hostname || '').toLowerCase();
  const normalizedPath = (parsed.pathname || '').replace(/^\/+|\/+$/g, '').toLowerCase();
  const isResetRoute =
    (normalizedHost === PASSWORD_RESET_HOST && (normalizedPath === '' || normalizedPath === '/')) ||
    (normalizedHost === '' && normalizedPath === PASSWORD_RESET_HOST);

  if (!isResetRoute) {
    return { matched: false, reason: 'UNRELATED_ROUTE' };
  }

  const params = collectUrlParams(parsed);
  const dedupeKey = computeOpaqueDedupeKey(trimmed);

  const errorParam = params.get('error');
  const errorCode = params.get('error_code');
  const errorDescription = params.get('error_description');
  if (errorParam || errorCode || errorDescription) {
    return {
      matched: true,
      status: 'ERROR',
      errorCode: errorCode || errorParam || undefined,
      errorMessage: mapRecoveryErrorMessage(errorCode || errorParam, errorDescription),
      dedupeKey,
    };
  }

  const authCode = params.get('code')?.trim();
  const accessToken = params.get('access_token')?.trim();
  const refreshToken = params.get('refresh_token')?.trim();
  const linkType = (params.get('type') || '').trim().toLowerCase();

  if (authCode && (!accessToken || !refreshToken)) {
    return {
      matched: true,
      status: 'UNSUPPORTED_PKCE',
      errorMessage:
        'This recovery link uses an unsupported PKCE code for the current client configuration. Please request a fresh password reset email.',
      dedupeKey,
    };
  }

  if (linkType !== 'recovery' || !accessToken || !refreshToken) {
    return {
      matched: true,
      status: 'INVALID',
      errorMessage: 'Invalid or incomplete password recovery link. Please request a new reset email.',
      dedupeKey,
    };
  }

  return {
    matched: true,
    status: 'TOKEN_RECOVERY',
    accessToken,
    refreshToken,
    dedupeKey,
  };
}

export interface PasswordRecoveryDeduplicator {
  tryAcquire: (dedupeKey: string) => boolean;
  release: () => void;
  forget?: (dedupeKey: string) => void;
  reset: () => void;
}

export function createPasswordRecoveryDeduplicator(): PasswordRecoveryDeduplicator {
  const seenKeys = new Set<string>();
  let inFlight = false;

  return {
    tryAcquire(dedupeKey: string): boolean {
      if (inFlight || seenKeys.has(dedupeKey)) {
        return false;
      }
      inFlight = true;
      seenKeys.add(dedupeKey);
      return true;
    },
    release(): void {
      inFlight = false;
    },
    forget(dedupeKey: string): void {
      seenKeys.delete(dedupeKey);
    },
    reset(): void {
      seenKeys.clear();
      inFlight = false;
    },
  };
}

function isRetryableRecoveryNetworkError(error: any): boolean {
  if (!error) return false;
  const name = String(error?.name || '').toLowerCase();
  const message = String(error?.message || '').toLowerCase();
  const status = typeof error?.status === 'number' ? error.status : undefined;

  if (name.includes('retryable') || name.includes('fetch')) {
    return true;
  }
  if (status === 0 || (status !== undefined && status >= 500)) {
    return true;
  }
  return (
    message.includes('network') ||
    message.includes('fetch failed') ||
    message.includes('failed to fetch') ||
    message.includes('timeout') ||
    message.includes('timed out') ||
    message.includes('offline') ||
    message.includes('econn')
  );
}

/**
 * Checks directly with Supabase Auth whether an active session already exists
 * independently of CustomerProfile UI loading state (P427).
 */
export async function hasActiveCustomerAuthSession(): Promise<boolean> {
  try {
    const res = await supabase.auth.getSession();
    return Boolean(res?.data?.session);
  } catch {
    return false;
  }
}

/**
 * Hydrates a Supabase recovery session from an implicit `aypizza://reset-password` URL
 * using `supabase.auth.setSession`. Captures pre-recovery auth state before replacing the session.
 */
export async function completePasswordRecoveryFromUrl(
  rawUrl?: string | null,
  deduplicator?: PasswordRecoveryDeduplicator,
  options?: { hadPreExistingSession?: boolean }
): Promise<PasswordRecoveryCompletionResult> {
  const parsed = parsePasswordRecoveryUrl(rawUrl);
  if (!parsed.matched) {
    return {
      matched: false,
      success: false,
      isRecoverySession: false,
      isTemporaryRecoverySession: false,
    };
  }

  if (deduplicator && !deduplicator.tryAcquire(parsed.dedupeKey)) {
    return {
      matched: true,
      success: false,
      isRecoverySession: false,
      isTemporaryRecoverySession: false,
      duplicate: true,
    };
  }

  try {
    if (parsed.status !== 'TOKEN_RECOVERY') {
      return {
        matched: true,
        success: false,
        isRecoverySession: false,
        isTemporaryRecoverySession: false,
        error: parsed.errorMessage,
      };
    }

    // Capture pre-recovery session state strictly BEFORE setSession replaces/hydrates it
    let hadPreExistingSession = Boolean(options?.hadPreExistingSession);
    if (!hadPreExistingSession) {
      hadPreExistingSession = await hasActiveCustomerAuthSession();
    }

    const { data, error } = await supabase.auth.setSession({
      access_token: parsed.accessToken,
      refresh_token: parsed.refreshToken,
    });

    if (error || !data?.session) {
      if (error && isRetryableRecoveryNetworkError(error)) {
        deduplicator?.forget?.(parsed.dedupeKey);
        return {
          matched: true,
          success: false,
          isRecoverySession: false,
          isTemporaryRecoverySession: false,
          error: 'Network error while verifying recovery link. Please try again shortly.',
        };
      }
      return {
        matched: true,
        success: false,
        isRecoverySession: false,
        isTemporaryRecoverySession: false,
        error: mapRecoveryErrorMessage(undefined, error?.message || 'Session expired or invalid'),
      };
    }

    return {
      matched: true,
      success: true,
      isRecoverySession: true,
      isTemporaryRecoverySession: !hadPreExistingSession,
    };
  } catch {
    // Transient network/transport exception: release key so the user can retry once connectivity returns
    deduplicator?.forget?.(parsed.dedupeKey);
    return {
      matched: true,
      success: false,
      isRecoverySession: false,
      isTemporaryRecoverySession: false,
      error: 'Network error while verifying recovery link. Please try again shortly.',
    };
  } finally {
    deduplicator?.release();
  }
}

/**
 * Enforces AY Pizza's customer password policy (`>= 6` characters) and confirmation match.
 */
export function validateRecoveryPassword(
  newPassword: string,
  confirmPassword: string
): PasswordPolicyValidation {
  if (!newPassword || newPassword.length < MIN_CUSTOMER_PASSWORD_LENGTH) {
    return {
      valid: false,
      error: `Password must be at least ${MIN_CUSTOMER_PASSWORD_LENGTH} characters.`,
    };
  }
  if (newPassword !== confirmPassword) {
    return {
      valid: false,
      error: 'Passwords do not match.',
    };
  }
  return { valid: true };
}

/**
 * Updates the customer's password strictly when a verified recovery session is active.
 */
export async function updateCustomerPassword(params: {
  newPassword: string;
  confirmPassword: string;
  hasRecoverySession: boolean;
}): Promise<{ success: boolean; error?: string }> {
  if (!params.hasRecoverySession) {
    return {
      success: false,
      error: 'No active password recovery session. Please open a valid reset link from your email.',
    };
  }

  const policy = validateRecoveryPassword(params.newPassword, params.confirmPassword);
  if (!policy.valid) {
    return {
      success: false,
      error: policy.error,
    };
  }

  try {
    const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
    if (sessionErr || !sessionData?.session) {
      return {
        success: false,
        error: 'Your password recovery session has expired. Please request a new reset email.',
      };
    }

    const { error: updateErr } = await supabase.auth.updateUser({
      password: params.newPassword,
    });

    if (updateErr) {
      return {
        success: false,
        error: updateErr.message || 'Could not update your password. Please try again.',
      };
    }

    return { success: true };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Network error while updating password.',
    };
  }
}

/**
 * Safely abandons a temporary password recovery session when the customer
 * dismisses or leaves recovery before setting a new password.
 * Never signs out unrelated normal authenticated sessions.
 */
export async function abandonTemporaryRecoverySession(
  isTemporaryRecoverySession: boolean
): Promise<{ signedOut: boolean; error?: string }> {
  if (!isTemporaryRecoverySession) {
    return { signedOut: false };
  }

  try {
    const { error } = await supabase.auth.signOut();
    if (error) {
      return {
        signedOut: false,
        error: error.message || 'Could not clear temporary recovery session.',
      };
    }
    return { signedOut: true };
  } catch (err: any) {
    return {
      signedOut: false,
      error: err?.message || 'Error clearing temporary recovery session.',
    };
  }
}

/**
 * Subscribes strictly to Supabase's `PASSWORD_RECOVERY` and `SIGNED_OUT` auth events
 * without colliding with normal `SIGNED_IN` flows, while optionally tracking raw session presence.
 */
export function subscribePasswordRecovery(callbacks: {
  onRecoveryEvent: () => void;
  onSignedOut?: () => void;
  onSessionStateChange?: (hasSession: boolean) => void;
}): { unsubscribe: () => void } {
  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') {
      callbacks.onRecoveryEvent();
      callbacks.onSessionStateChange?.(Boolean(session));
    } else if (event === 'SIGNED_OUT') {
      callbacks.onSignedOut?.();
      callbacks.onSessionStateChange?.(false);
    } else if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'INITIAL_SESSION') {
      callbacks.onSessionStateChange?.(Boolean(session));
    }
  });

  return {
    unsubscribe: () => data?.subscription?.unsubscribe?.(),
  };
}

export interface RecoveryUrlFlowResolution {
  action: 'IGNORE' | 'OPEN_RECOVERY_FORM' | 'OPEN_RECOVERY_ERROR';
  hasRecoverySession: boolean;
  isTemporaryRecoverySession: boolean;
  error: string | null;
}

export interface PasswordRecoveryFlowCoordinator {
  resolveIncomingRecoveryUrlOutcome: (
    result: PasswordRecoveryCompletionResult
  ) => RecoveryUrlFlowResolution;
  shouldProcessAuthRecoveryEvent: (isRecoveryModalAlreadyActive: boolean) => {
    accept: boolean;
    shouldRemountModal: boolean;
  };
  markRecoveryCompleted: () => void;
  markRecoveryAbandoned: () => void;
  markSignedOut: () => void;
  resetForNewRecoveryRequest: () => void;
  getState: () => {
    hasActiveRecoverySession: boolean;
    isTemporaryRecoverySession: boolean;
    isWithinCompletionCooldown: boolean;
  };
}

/**
 * Coordinates recovery state transitions across deep links, auth events, and modal completion
 * so a confirmed password update or active recovery session cannot be overwritten by
 * delayed or duplicate invalid-link events.
 */
export function createPasswordRecoveryFlowCoordinator(options?: {
  completionGraceMs?: number;
  now?: () => number;
}): PasswordRecoveryFlowCoordinator {
  const completionGraceMs = options?.completionGraceMs ?? 30000;
  const now = options?.now ?? (() => Date.now());

  let hasActiveRecoverySession = false;
  let isTemporaryRecoverySession = false;
  let completedAt: number | null = null;

  const isWithinCompletionCooldown = (): boolean => {
    if (completedAt === null) return false;
    return now() - completedAt < completionGraceMs;
  };

  return {
    resolveIncomingRecoveryUrlOutcome(
      result: PasswordRecoveryCompletionResult
    ): RecoveryUrlFlowResolution {
      if (!result.matched || result.duplicate) {
        return {
          action: 'IGNORE',
          hasRecoverySession: hasActiveRecoverySession,
          isTemporaryRecoverySession,
          error: null,
        };
      }

      if (result.success && result.isRecoverySession) {
        completedAt = null;
        hasActiveRecoverySession = true;
        isTemporaryRecoverySession = result.isTemporaryRecoverySession;
        return {
          action: 'OPEN_RECOVERY_FORM',
          hasRecoverySession: true,
          isTemporaryRecoverySession,
          error: null,
        };
      }

      // Preserve an active verified recovery session or a freshly completed password update
      // against delayed/obsolete invalid-link deliveries (e.g., OS intent replay or consumed token).
      if (hasActiveRecoverySession || isWithinCompletionCooldown()) {
        return {
          action: 'IGNORE',
          hasRecoverySession: hasActiveRecoverySession,
          isTemporaryRecoverySession,
          error: null,
        };
      }

      hasActiveRecoverySession = false;
      isTemporaryRecoverySession = false;
      return {
        action: 'OPEN_RECOVERY_ERROR',
        hasRecoverySession: false,
        isTemporaryRecoverySession: false,
        error: result.error || null,
      };
    },

    shouldProcessAuthRecoveryEvent(isRecoveryModalAlreadyActive: boolean) {
      if (isWithinCompletionCooldown()) {
        return { accept: false, shouldRemountModal: false };
      }
      hasActiveRecoverySession = true;
      return {
        accept: true,
        shouldRemountModal: !isRecoveryModalAlreadyActive,
      };
    },

    markRecoveryCompleted(): void {
      hasActiveRecoverySession = false;
      isTemporaryRecoverySession = false;
      completedAt = now();
    },

    markRecoveryAbandoned(): void {
      hasActiveRecoverySession = false;
      isTemporaryRecoverySession = false;
      completedAt = null;
    },

    markSignedOut(): void {
      hasActiveRecoverySession = false;
      isTemporaryRecoverySession = false;
      completedAt = null;
    },

    resetForNewRecoveryRequest(): void {
      completedAt = null;
    },

    getState() {
      return {
        hasActiveRecoverySession,
        isTemporaryRecoverySession,
        isWithinCompletionCooldown: isWithinCompletionCooldown(),
      };
    },
  };
}
