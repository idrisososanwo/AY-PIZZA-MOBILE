/**
 * AY PIZZA — PHASE 4.2.7 TEST SUITE
 * Customer Password Recovery (`aypizza://reset-password`, implicit `setSession`, `updateUser`)
 */

import {
  parsePasswordRecoveryUrl,
  createPasswordRecoveryDeduplicator,
  createPasswordRecoveryFlowCoordinator,
  completePasswordRecoveryFromUrl,
  validateRecoveryPassword,
  updateCustomerPassword,
  hasActiveCustomerAuthSession,
  abandonTemporaryRecoverySession,
  subscribePasswordRecovery,
  signInCustomer,
} from '../domains/auth/auth-service';
import { supabase } from '../config/supabase';

/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require('fs');
const path = require('path');
declare const __dirname: string;

jest.mock('../config/supabase', () => {
  const mockAuth = {
    setSession: jest.fn(),
    exchangeCodeForSession: jest.fn(),
    getSession: jest.fn(),
    updateUser: jest.fn(),
    signInWithPassword: jest.fn(),
    resetPasswordForEmail: jest.fn(),
    onAuthStateChange: jest.fn(),
    getUser: jest.fn(),
    signOut: jest.fn(),
  };
  return {
    supabase: {
      auth: mockAuth,
      from: jest.fn(() => ({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        single: jest.fn().mockResolvedValue({ data: null, error: null }),
      })),
    },
  };
});

describe('Phase 4.2.7 — Complete Customer Password Recovery', () => {
  const appSource = fs.readFileSync(path.resolve(__dirname, '../../App.tsx'), 'utf-8');
  const supabaseConfigSource = fs.readFileSync(
    path.resolve(__dirname, '../config/supabase.ts'),
    'utf-8'
  );

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('1. Flow Verification & Recovery URL Parsing (Implicit Token Flow)', () => {
    it('confirms supabase.ts uses default implicit flow (no PKCE override) with detectSessionInUrl: false', () => {
      expect(supabaseConfigSource).toContain('detectSessionInUrl: false');
      expect(supabaseConfigSource).not.toContain("flowType: 'pkce'");
    });

    it('parses valid implicit recovery fragment with access_token, refresh_token, and type=recovery', () => {
      const parsed = parsePasswordRecoveryUrl(
        'aypizza://reset-password#access_token=jwt_access_123&refresh_token=ref_tok_456&type=recovery'
      );
      expect(parsed.matched).toBe(true);
      if (parsed.matched && parsed.status === 'TOKEN_RECOVERY') {
        expect(parsed.accessToken).toBe('jwt_access_123');
        expect(parsed.refreshToken).toBe('ref_tok_456');
        expect(parsed.dedupeKey).not.toContain('jwt_access_123');
      } else {
        throw new Error('Expected TOKEN_RECOVERY parse result');
      }
    });

    it('rejects unrelated routes, malformed links, and missing/wrong-type tokens', () => {
      expect(parsePasswordRecoveryUrl('aypizza://payment-callback?reference=123')).toEqual({
        matched: false,
        reason: 'UNRELATED_ROUTE',
      });
      expect(parsePasswordRecoveryUrl('https://aypizza.ng/reset-password')).toEqual({
        matched: false,
        reason: 'INVALID_SCHEME',
      });
      expect(parsePasswordRecoveryUrl('not a valid url')).toEqual({
        matched: false,
        reason: 'MALFORMED_URL',
      });

      const wrongType = parsePasswordRecoveryUrl(
        'aypizza://reset-password#access_token=jwt&refresh_token=ref&type=signup'
      );
      expect(wrongType.matched).toBe(true);
      if (wrongType.matched) {
        expect(wrongType.status).toBe('INVALID');
      }

      const pkcePayload = parsePasswordRecoveryUrl('aypizza://reset-password?code=pkce_code_999');
      expect(pkcePayload.matched).toBe(true);
      if (pkcePayload.matched) {
        expect(pkcePayload.status).toBe('UNSUPPORTED_PKCE');
      }
    });

    it('detects expired or already-used error parameters cleanly', () => {
      const expired = parsePasswordRecoveryUrl(
        'aypizza://reset-password#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired'
      );
      expect(expired.matched).toBe(true);
      if (expired.matched) {
        expect(expired.status).toBe('ERROR');
        if (expired.status === 'ERROR') {
          expect(expired.errorMessage.toLowerCase()).toContain('expired');
        }
      }
    });
  });

  describe('2. Session Hydration, Deduplication & Event Handling', () => {
    it('hydrates recovery session via supabase.auth.setSession (never calls exchangeCodeForSession)', async () => {
      const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
      (supabase.auth.setSession as jest.Mock).mockResolvedValueOnce({
        data: { session: { access_token: 'jwt_access_123', user: { id: 'cust-1' } } },
        error: null,
      });

      const res = await completePasswordRecoveryFromUrl(
        'aypizza://reset-password#access_token=jwt_access_123&refresh_token=ref_tok_456&type=recovery',
        createPasswordRecoveryDeduplicator()
      );

      expect(res.matched).toBe(true);
      expect(res.success).toBe(true);
      expect(res.isRecoverySession).toBe(true);
      expect(supabase.auth.setSession).toHaveBeenCalledWith({
        access_token: 'jwt_access_123',
        refresh_token: 'ref_tok_456',
      });
      expect((supabase.auth as any).exchangeCodeForSession).not.toHaveBeenCalled();

      // Ensure sensitive tokens were never logged
      const logged = [...logSpy.mock.calls.flat(), ...warnSpy.mock.calls.flat()].join(' ');
      expect(logged).not.toContain('jwt_access_123');
      expect(logged).not.toContain('ref_tok_456');
      logSpy.mockRestore();
      warnSpy.mockRestore();
    });

    it('deduplicates repeated/reused recovery links so setSession runs only once', async () => {
      (supabase.auth.setSession as jest.Mock).mockResolvedValueOnce({
        data: { session: { access_token: 'jwt_once', user: { id: 'cust-1' } } },
        error: null,
      });

      const deduplicator = createPasswordRecoveryDeduplicator();
      const url = 'aypizza://reset-password#access_token=jwt_once&refresh_token=ref_once&type=recovery';

      const first = await completePasswordRecoveryFromUrl(url, deduplicator);
      const second = await completePasswordRecoveryFromUrl(url, deduplicator);

      expect(first.success).toBe(true);
      expect(second.matched).toBe(true);
      expect(second.duplicate).toBe(true);
      expect(second.isRecoverySession).toBe(false);
      expect(supabase.auth.setSession).toHaveBeenCalledTimes(1);
    });

    it('fails closed when setSession rejects an expired or already-used token', async () => {
      (supabase.auth.setSession as jest.Mock).mockResolvedValueOnce({
        data: { session: null },
        error: { message: 'Invalid Refresh Token: Already Used' },
      });

      const res = await completePasswordRecoveryFromUrl(
        'aypizza://reset-password#access_token=jwt_old&refresh_token=ref_used&type=recovery',
        createPasswordRecoveryDeduplicator()
      );

      expect(res.matched).toBe(true);
      expect(res.success).toBe(false);
      expect(res.isRecoverySession).toBe(false);
      expect(res.error?.toLowerCase()).toContain('expired');
    });

    it('subscribePasswordRecovery reacts only to PASSWORD_RECOVERY / SIGNED_OUT and ignores normal SIGNED_IN', () => {
      let capturedCallback: ((event: string) => void) | undefined;
      const mockUnsub = jest.fn();
      (supabase.auth.onAuthStateChange as jest.Mock).mockImplementationOnce((cb) => {
        capturedCallback = cb;
        return { data: { subscription: { unsubscribe: mockUnsub } } };
      });

      const onRecoveryEvent = jest.fn();
      const onSignedOut = jest.fn();
      const sub = subscribePasswordRecovery({ onRecoveryEvent, onSignedOut });

      expect(capturedCallback).toBeDefined();
      capturedCallback!('SIGNED_IN');
      expect(onRecoveryEvent).not.toHaveBeenCalled();
      expect(onSignedOut).not.toHaveBeenCalled();

      capturedCallback!('PASSWORD_RECOVERY');
      expect(onRecoveryEvent).toHaveBeenCalledTimes(1);

      capturedCallback!('SIGNED_OUT');
      expect(onSignedOut).toHaveBeenCalledTimes(1);

      sub.unsubscribe();
      expect(mockUnsub).toHaveBeenCalledTimes(1);
    });
  });

  describe('3. Password Validation, Update Security & Normal Login Isolation', () => {
    it('enforces password policy (>= 6 characters) and confirmation matching', () => {
      expect(validateRecoveryPassword('12345', '12345')).toEqual({
        valid: false,
        error: 'Password must be at least 6 characters.',
      });
      expect(validateRecoveryPassword('secret12', 'secret99')).toEqual({
        valid: false,
        error: 'Passwords do not match.',
      });
      expect(validateRecoveryPassword('secret123', 'secret123')).toEqual({ valid: true });
    });

    it('rejects password update without an active recovery session or live Supabase session', async () => {
      const noFlag = await updateCustomerPassword({
        newPassword: 'newpassword1',
        confirmPassword: 'newpassword1',
        hasRecoverySession: false,
      });
      expect(noFlag.success).toBe(false);
      expect(supabase.auth.updateUser).not.toHaveBeenCalled();

      (supabase.auth.getSession as jest.Mock).mockResolvedValueOnce({
        data: { session: null },
        error: null,
      });
      const noLiveSession = await updateCustomerPassword({
        newPassword: 'newpassword1',
        confirmPassword: 'newpassword1',
        hasRecoverySession: true,
      });
      expect(noLiveSession.success).toBe(false);
      expect(supabase.auth.updateUser).not.toHaveBeenCalled();
    });

    it('updates password via supabase.auth.updateUser without logging plaintext password', async () => {
      const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

      (supabase.auth.getSession as jest.Mock).mockResolvedValueOnce({
        data: { session: { access_token: 'rec_tok', user: { id: 'cust-1' } } },
        error: null,
      });
      (supabase.auth.updateUser as jest.Mock).mockResolvedValueOnce({
        data: { user: { id: 'cust-1' } },
        error: null,
      });

      const res = await updateCustomerPassword({
        newPassword: 'SuperSecretNewPass99!',
        confirmPassword: 'SuperSecretNewPass99!',
        hasRecoverySession: true,
      });

      expect(res).toEqual({ success: true });
      expect(supabase.auth.updateUser).toHaveBeenCalledWith({
        password: 'SuperSecretNewPass99!',
      });

      const allLogs = [
        ...logSpy.mock.calls.flat(),
        ...warnSpy.mock.calls.flat(),
        ...errorSpy.mock.calls.flat(),
      ].join(' ');
      expect(allLogs).not.toContain('SuperSecretNewPass99!');
      logSpy.mockRestore();
      warnSpy.mockRestore();
      errorSpy.mockRestore();
    });

    it('surfaces Supabase updateUser failure cleanly', async () => {
      (supabase.auth.getSession as jest.Mock).mockResolvedValueOnce({
        data: { session: { access_token: 'rec_tok', user: { id: 'cust-1' } } },
        error: null,
      });
      (supabase.auth.updateUser as jest.Mock).mockResolvedValueOnce({
        data: { user: null },
        error: { message: 'New password should be different from the old password.' },
      });

      const res = await updateCustomerPassword({
        newPassword: 'SameOldPassword1',
        confirmPassword: 'SameOldPassword1',
        hasRecoverySession: true,
      });

      expect(res.success).toBe(false);
      expect(res.error).toContain('different from the old password');
    });

    it('preserves normal customer login flow unaffected', async () => {
      (supabase.auth.signInWithPassword as jest.Mock).mockResolvedValueOnce({
        data: { user: { id: 'cust-1' }, session: { access_token: 'norm_tok' } },
        error: null,
      });

      const res = await signInCustomer('customer@unilag.edu.ng', 'password123');
      expect(res.success).toBe(true);
      expect((supabase.auth as any).updateUser).not.toHaveBeenCalled();
    });

    it('wires cold-start + foreground recovery handling and recovery state cleanup in App.tsx', () => {
      expect(appSource).toContain('completePasswordRecoveryFromUrl');
      expect(appSource).toContain('subscribePasswordRecovery');
      expect(appSource).toContain('recoverySub.unsubscribe()');
      expect(appSource).toContain('hasRecoverySession={hasRecoverySession}');
      expect(appSource).toContain('onRecoveryCompleted=');
      // Cleanup on close, success, and SIGNED_OUT
      expect(appSource).toContain('setHasRecoverySession(false)');
    });

    it('abandons only temporary recovery sessions on dismissal without signing out normal sessions (P427-1)', async () => {
      // Unrelated normal session must never be signed out
      const normalDismiss = await abandonTemporaryRecoverySession(false);
      expect(normalDismiss).toEqual({ signedOut: false });
      expect(supabase.auth.signOut).not.toHaveBeenCalled();

      // Temporary recovery session MUST be signed out safely when abandoned
      (supabase.auth.signOut as jest.Mock).mockResolvedValueOnce({ error: null });
      const recoveryDismiss = await abandonTemporaryRecoverySession(true);
      expect(recoveryDismiss).toEqual({ signedOut: true });
      expect(supabase.auth.signOut).toHaveBeenCalledTimes(1);

      expect(appSource).toContain('isTemporaryRecoverySessionRef');
      expect(appSource).toContain('hasAuthenticatedSessionRef');
      expect(appSource).not.toContain('customerProfileRef');
      expect(appSource).toContain('onRecoveryAbandoned={handleAbandonRecoverySession}');
    });

    it('tracks actual pre-recovery auth session independently of profile-loading state (P427)', async () => {
      // Case 1: Existing authenticated session active even before profile loads -> NOT temporary
      (supabase.auth.getSession as jest.Mock).mockResolvedValueOnce({
        data: { session: { access_token: 'existing_user_jwt', user: { id: 'usr-existing' } } },
        error: null,
      });
      expect(await hasActiveCustomerAuthSession()).toBe(true);

      (supabase.auth.getSession as jest.Mock).mockResolvedValueOnce({
        data: { session: { access_token: 'existing_user_jwt', user: { id: 'usr-existing' } } },
        error: null,
      });
      (supabase.auth.setSession as jest.Mock).mockResolvedValueOnce({
        data: { session: { access_token: 'rec_jwt_1', user: { id: 'usr-existing' } } },
        error: null,
      });

      const withPreExistingSession = await completePasswordRecoveryFromUrl(
        'aypizza://reset-password#access_token=rec_jwt_1&refresh_token=rec_ref_1&type=recovery',
        createPasswordRecoveryDeduplicator()
      );
      expect(withPreExistingSession.success).toBe(true);
      expect(withPreExistingSession.isRecoverySession).toBe(true);
      expect(withPreExistingSession.isTemporaryRecoverySession).toBe(false);

      // Dismissing MUST NOT sign out the legitimate existing session
      const dismissExisting = await abandonTemporaryRecoverySession(
        withPreExistingSession.isTemporaryRecoverySession
      );
      expect(dismissExisting).toEqual({ signedOut: false });
      expect(supabase.auth.signOut).not.toHaveBeenCalled();

      // Case 2: Recovery link opened with NO prior session -> IS temporary
      (supabase.auth.getSession as jest.Mock).mockResolvedValueOnce({
        data: { session: null },
        error: null,
      });
      (supabase.auth.setSession as jest.Mock).mockResolvedValueOnce({
        data: { session: { access_token: 'rec_jwt_2', user: { id: 'usr-temp' } } },
        error: null,
      });

      const withoutPriorSession = await completePasswordRecoveryFromUrl(
        'aypizza://reset-password#access_token=rec_jwt_2&refresh_token=rec_ref_2&type=recovery',
        createPasswordRecoveryDeduplicator()
      );
      expect(withoutPriorSession.success).toBe(true);
      expect(withoutPriorSession.isTemporaryRecoverySession).toBe(true);

      // Abandoning temporary recovery session safely signs it out
      (supabase.auth.signOut as jest.Mock).mockResolvedValueOnce({ error: null });
      const dismissTemp = await abandonTemporaryRecoverySession(
        withoutPriorSession.isTemporaryRecoverySession
      );
      expect(dismissTemp).toEqual({ signedOut: true });
      expect(supabase.auth.signOut).toHaveBeenCalledTimes(1);

      // Case 3: Successful password update keeps updated session intact when not abandoned
      (supabase.auth.getSession as jest.Mock).mockResolvedValueOnce({
        data: { session: { access_token: 'rec_jwt_2', user: { id: 'usr-temp' } } },
        error: null,
      });
      (supabase.auth.updateUser as jest.Mock).mockResolvedValueOnce({
        data: { user: { id: 'usr-temp' } },
        error: null,
      });
      const updateRes = await updateCustomerPassword({
        newPassword: 'UpdatedPass99!',
        confirmPassword: 'UpdatedPass99!',
        hasRecoverySession: true,
      });
      expect(updateRes).toEqual({ success: true });
      expect(supabase.auth.signOut).toHaveBeenCalledTimes(1);
    });

    it('allows retrying the exact same valid recovery URL after transient network errors while preserving concurrent and terminal deduplication (FA-04)', async () => {
      const deduplicator = createPasswordRecoveryDeduplicator();
      const recoveryUrl =
        'aypizza://reset-password#access_token=jwt_transient_1&refresh_token=ref_transient_1&type=recovery';

      // 1 & 2. Transient thrown network error releases key; retrying same URL succeeds
      (supabase.auth.getSession as jest.Mock)
        .mockResolvedValueOnce({ data: { session: null }, error: null })
        .mockResolvedValueOnce({ data: { session: null }, error: null });
      (supabase.auth.setSession as jest.Mock)
        .mockRejectedValueOnce(new Error('Network request failed'))
        .mockResolvedValueOnce({
          data: { session: { access_token: 'jwt_transient_1', user: { id: 'cust-retry' } } },
          error: null,
        });

      const firstNetFail = await completePasswordRecoveryFromUrl(recoveryUrl, deduplicator);
      expect(firstNetFail.matched).toBe(true);
      expect(firstNetFail.success).toBe(false);
      expect(firstNetFail.duplicate).toBeUndefined();
      expect(firstNetFail.error?.toLowerCase()).toContain('network error');

      const retryAfterNetFail = await completePasswordRecoveryFromUrl(recoveryUrl, deduplicator);
      expect(retryAfterNetFail.success).toBe(true);
      expect(retryAfterNetFail.isRecoverySession).toBe(true);
      expect(retryAfterNetFail.isTemporaryRecoverySession).toBe(true);

      // Once succeeded, repeating the same link is deduplicated
      const replayAfterSuccess = await completePasswordRecoveryFromUrl(recoveryUrl, deduplicator);
      expect(replayAfterSuccess.duplicate).toBe(true);

      // Also retryable when Supabase wraps a fetch/retryable error object instead of throwing
      const fetchErrUrl =
        'aypizza://reset-password#access_token=jwt_fetch_2&refresh_token=ref_fetch_2&type=recovery';
      (supabase.auth.getSession as jest.Mock)
        .mockResolvedValueOnce({
          data: { session: { access_token: 'existing_sess', user: { id: 'cust-existing' } } },
          error: null,
        })
        .mockResolvedValueOnce({
          data: { session: { access_token: 'existing_sess', user: { id: 'cust-existing' } } },
          error: null,
        });
      (supabase.auth.setSession as jest.Mock)
        .mockResolvedValueOnce({
          data: { session: null },
          error: { name: 'AuthRetryableFetchError', message: 'Failed to fetch', status: 0 },
        })
        .mockResolvedValueOnce({
          data: { session: { access_token: 'jwt_fetch_2', user: { id: 'cust-existing' } } },
          error: null,
        });

      const wrappedFail = await completePasswordRecoveryFromUrl(fetchErrUrl, deduplicator);
      expect(wrappedFail.success).toBe(false);
      const wrappedRetry = await completePasswordRecoveryFromUrl(fetchErrUrl, deduplicator);
      expect(wrappedRetry.success).toBe(true);
      // 5. Existing authenticated session is NOT classified as temporary and NOT signed out on dismissal
      expect(wrappedRetry.isTemporaryRecoverySession).toBe(false);
      const dismissExisting = await abandonTemporaryRecoverySession(
        wrappedRetry.isTemporaryRecoverySession
      );
      expect(dismissExisting).toEqual({ signedOut: false });
      expect(supabase.auth.signOut).not.toHaveBeenCalled();

      // 3. Concurrent duplicate requests while in-flight remain blocked
      let resolveSlowSession!: (val: any) => void;
      const slowUrl =
        'aypizza://reset-password#access_token=jwt_slow_3&refresh_token=ref_slow_3&type=recovery';
      (supabase.auth.getSession as jest.Mock).mockResolvedValueOnce({
        data: { session: null },
        error: null,
      });
      (supabase.auth.setSession as jest.Mock).mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSlowSession = resolve;
          })
      );

      const inFlightPromise = completePasswordRecoveryFromUrl(slowUrl, deduplicator);
      await Promise.resolve();
      const concurrentSecond = await completePasswordRecoveryFromUrl(slowUrl, deduplicator);
      expect(concurrentSecond.duplicate).toBe(true);

      resolveSlowSession({
        data: { session: { access_token: 'jwt_slow_3', user: { id: 'cust-slow' } } },
        error: null,
      });
      expect((await inFlightPromise).success).toBe(true);
      expect(supabase.auth.setSession).toHaveBeenCalledTimes(5);

      // 4. Terminal invalid/rejected token links stay permanently deduplicated
      const terminalUrl =
        'aypizza://reset-password#access_token=jwt_expired_4&refresh_token=ref_expired_4&type=recovery';
      (supabase.auth.getSession as jest.Mock).mockResolvedValueOnce({
        data: { session: null },
        error: null,
      });
      (supabase.auth.setSession as jest.Mock).mockResolvedValueOnce({
        data: { session: null },
        error: { message: 'Invalid Refresh Token: Already Used', status: 400 },
      });

      const terminalFirst = await completePasswordRecoveryFromUrl(terminalUrl, deduplicator);
      expect(terminalFirst.success).toBe(false);
      expect(terminalFirst.duplicate).toBeUndefined();

      const terminalSecond = await completePasswordRecoveryFromUrl(terminalUrl, deduplicator);
      expect(terminalSecond.duplicate).toBe(true);
      expect(supabase.auth.setSession).toHaveBeenCalledTimes(6);
    });
  });

  describe('4. Delayed Invalid-Link, Duplicate Auth Events & Completion Cooldown Coordination', () => {
    it('prevents delayed invalid-link or late PASSWORD_RECOVERY events from overwriting an active or completed reset', async () => {
      let currentTime = 1_000_000;
      const coordinator = createPasswordRecoveryFlowCoordinator({
        completionGraceMs: 30_000,
        now: () => currentTime,
      });
      const deduplicator = createPasswordRecoveryDeduplicator();

      // 1. Valid recovery link opens form and activates session
      (supabase.auth.getSession as jest.Mock).mockResolvedValueOnce({
        data: { session: null },
        error: null,
      });
      (supabase.auth.setSession as jest.Mock).mockResolvedValueOnce({
        data: { session: { access_token: 'valid_rec_1', user: { id: 'cust-coord' } } },
        error: null,
      });
      const validOutcome = await completePasswordRecoveryFromUrl(
        'aypizza://reset-password#access_token=valid_rec_1&refresh_token=valid_ref_1&type=recovery',
        deduplicator
      );
      expect(coordinator.resolveIncomingRecoveryUrlOutcome(validOutcome)).toEqual({
        action: 'OPEN_RECOVERY_FORM',
        hasRecoverySession: true,
        isTemporaryRecoverySession: true,
        error: null,
      });

      // Duplicate auth event while recovery modal is already active must NOT remount modal/clear inputs
      expect(coordinator.shouldProcessAuthRecoveryEvent(true)).toEqual({
        accept: true,
        shouldRemountModal: false,
      });

      // 2. Late invalid link arriving while recovery session is active is ignored cleanly
      const lateExpiredWhileActive = await completePasswordRecoveryFromUrl(
        'aypizza://reset-password#error=access_denied&error_code=otp_expired&error_description=Expired',
        deduplicator
      );
      expect(lateExpiredWhileActive.success).toBe(false);
      expect(coordinator.resolveIncomingRecoveryUrlOutcome(lateExpiredWhileActive)).toEqual({
        action: 'IGNORE',
        hasRecoverySession: true,
        isTemporaryRecoverySession: true,
        error: null,
      });

      // 3. Duplicate identical valid recovery link is ignored
      const duplicateValid = await completePasswordRecoveryFromUrl(
        'aypizza://reset-password#access_token=valid_rec_1&refresh_token=valid_ref_1&type=recovery',
        deduplicator
      );
      expect(duplicateValid.duplicate).toBe(true);
      expect(coordinator.resolveIncomingRecoveryUrlOutcome(duplicateValid).action).toBe('IGNORE');

      // 4. Mark recovery completed -> delayed invalid-link and late auth events inside grace window are ignored
      coordinator.markRecoveryCompleted();
      const delayedInvalidAfterComplete = await completePasswordRecoveryFromUrl(
        'aypizza://reset-password#error=access_denied&error_code=otp_expired&error_description=Token+used',
        deduplicator
      );
      expect(coordinator.resolveIncomingRecoveryUrlOutcome(delayedInvalidAfterComplete)).toEqual({
        action: 'IGNORE',
        hasRecoverySession: false,
        isTemporaryRecoverySession: false,
        error: null,
      });
      expect(coordinator.shouldProcessAuthRecoveryEvent(false)).toEqual({
        accept: false,
        shouldRemountModal: false,
      });

      // 5. Explicit new recovery request clears cooldown so a genuinely invalid new link surfaces its error
      coordinator.resetForNewRecoveryRequest();
      const genuineInvalidAfterNewRequest = await completePasswordRecoveryFromUrl(
        'aypizza://reset-password#error=access_denied&error_code=otp_expired&error_description=Link+expired+2',
        deduplicator
      );
      const errorResolution = coordinator.resolveIncomingRecoveryUrlOutcome(genuineInvalidAfterNewRequest);
      expect(errorResolution.action).toBe('OPEN_RECOVERY_ERROR');
      expect(errorResolution.hasRecoverySession).toBe(false);
      expect(errorResolution.error?.toLowerCase()).toContain('expired');

      // 6. Expiry beyond completionGraceMs or signOut also restores error reporting for old links
      coordinator.markRecoveryCompleted();
      currentTime += 31_000;
      const staleLinkMuchLater = await completePasswordRecoveryFromUrl(
        'aypizza://reset-password#error=access_denied&error_code=otp_expired&error_description=Link+expired+3',
        deduplicator
      );
      expect(coordinator.resolveIncomingRecoveryUrlOutcome(staleLinkMuchLater).action).toBe(
        'OPEN_RECOVERY_ERROR'
      );

      expect(appSource).toContain('createPasswordRecoveryFlowCoordinator');
    });
  });
});
