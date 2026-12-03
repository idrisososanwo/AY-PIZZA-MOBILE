/**
 * AY Pizza Operations — Counter Pickup Verification Code Modal
 *
 * Prompts authorized counter or management staff (`counter`, `manager`, `admin`, `staff`)
 * to enter the customer's 4-digit PICKUP VERIFICATION CODE before completing counter collection.
 *
 * Security & Reliability:
 * - Never permits verifying delivery orders (`fulfillmentType !== 'pickup'` fails closed).
 * - Never displays or hints at customer/delivery verification codes.
 * - Preserves leading zeroes (`string` state) and strictly enforces 4 numeric digits.
 * - Enforces synchronous in-flight guard (`isSubmittingRef`) to prevent duplicate submits.
 * - Preserves READY_FOR_PICKUP state cleanly on network errors or wrong codes.
 */

import React, { useState, useRef } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Palette, Radius, Spacing, Typography, Shadows } from '../../theme';
import { AYButton } from '../ui/AYButton';
import { AYModalCloseButton } from '../common/AYModalCloseButton';
import { KdsOrder } from '../../domains/kds/kds-types';
import { kdsService, VerifyPickupCodeResult } from '../../domains/kds/kds-service';

interface PickupVerificationModalProps {
  visible: boolean;
  order: KdsOrder | null;
  onClose: () => void;
  onVerified: (order: KdsOrder, result: VerifyPickupCodeResult) => void;
}

export const PickupVerificationModal: React.FC<PickupVerificationModalProps> = ({
  visible,
  order,
  onClose,
  onVerified,
}) => {
  const insets = useSafeAreaInsets();
  const [codeInput, setCodeInput] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [remainingAttempts, setRemainingAttempts] = useState<number | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const isSubmittingRef = useRef(false);

  const handleCodeChange = (raw: string) => {
    const digitsOnly = raw.replace(/\D/g, '').slice(0, 4);
    setCodeInput(digitsOnly);
    if (errorMessage) {
      setErrorMessage(null);
    }
    if (successMessage) {
      setSuccessMessage(null);
    }
  };

  const handleSubmit = async () => {
    if (!order || isSubmittingRef.current) return;

    if (order.fulfillmentType !== 'pickup') {
      setErrorMessage('Pickup verification codes apply only to counter pickup orders.');
      return;
    }

    const cleanCode = codeInput.replace(/\D/g, '');
    if (cleanCode.length !== 4) {
      setErrorMessage("Please enter the customer's 4-digit numeric pickup verification code.");
      return;
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const result = await kdsService.verifyPickupCode({
        orderId: order.id,
        code: cleanCode,
        expectedCurrentStatus: order.status,
      });

      if (result.success) {
        setSuccessMessage(`Code verified! Order #${order.orderNumber} marked collected.`);
        onVerified(order, result);
        return;
      }

      setRemainingAttempts(
        typeof result.remainingAttempts === 'number' ? result.remainingAttempts : null
      );
      setErrorMessage(
        result.message || 'Verification failed. Confirm the 4-digit pickup code with the customer.'
      );
    } catch (err: any) {
      setErrorMessage(
        err?.message ||
          'Network error during verification. Order was not marked collected — please try again.'
      );
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleProtectedClose = () => {
    if (isSubmittingRef.current || isSubmitting) return;
    setCodeInput('');
    setErrorMessage(null);
    setRemainingAttempts(null);
    setSuccessMessage(null);
    onClose();
  };

  const isCodeComplete = codeInput.length === 4;

  return (
    <Modal
      visible={visible}
      animationType="fade"
      transparent
      onRequestClose={handleProtectedClose}
      testID="kds-verify-pickup-modal"
    >
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View
          style={[
            styles.card,
            { marginBottom: Math.max(insets.bottom, Spacing.md) },
          ]}
        >
          <View style={styles.headerRow}>
            <View style={{ flex: 1, marginRight: Spacing.sm }}>
              <Text style={styles.eyebrow}>COUNTER COLLECTION CHECK</Text>
              <Text style={styles.title}>Verify Pickup Code</Text>
            </View>
            <AYModalCloseButton
              onPress={handleProtectedClose}
              variant="neutral"
              accessibilityLabel="Close pickup code verification"
              testID="pickup-verify-close-btn"
            />
          </View>

          {order ? (
            <View style={styles.orderSummaryBox}>
              <Text style={styles.orderNumber}>Order #{order.orderNumber}</Text>
              <Text style={styles.recipientText}>
                {order.guestName || 'Valued Customer'} • Counter Pickup
              </Text>
            </View>
          ) : null}

          <Text style={styles.instructions}>
            Ask the customer for their 4-digit Pickup Verification Code shown in their order
            tracking screen before handing over their order.
          </Text>

          <TextInput
            style={styles.codeInput}
            value={codeInput}
            onChangeText={handleCodeChange}
            keyboardType="number-pad"
            maxLength={4}
            placeholder="0000"
            placeholderTextColor={Palette.textMuted}
            editable={!isSubmitting}
            autoFocus
            textAlign="center"
            accessibilityLabel="4-digit pickup verification code"
            testID="pickup-verify-code-input"
          />

          <Text style={styles.digitCounter}>{`${codeInput.length} / 4 digits`}</Text>

          {successMessage ? (
            <View style={styles.successBanner} testID="pickup-verify-success-banner">
              <Text style={styles.successText}>{successMessage}</Text>
            </View>
          ) : null}

          {errorMessage ? (
            <View style={styles.errorBanner} testID="pickup-verify-error-banner">
              <Text style={styles.errorText}>{errorMessage}</Text>
              {remainingAttempts !== null && remainingAttempts > 0 ? (
                <Text style={styles.attemptsText}>
                  {`${remainingAttempts} attempt${remainingAttempts === 1 ? '' : 's'} remaining`}
                </Text>
              ) : null}
            </View>
          ) : null}

          <View style={styles.actionsColumn}>
            <AYButton
              title={isSubmitting ? 'Verifying Code...' : 'Confirm & Complete Collection'}
              variant="primary"
              size="lg"
              onPress={handleSubmit}
              loading={isSubmitting}
              disabled={!isCodeComplete || isSubmitting}
              testID="pickup-verify-submit-btn"
            />

            <AYButton
              title="Cancel"
              variant="outline"
              size="md"
              onPress={handleProtectedClose}
              disabled={isSubmitting}
              testID="pickup-verify-cancel-btn"
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(31, 31, 31, 0.58)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: Palette.cardWhite,
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    borderWidth: 1,
    borderColor: Palette.borderLight,
    ...Shadows.card,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.md,
  },
  eyebrow: {
    ...Typography.caption,
    fontWeight: '800',
    color: Palette.primaryRed,
    letterSpacing: 0.7,
    marginBottom: 2,
  },
  title: {
    ...Typography.sectionTitle,
    color: Palette.textPrimary,
  },
  orderSummaryBox: {
    backgroundColor: Palette.surfaceCream,
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Palette.borderLight,
    marginBottom: Spacing.md,
  },
  orderNumber: {
    ...Typography.cardTitle,
    color: Palette.primaryRed,
  },
  recipientText: {
    ...Typography.caption,
    color: Palette.textSecondary,
    marginTop: 2,
  },
  instructions: {
    ...Typography.body,
    color: Palette.textSecondary,
    lineHeight: 20,
    marginBottom: Spacing.md,
  },
  codeInput: {
    backgroundColor: Palette.canvasCream,
    borderWidth: 1.5,
    borderColor: Palette.chocolateBrown,
    borderRadius: Radius.md,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.lg,
    fontSize: 28,
    fontWeight: '900',
    color: Palette.textPrimary,
    letterSpacing: 12,
  },
  digitCounter: {
    ...Typography.caption,
    color: Palette.textMuted,
    textAlign: 'center',
    marginTop: Spacing.xs,
    marginBottom: Spacing.md,
  },
  successBanner: {
    backgroundColor: Palette.statusSuccessBg,
    borderLeftWidth: 4,
    borderLeftColor: Palette.statusSuccess,
    borderRadius: Radius.sm,
    padding: Spacing.md,
    marginBottom: Spacing.md,
  },
  successText: {
    ...Typography.caption,
    color: Palette.statusSuccess,
    fontWeight: '700',
    lineHeight: 18,
  },
  errorBanner: {
    backgroundColor: Palette.statusDangerBg,
    borderLeftWidth: 4,
    borderLeftColor: Palette.primaryRed,
    borderRadius: Radius.sm,
    padding: Spacing.md,
    marginBottom: Spacing.md,
  },
  errorText: {
    ...Typography.caption,
    color: Palette.primaryRed,
    fontWeight: '700',
    lineHeight: 18,
  },
  attemptsText: {
    ...Typography.caption,
    color: Palette.textPrimary,
    fontWeight: '600',
    marginTop: 4,
  },
  actionsColumn: {
    gap: Spacing.sm,
  },
});
