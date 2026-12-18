import React, { useState, useRef, useEffect } from 'react';
import {
  StyleSheet,
  View,
  Text,
  Modal,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Keyboard,
  TouchableWithoutFeedback,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FontFamilies, Palette, Radius, Spacing, Typography } from '../theme';
import {
  signInCustomer,
  signUpCustomer,
  sendPasswordResetEmail,
  resendVerificationEmail,
  updateCustomerPassword,
} from '../domains/auth/auth-service';
import { AYIcon, AYStatusBanner } from './ui';
import { AYModalCloseButton } from './common/AYModalCloseButton';

type AuthMode = 'signin' | 'signup' | 'forgot' | 'verification' | 'recovery';

interface AuthModalProps {
  visible: boolean;
  initialMode?: AuthMode;
  hasRecoverySession?: boolean;
  initialRecoveryError?: string | null;
  onClose: () => void;
  onSuccess: () => void | Promise<void>;
  onRecoveryCompleted?: () => void | Promise<void>;
  onRecoveryAbandoned?: () => void | Promise<void>;
  onRecoveryRequested?: () => void;
  onNavigateHome?: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  visible,
  initialMode = 'signin',
  hasRecoverySession = false,
  initialRecoveryError = null,
  onClose,
  onSuccess,
  onRecoveryCompleted,
  onRecoveryAbandoned,
  onRecoveryRequested,
}) => {
  const insets = useSafeAreaInsets();
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const recoveryCompletedRef = useRef(false);
  const [isRecoveryCompleted, setIsRecoveryCompleted] = useState(false);
  const [prevHasRecoverySession, setPrevHasRecoverySession] = useState(hasRecoverySession);
  const [prevInitialRecoveryError, setPrevInitialRecoveryError] = useState(initialRecoveryError);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(initialRecoveryError);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isEmailUnconfirmed, setIsEmailUnconfirmed] = useState(false);
  const [isAlreadyRegistered, setIsAlreadyRegistered] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  if (hasRecoverySession !== prevHasRecoverySession) {
    setPrevHasRecoverySession(hasRecoverySession);
    if (!prevHasRecoverySession && hasRecoverySession) {
      setIsRecoveryCompleted(false);
      setErrorMessage(null);
      setSuccessMessage(null);
    }
  }

  if (initialRecoveryError !== prevInitialRecoveryError) {
    setPrevInitialRecoveryError(initialRecoveryError);
    if (initialRecoveryError && !isRecoveryCompleted && !hasRecoverySession) {
      setErrorMessage(initialRecoveryError);
    }
  }

  useEffect(() => {
    recoveryCompletedRef.current = isRecoveryCompleted;
  }, [isRecoveryCompleted]);

  const resetForm = () => {
    recoveryCompletedRef.current = false;
    setIsRecoveryCompleted(false);
    setEmail('');
    setPassword('');
    setConfirmPassword('');
    setFullName('');
    setPhone('');
    setErrorMessage(null);
    setSuccessMessage(null);
    setIsEmailUnconfirmed(false);
    setIsAlreadyRegistered(false);
    setShowPassword(false);
  };

  const handleSwitchMode = async (newMode: AuthMode) => {
    const shouldAbandon =
      mode === 'recovery' && hasRecoverySession && !recoveryCompletedRef.current && newMode !== 'recovery';
    recoveryCompletedRef.current = false;
    setIsRecoveryCompleted(false);
    setPassword('');
    setConfirmPassword('');
    setErrorMessage(null);
    setSuccessMessage(null);
    setIsEmailUnconfirmed(false);
    setIsAlreadyRegistered(false);
    setShowPassword(false);
    if (newMode === 'forgot') {
      onRecoveryRequested?.();
    }
    if (shouldAbandon) {
      await onRecoveryAbandoned?.();
    }
    setMode(newMode);
  };

  const handleCloseModal = async () => {
    const shouldAbandon = mode === 'recovery' && hasRecoverySession && !recoveryCompletedRef.current;
    resetForm();
    if (shouldAbandon) {
      await onRecoveryAbandoned?.();
    }
    onClose();
  };

  const handleSignIn = async () => {
    Keyboard.dismiss();
    if (!email.trim() || !password) {
      setErrorMessage('Please enter both your email address and password.');
      return;
    }

    try {
      setLoading(true);
      setErrorMessage(null);
      setIsEmailUnconfirmed(false);
      const res = await signInCustomer(email, password);
      if (res.success) {
        resetForm();
        await onSuccess();
        onClose();
      } else {
        setErrorMessage(res.error || 'Failed to sign in. Please verify your credentials.');
        if (res.emailNotConfirmed) {
          setIsEmailUnconfirmed(true);
        }
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSignUp = async () => {
    Keyboard.dismiss();
    if (!fullName.trim()) {
      setErrorMessage('Please enter your full name.');
      return;
    }
    if (!phone.trim() || phone.replace(/[^0-9]/g, '').length < 10) {
      setErrorMessage('Please enter a valid phone number (at least 10 digits).');
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      setErrorMessage('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setErrorMessage('Password must be at least 6 characters.');
      return;
    }

    try {
      setLoading(true);
      setErrorMessage(null);
      setIsAlreadyRegistered(false);
      const res = await signUpCustomer(email, password, fullName, phone);
      if (res.success) {
        if (res.emailConfirmationRequired) {
          setErrorMessage(null);
          setSuccessMessage('Account created! Please verify your email.');
          setMode('verification');
        } else {
          resetForm();
          await onSuccess();
          onClose();
        }
      } else {
        setErrorMessage(res.error || 'Registration failed. Email may already be in use.');
        if (res.alreadyRegistered) {
          setIsAlreadyRegistered(true);
        }
      }
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    Keyboard.dismiss();
    if (!email.trim() || !email.includes('@')) {
      setErrorMessage('Please enter a valid email address to resend the verification link.');
      return;
    }

    try {
      setResending(true);
      setErrorMessage(null);
      const res = await resendVerificationEmail(email);
      if (res.success) {
        setSuccessMessage(`Verification email sent to ${email.trim().toLowerCase()}!`);
      } else {
        setErrorMessage(res.error || 'Could not resend verification email.');
      }
    } finally {
      setResending(false);
    }
  };

  const handleForgotPassword = async () => {
    Keyboard.dismiss();
    if (!email.trim() || !email.includes('@')) {
      setErrorMessage('Please enter the email address linked to your account.');
      return;
    }

    onRecoveryRequested?.();
    try {
      setLoading(true);
      setErrorMessage(null);
      const res = await sendPasswordResetEmail(email);
      if (res.success) {
        setSuccessMessage('Password recovery instructions sent to your email.');
      } else {
        setErrorMessage(res.error || 'Could not send recovery instructions.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleUpdatePassword = async () => {
    Keyboard.dismiss();
    try {
      setLoading(true);
      setErrorMessage(null);
      setSuccessMessage(null);

      const res = await updateCustomerPassword({
        newPassword: password,
        confirmPassword,
        hasRecoverySession: Boolean(hasRecoverySession),
      });

      if (res.success) {
        recoveryCompletedRef.current = true;
        setIsRecoveryCompleted(true);
        setErrorMessage(null);
        setPassword('');
        setConfirmPassword('');
        setSuccessMessage('Password updated! You can continue with your account.');
        await onRecoveryCompleted?.();
        onClose();
      } else {
        setErrorMessage(res.error || 'Could not update your password.');
      }
    } finally {
      setLoading(false);
    }
  };

  const showMissingRecoverySessionError =
    mode === 'recovery' && !hasRecoverySession && !isRecoveryCompleted;

  const panelCopy: Record<AuthMode, { title: string; subtitle: string }> = {
    signin: {
      title: 'Welcome back',
      subtitle: 'Sign in with your email to access saved UNILAG delivery addresses and order history.',
    },
    signup: {
      title: 'Create an account',
      subtitle: 'Save your UNILAG hostel or campus drop-off details for faster future orders.',
    },
    forgot: {
      title: 'Reset your password',
      subtitle: 'Enter your account email and we will send a password recovery link.',
    },
    recovery: isRecoveryCompleted
      ? {
          title: 'Password updated',
          subtitle: 'Your AY Pizza password has been updated. You can continue with your account.',
        }
      : {
          title: 'Choose a new password',
          subtitle: 'Enter a new password for your verified AY Pizza recovery session.',
        },
    verification: {
      title: 'Check Your Inbox',
      subtitle: 'Please verify your email link to activate your account.',
    },
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={handleCloseModal}>
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 20}
      >
        <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
          <View style={styles.backdropTouchDismiss} />
        </TouchableWithoutFeedback>
        <View style={[styles.sheetContainer, { paddingBottom: Math.max(insets.bottom, 20) }]}>
          {/* Stitch Brand Header */}
          <View style={styles.sheetHeader}>
            <View style={styles.headerBrandRow}>
              <View style={styles.monogramBadge}>
                <Text style={styles.monogramText}>AY</Text>
              </View>
              <View style={styles.headerTextWrap}>
                <Text style={styles.brandTitle}>AY Pizza</Text>
                <Text style={styles.headerSubtitle} numberOfLines={1}>
                  {mode === 'signin' && 'Sign in to orders & saved addresses'}
                  {mode === 'signup' && 'Create your customer account'}
                  {mode === 'forgot' && 'Password recovery request'}
                  {mode === 'recovery' &&
                    (isRecoveryCompleted ? 'Password updated' : 'Verified password reset')}
                  {mode === 'verification' && 'Email verification required'}
                </Text>
              </View>
            </View>
            <AYModalCloseButton
              onPress={handleCloseModal}
              variant="neutral"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityLabel="Close auth"
              testID="auth-close-btn"
            />
          </View>

          {/* Segmented Mode Switcher (Sign In vs Create Account) */}
          {mode !== 'forgot' && mode !== 'verification' && mode !== 'recovery' && (
            <View style={styles.tabSelector}>
              <TouchableOpacity
                style={[styles.tabButton, mode === 'signin' && styles.tabButtonActive]}
                onPress={() => handleSwitchMode('signin')}
                activeOpacity={0.8}
                accessibilityRole="tab"
                accessibilityState={{ selected: mode === 'signin' }}
              >
                <Text style={[styles.tabButtonText, mode === 'signin' && styles.tabButtonTextActive]}>
                  Sign In
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.tabButton, mode === 'signup' && styles.tabButtonActive]}
                onPress={() => handleSwitchMode('signup')}
                activeOpacity={0.8}
                accessibilityRole="tab"
                accessibilityState={{ selected: mode === 'signup' }}
              >
                <Text style={[styles.tabButtonText, mode === 'signup' && styles.tabButtonTextActive]}>
                  Create Account
                </Text>
              </TouchableOpacity>
            </View>
          )}

          <ScrollView
            style={styles.scrollBody}
            contentContainerStyle={[
              styles.scrollContent,
              { paddingBottom: Math.max(insets.bottom + 12, 24) },
            ]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {/* Error Banner (and invalid/expired recovery notice when no recovery session exists) */}
            {(errorMessage || showMissingRecoverySessionError) && (
              <View style={styles.bannerWrap} testID="recovery-error-banner">
                <AYStatusBanner
                  variant="error"
                  message={
                    errorMessage ||
                    'This password recovery link is invalid or has expired. Please request a new recovery link.'
                  }
                />
                {isEmailUnconfirmed && (
                  <TouchableOpacity
                    style={styles.resendInlineBtn}
                    onPress={handleResendVerification}
                    disabled={resending}
                    activeOpacity={0.85}
                  >
                    {resending ? (
                      <ActivityIndicator size="small" color={Palette.primaryRed} />
                    ) : (
                      <>
                        <AYIcon name="mail" size={14} color={Palette.primaryRed} />
                        <Text style={styles.resendInlineBtnText}>Resend Verification Email</Text>
                      </>
                    )}
                  </TouchableOpacity>
                )}
                {isAlreadyRegistered && (
                  <TouchableOpacity
                    style={styles.resendInlineBtn}
                    onPress={() => handleSwitchMode('signin')}
                    activeOpacity={0.85}
                  >
                    <Text style={styles.resendInlineBtnText}>Sign In to Your Account</Text>
                    <AYIcon name="arrow_forward" size={14} color={Palette.primaryRed} />
                  </TouchableOpacity>
                )}
                {showMissingRecoverySessionError && (
                  <TouchableOpacity
                    style={styles.resendInlineBtn}
                    onPress={() => handleSwitchMode('forgot')}
                    activeOpacity={0.85}
                    testID="btn-request-new-recovery"
                  >
                    <Text style={styles.resendInlineBtnText}>Request New Recovery Link</Text>
                    <AYIcon name="arrow_forward" size={14} color={Palette.primaryRed} />
                  </TouchableOpacity>
                )}
              </View>
            )}

            {/* Success Banner */}
            {successMessage && (
              <View style={styles.bannerWrap}>
                <AYStatusBanner variant="success" message={successMessage} />
              </View>
            )}

            {/* MODE: EMAIL VERIFICATION REQUIRED */}
            {mode === 'verification' ? (
              <View style={styles.panelCard}>
                <View style={styles.verificationContainer}>
                  <View style={styles.verificationIconBox}>
                    <AYIcon name="mail" size={30} color={Palette.primaryRed} />
                  </View>

                  <Text style={styles.verificationTitle}>Check Your Inbox</Text>
                  <Text style={styles.verificationSubtitle}>
                    We sent an account confirmation link to:
                  </Text>
                  <View style={styles.emailBadge}>
                    <Text style={styles.emailBadgeText}>{email || 'your email address'}</Text>
                  </View>

                  <Text style={styles.verificationInstructions}>
                    Please click the link inside the email to verify your account. Once verified, you can sign in to view your orders and sync saved delivery addresses.
                  </Text>

                  <AYStatusBanner
                    variant="warning"
                    icon="info"
                    title="Can't find it?"
                    message="Check your Spam or Promotions folder. Links can take up to 2 minutes to arrive."
                    style={styles.verificationTipBanner}
                  />

                  <TouchableOpacity
                    style={[styles.resendActionBtn, resending && styles.btnDisabled]}
                    onPress={handleResendVerification}
                    disabled={resending}
                    activeOpacity={0.85}
                  >
                    {resending ? (
                      <ActivityIndicator color={Palette.chocolateBrown} />
                    ) : (
                      <>
                        <AYIcon name="mail" size={16} color={Palette.chocolateBrown} />
                        <Text style={styles.resendActionText}>Resend Verification Link</Text>
                      </>
                    )}
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.primaryActionBtn}
                    onPress={() => handleSwitchMode('signin')}
                    activeOpacity={0.85}
                  >
                    <Text style={styles.primaryActionText}>I&apos;ve Confirmed — Sign In</Text>
                    <AYIcon name="arrow_forward" size={15} color="#FFFFFF" />
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              /* REGULAR FORMS (SIGNIN, SIGNUP, FORGOT, RECOVERY) */
              <View style={styles.panelCard}>
                <View style={styles.panelIntro}>
                  <Text style={styles.panelTitle}>{panelCopy[mode].title}</Text>
                  <Text style={styles.panelSubtitle}>{panelCopy[mode].subtitle}</Text>
                </View>

                {mode === 'signup' && (
                  <>
                    <Text style={styles.fieldLabel}>Full Name *</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="e.g. Adebayo Idris"
                      placeholderTextColor={Palette.textMuted}
                      selectionColor={Palette.primaryRed}
                      value={fullName}
                      onChangeText={setFullName}
                      autoCapitalize="words"
                    />

                    <Text style={styles.fieldLabel}>Phone Number *</Text>
                    <TextInput
                      style={[styles.input, styles.tabularInput]}
                      placeholder="e.g. 0812 345 6789"
                      placeholderTextColor={Palette.textMuted}
                      selectionColor={Palette.primaryRed}
                      value={phone}
                      onChangeText={setPhone}
                      keyboardType="phone-pad"
                    />
                  </>
                )}

                {mode !== 'recovery' && (
                  <>
                    <Text style={styles.fieldLabel}>Email Address *</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="e.g. adebayo@unilag.edu.ng"
                      placeholderTextColor={Palette.textMuted}
                      selectionColor={Palette.primaryRed}
                      value={email}
                      onChangeText={setEmail}
                      keyboardType="email-address"
                      autoCapitalize="none"
                      autoCorrect={false}
                    />
                  </>
                )}

                {mode !== 'forgot' && (mode !== 'recovery' || hasRecoverySession) && (
                  <>
                    <View style={styles.passwordLabelRow}>
                      <Text style={styles.fieldLabel}>
                        {mode === 'recovery' ? 'New Password *' : 'Password *'}
                      </Text>
                      {mode === 'signin' && (
                        <TouchableOpacity
                          style={styles.forgotBtn}
                          onPress={() => handleSwitchMode('forgot')}
                          activeOpacity={0.8}
                          hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                        >
                          <Text style={styles.forgotBtnText}>Forgot password?</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                    <View style={styles.passwordFieldWrap}>
                      <TextInput
                        style={styles.passwordInput}
                        placeholder="At least 6 characters"
                        placeholderTextColor={Palette.textMuted}
                        selectionColor={Palette.primaryRed}
                        value={password}
                        onChangeText={setPassword}
                        secureTextEntry={!showPassword}
                        autoCapitalize="none"
                        autoCorrect={false}
                        testID="input-password"
                      />
                      <TouchableOpacity
                        style={styles.passwordToggleBtn}
                        onPress={() => setShowPassword((prev) => !prev)}
                        activeOpacity={0.7}
                        accessibilityRole="button"
                        accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                        testID="btn-toggle-password-visibility"
                      >
                        <AYIcon
                          name={showPassword ? 'visibility' : 'visibility_off'}
                          size={20}
                          color={showPassword ? Palette.chocolateBrown : Palette.textMuted}
                        />
                      </TouchableOpacity>
                    </View>
                  </>
                )}

                {mode === 'recovery' && hasRecoverySession && (
                  <>
                    <Text style={styles.fieldLabel}>Confirm New Password *</Text>
                    <View style={styles.passwordFieldWrap}>
                      <TextInput
                        style={styles.passwordInput}
                        placeholder="Re-enter your new password"
                        placeholderTextColor={Palette.textMuted}
                        selectionColor={Palette.primaryRed}
                        value={confirmPassword}
                        onChangeText={setConfirmPassword}
                        secureTextEntry={!showPassword}
                        autoCapitalize="none"
                        autoCorrect={false}
                        testID="input-confirm-password"
                      />
                    </View>
                  </>
                )}

                {(mode !== 'recovery' || hasRecoverySession) && (
                  <TouchableOpacity
                    style={[styles.primaryActionBtn, loading && styles.btnDisabled]}
                    onPress={
                      mode === 'signin'
                        ? handleSignIn
                        : mode === 'signup'
                        ? handleSignUp
                        : mode === 'recovery'
                        ? handleUpdatePassword
                        : handleForgotPassword
                    }
                    disabled={loading}
                    activeOpacity={0.85}
                    testID="auth-primary-submit-btn"
                  >
                    {loading ? (
                      <ActivityIndicator color="#FFFFFF" />
                    ) : (
                      <Text style={styles.primaryActionText}>
                        {mode === 'signin' && 'Sign In to AY Pizza'}
                        {mode === 'signup' && 'Create Account'}
                        {mode === 'forgot' && 'Send Recovery Email'}
                        {mode === 'recovery' && 'Update Password'}
                      </Text>
                    )}
                  </TouchableOpacity>
                )}

                {(mode === 'forgot' || mode === 'recovery') && (
                  <TouchableOpacity
                    style={styles.backToSignInBtn}
                    onPress={() => handleSwitchMode('signin')}
                    activeOpacity={0.8}
                  >
                    <AYIcon name="arrow_back" size={14} color={Palette.chocolateBrown} />
                    <Text style={styles.backToSignInText}>Back to Sign In</Text>
                  </TouchableOpacity>
                )}
              </View>
            )}

            {/* Stitch Origin-Return Guest Dismissal Card */}
            <View style={styles.guestCard}>
              <View style={styles.guestCardHeader}>
                <AYIcon name="shopping_bag" size={18} color={Palette.chocolateBrown} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.guestCardTitle}>Ordering without an account?</Text>
                  <Text style={styles.guestCardSub}>
                    Guest checkout is always available. You will receive an order reference for live tracking and receipt access.
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                style={styles.guestDismissBtn}
                onPress={handleCloseModal}
                activeOpacity={0.8}
              >
                <Text style={styles.guestDismissText}>Continue as Guest</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: Palette.surfaceScrim,
    justifyContent: 'flex-end',
  },
  backdropTouchDismiss: {
    flex: 1,
  },
  sheetContainer: {
    backgroundColor: Palette.canvasCream,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '92%',
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    overflow: 'hidden',
  },
  sheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: Palette.cardWarmIvory,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Palette.hairlineWarm,
    gap: Spacing.sm,
  },
  headerBrandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    minWidth: 0,
    gap: Spacing.sm + 2,
  },
  monogramBadge: {
    width: 36,
    height: 36,
    borderRadius: Radius.smTight,
    backgroundColor: Palette.chocolateBrown,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  monogramText: {
    fontFamily: FontFamilies.displaySemiBold,
    fontSize: 15,
    color: Palette.warmCream,
    includeFontPadding: false,
  },
  headerTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  brandTitle: {
    ...Typography.headlineMd,
    fontSize: 18,
    lineHeight: 22,
    color: Palette.chocolateBrown,
  },
  headerSubtitle: {
    fontSize: 11.5,
    color: Palette.textSecondary,
    marginTop: 1,
  },
  tabSelector: {
    flexDirection: 'row',
    backgroundColor: Palette.surfaceContainer,
    marginHorizontal: Spacing.lg,
    marginTop: Spacing.md,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    padding: 3,
    gap: 4,
  },
  tabButton: {
    flex: 1,
    paddingVertical: 8,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: Radius.smTight,
  },
  tabButtonActive: {
    backgroundColor: Palette.chocolateBrown,
  },
  tabButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: Palette.textSecondary,
  },
  tabButtonTextActive: {
    color: Palette.warmCream,
    fontWeight: '700',
  },
  scrollBody: {
    paddingHorizontal: Spacing.lg,
  },
  scrollContent: {
    paddingTop: Spacing.md,
    paddingBottom: 24,
  },
  bannerWrap: {
    marginBottom: Spacing.md,
    gap: Spacing.xs + 2,
  },
  resendInlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    backgroundColor: Palette.cardWarmIvory,
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    minHeight: 40,
    borderRadius: Radius.smTight,
    borderWidth: 1,
    borderColor: Palette.primaryRed,
  },
  resendInlineBtnText: {
    color: Palette.primaryRed,
    fontSize: 12,
    fontWeight: '700',
  },
  panelCard: {
    backgroundColor: Palette.cardWarmIvory,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    padding: Spacing.lg,
    marginBottom: Spacing.md,
  },
  panelIntro: {
    marginBottom: Spacing.xs,
  },
  panelTitle: {
    ...Typography.headlineMd,
    fontSize: 22,
    lineHeight: 28,
    color: Palette.chocolateBrown,
    marginBottom: 4,
  },
  panelSubtitle: {
    ...Typography.body,
    fontSize: 12.5,
    color: Palette.textSecondary,
    lineHeight: 18,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.chocolateBrown,
    marginBottom: 6,
    marginTop: 12,
  },
  passwordLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    marginBottom: 6,
  },
  forgotBtn: {
    paddingVertical: 2,
  },
  forgotBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.primaryRed,
    textDecorationLine: 'underline',
  },
  input: {
    backgroundColor: Palette.canvasCream,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.md + 2,
    paddingVertical: 11,
    minHeight: 48,
    fontSize: 14,
    color: Palette.brandCharcoal,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
  },
  tabularInput: {
    fontVariant: FontFamilies.tabularVariant,
  },
  passwordFieldWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.canvasCream,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    minHeight: 48,
  },
  passwordInput: {
    flex: 1,
    paddingHorizontal: Spacing.md + 2,
    paddingVertical: 11,
    minHeight: 48,
    fontSize: 14,
    color: Palette.brandCharcoal,
  },
  passwordToggleBtn: {
    paddingHorizontal: Spacing.md + 2,
    paddingVertical: 10,
    justifyContent: 'center',
    alignItems: 'center',
    minWidth: 44,
    minHeight: 44,
  },
  primaryActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Palette.primaryRed,
    borderRadius: Radius.sm,
    paddingVertical: 13,
    minHeight: 48,
    marginTop: Spacing.lg,
    width: '100%',
  },
  btnDisabled: {
    opacity: 0.65,
  },
  primaryActionText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  backToSignInBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    minHeight: 44,
    marginTop: 8,
  },
  backToSignInText: {
    color: Palette.chocolateBrown,
    fontSize: 13,
    fontWeight: '700',
  },
  guestCard: {
    backgroundColor: Palette.surfaceContainer,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    padding: Spacing.md,
    gap: Spacing.sm + 2,
  },
  guestCardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm + 2,
  },
  guestCardTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: Palette.chocolateBrown,
    marginBottom: 2,
  },
  guestCardSub: {
    fontSize: 11.5,
    color: Palette.textSecondary,
    lineHeight: 16,
  },
  guestDismissBtn: {
    backgroundColor: Palette.cardWarmIvory,
    borderWidth: 1,
    borderColor: Palette.chocolateBrown,
    borderRadius: Radius.sm,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.md,
  },
  guestDismissText: {
    color: Palette.chocolateBrown,
    fontSize: 13,
    fontWeight: '700',
  },
  verificationContainer: {
    alignItems: 'center',
    paddingVertical: Spacing.xs,
  },
  verificationIconBox: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: Palette.primaryRedSoft,
    borderWidth: 1,
    borderColor: Palette.borderBrandRed,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  verificationTitle: {
    ...Typography.headlineMd,
    fontSize: 20,
    color: Palette.chocolateBrown,
    marginBottom: 6,
    textAlign: 'center',
  },
  verificationSubtitle: {
    fontSize: 13,
    color: Palette.textSecondary,
    textAlign: 'center',
    marginBottom: 8,
  },
  emailBadge: {
    backgroundColor: Palette.canvasCream,
    paddingHorizontal: Spacing.md + 2,
    paddingVertical: 8,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    marginBottom: Spacing.md,
  },
  emailBadgeText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: Palette.primaryRed,
  },
  verificationInstructions: {
    fontSize: 13,
    lineHeight: 20,
    color: Palette.brandCharcoal,
    textAlign: 'center',
    marginBottom: Spacing.md,
  },
  verificationTipBanner: {
    width: '100%',
    marginBottom: Spacing.md,
  },
  resendActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Palette.canvasCream,
    borderRadius: Radius.sm,
    paddingVertical: 12,
    minHeight: 46,
    width: '100%',
    borderWidth: 1,
    borderColor: Palette.hairlineWarm,
    marginBottom: 2,
  },
  resendActionText: {
    color: Palette.chocolateBrown,
    fontSize: 13.5,
    fontWeight: '700',
  },
});
