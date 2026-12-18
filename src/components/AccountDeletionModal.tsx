import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  View,
  Text,
  Modal,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  ScrollView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '../constants/colors';
import {
  getAccountDeletionProgress,
  inspectCustomerLocalDataImpact,
  requestAccountDeletionWithCleanup,
  type LocalDataCleanupImpact,
} from '../domains/auth/local-data-cleanup';
import { AYModalCloseButton } from './common/AYModalCloseButton';

interface AccountDeletionModalProps {
  visible: boolean;
  userId: string;
  onClose: () => void;
  onSuccess: () => void;
}

export const AccountDeletionModal: React.FC<AccountDeletionModalProps> = ({
  visible,
  userId,
  onClose,
  onSuccess,
}) => {
  const insets = useSafeAreaInsets();
  const [reason, setReason] = useState('');
  const [confirmedDestructive, setConfirmedDestructive] = useState(false);
  const [cleanupImpact, setCleanupImpact] = useState<LocalDataCleanupImpact | null>(null);
  const [pendingRetry, setPendingRetry] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    let isMounted = true;
    Promise.all([inspectCustomerLocalDataImpact(userId), getAccountDeletionProgress()])
      .then(([impact, progress]) => {
        if (!isMounted) return;
        setCleanupImpact(impact);
        setPendingRetry(
          Boolean(progress?.userId === userId && progress.deletionRequestAccepted === true)
        );
      })
      .catch(() => {});
    return () => {
      isMounted = false;
    };
  }, [visible, userId]);

  const reasons = [
    'I graduated / no longer at UNILAG',
    'I want to remove my personal data',
    'Created a duplicate account',
    'Other reason',
  ];

  const handleCloseModal = () => {
    setErrorMsg(null);
    setConfirmedDestructive(false);
    onClose();
  };

  const executeDeletion = async (allowDiscardUnresolvedPayment: boolean) => {
    try {
      setLoading(true);
      setErrorMsg(null);
      const res = await requestAccountDeletionWithCleanup(userId, reason, {
        confirmDestructiveCleanup: confirmedDestructive,
        allowDiscardUnresolvedPayment,
      });

      if (res.success) {
        setLoading(false);
        setPendingRetry(false);
        setConfirmedDestructive(false);
        await onSuccess();
        onClose();
        Alert.alert(
          'Deletion Request Submitted',
          'Your account deletion request has been queued for server processing (not instantaneously completed on the server). Your signed-in session and Customer data on this device have been erased immediately.',
          [{ text: 'OK' }]
        );
      } else if (res.requiresUnresolvedPaymentDecision) {
        setLoading(false);
        const orderLabel =
          res.pendingPaymentContext?.orderNumber ||
          res.pendingPaymentContext?.orderId ||
          'your recent order';
        Alert.alert(
          'Unresolved Payment Detected',
          `An unresolved external payment recovery context for ${orderLabel} is still saved on this device. Verify its payment status before erasing device data, or explicitly discard recovery to continue.`,
          [
            { text: 'Keep Payment Data', style: 'cancel' },
            {
              text: 'Re-check Payment Status',
              onPress: () => {
                void executeDeletion(false);
              },
            },
            {
              text: 'Discard Recovery & Continue',
              style: 'destructive',
              onPress: () => {
                void executeDeletion(true);
              },
            },
          ]
        );
      } else {
        if (res.deletionSubmitted && res.checkpointPersisted) {
          setPendingRetry(true);
        }
        setErrorMsg(res.error || 'Failed to submit deletion request.');
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Error processing request.');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmDeletion = async () => {
    if (!confirmedDestructive) {
      setErrorMsg(
        'Please confirm above that you want to erase local device data, guest receipts, and any pending payment recovery info.'
      );
      return;
    }
    await executeDeletion(false);
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={handleCloseModal}>
      <View style={styles.overlay}>
        <View style={[styles.sheetContainer, { paddingBottom: Math.max(insets.bottom, 24) }]}>
          <View style={styles.sheetHeader}>
            <View style={{ flex: 1, marginRight: 12 }}>
              <Text style={styles.title}>Request Account Deletion ⚠️</Text>
              <Text style={styles.subtitle}>
                Immediate local device erasure • Server deletion queued
              </Text>
            </View>
            <AYModalCloseButton
              onPress={handleCloseModal}
              variant="neutral"
              accessibilityLabel="Close account deletion"
              testID="account-deletion-close-btn"
            />
          </View>

          <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
            <Text style={styles.warningText}>
              Submitting this request queues your account, saved profile, and server-side personal data for deletion by AY Pizza support (server deletion is not completed instantaneously). Once your request is accepted, this device will immediately erase your signed-in session, cart, cached guest addresses, local guest/offline receipts, and pending payment-recovery info.
            </Text>

            {(cleanupImpact?.guestReceiptCount || 0) > 0 && (
              <View style={styles.impactNoticeBanner} testID="deletion-receipt-impact-warning">
                <Text style={styles.impactNoticeText}>
                  🧾 {cleanupImpact?.guestReceiptCount} offline/guest order receipt
                  {cleanupImpact?.guestReceiptCount === 1 ? '' : 's'} on this device will be permanently removed from local storage.
                </Text>
              </View>
            )}

            {cleanupImpact?.pendingPaymentContext && (
              <View style={styles.impactNoticeBanner} testID="deletion-pending-payment-warning">
                <Text style={styles.impactNoticeText}>
                  💳 Unresolved payment recovery exists for Order #
                  {cleanupImpact.pendingPaymentContext.orderNumber ||
                    cleanupImpact.pendingPaymentContext.orderId}
                  . We will verify its status before discarding recovery.
                </Text>
              </View>
            )}

            {pendingRetry && (
              <View style={styles.retryNoticeBanner} testID="deletion-retry-notice">
                <Text style={styles.retryNoticeText}>
                  ✓ Server deletion request already accepted. Retrying below will resume local device cleanup only without submitting a duplicate request.
                </Text>
              </View>
            )}

            {errorMsg && (
              <View style={styles.errorBanner}>
                <Text style={styles.errorBannerText}>⚠️ {errorMsg}</Text>
              </View>
            )}

            <Text style={styles.reasonLabel}>Please let us know why you are leaving:</Text>
            {reasons.map((r, i) => (
              <TouchableOpacity
                key={i}
                style={[styles.reasonOption, reason === r && styles.reasonOptionSelected]}
                onPress={() => setReason(r)}
                activeOpacity={0.8}
              >
                <Text style={[styles.reasonOptionText, reason === r && styles.reasonOptionTextSelected]}>
                  {reason === r ? '◉ ' : '○ '}
                  {r}
                </Text>
              </TouchableOpacity>
            ))}

            <TouchableOpacity
              style={[
                styles.confirmCheckboxRow,
                confirmedDestructive && styles.confirmCheckboxRowChecked,
              ]}
              onPress={() => {
                setConfirmedDestructive((prev) => !prev);
                setErrorMsg(null);
              }}
              activeOpacity={0.8}
              testID="checkbox-confirm-destructive-cleanup"
            >
              <Text style={styles.confirmCheckboxText}>
                {confirmedDestructive ? '☑ ' : '☐ '}
                I understand local device data, guest receipts, and unresolved payment-recovery info will be erased immediately, while server account deletion is queued for processing.
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.deleteBtn, (loading || !confirmedDestructive) && styles.btnDisabled]}
              onPress={handleConfirmDeletion}
              disabled={loading || !confirmedDestructive}
              activeOpacity={0.85}
              testID="btn-confirm-deletion-request"
            >
              {loading ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.deleteBtnText}>
                  {pendingRetry
                    ? 'Retry Local Device Cleanup 🗑️'
                    : 'Request Deletion & Erase Device Data 🗑️'}
                </Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity style={styles.cancelBtn} onPress={handleCloseModal} activeOpacity={0.8}>
              <Text style={styles.cancelBtnText}>Keep My Account</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(39, 33, 31, 0.65)',
    justifyContent: 'flex-end',
  },
  sheetContainer: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '90%',
    paddingBottom: 32,
  },
  sheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 18,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(39, 33, 31, 0.06)',
  },
  title: {
    fontSize: 18,
    fontWeight: '900',
    color: Colors.primaryRed,
  },
  subtitle: {
    fontSize: 12,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(39, 33, 31, 0.08)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.charcoal,
  },
  body: {
    padding: 18,
  },
  warningText: {
    fontSize: 13,
    color: Colors.textSecondary,
    lineHeight: 18,
    marginBottom: 16,
  },
  errorBanner: {
    backgroundColor: Colors.softTomato,
    padding: 10,
    borderRadius: 10,
    marginBottom: 14,
  },
  errorBannerText: {
    fontSize: 12,
    color: Colors.primaryRed,
    fontWeight: '600',
  },
  impactNoticeBanner: {
    backgroundColor: 'rgba(245, 158, 11, 0.12)',
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.35)',
    marginBottom: 12,
  },
  impactNoticeText: {
    fontSize: 12,
    color: '#7C4A03',
    fontWeight: '600',
    lineHeight: 17,
  },
  retryNoticeBanner: {
    backgroundColor: 'rgba(40, 122, 75, 0.1)',
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(40, 122, 75, 0.3)',
    marginBottom: 12,
  },
  retryNoticeText: {
    fontSize: 12,
    color: Colors.freshGreen,
    fontWeight: '600',
    lineHeight: 17,
  },
  confirmCheckboxRow: {
    backgroundColor: Colors.warmCream,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(39, 33, 31, 0.15)',
    marginTop: 8,
  },
  confirmCheckboxRowChecked: {
    borderColor: Colors.primaryRed,
    backgroundColor: '#FFF1EF',
  },
  confirmCheckboxText: {
    fontSize: 12,
    color: Colors.charcoal,
    fontWeight: '600',
    lineHeight: 17,
  },
  reasonLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.charcoal,
    marginBottom: 10,
  },
  reasonOption: {
    backgroundColor: Colors.warmCream,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 8,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: 'rgba(39, 33, 31, 0.08)',
  },
  reasonOptionSelected: {
    borderColor: Colors.primaryRed,
    backgroundColor: '#FFF1EF',
  },
  reasonOptionText: {
    fontSize: 13,
    color: Colors.charcoal,
    fontWeight: '600',
  },
  reasonOptionTextSelected: {
    color: Colors.primaryRed,
    fontWeight: '800',
  },
  deleteBtn: {
    backgroundColor: Colors.primaryRed,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 18,
  },
  btnDisabled: {
    opacity: 0.65,
  },
  deleteBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  cancelBtn: {
    alignItems: 'center',
    paddingVertical: 12,
    marginTop: 8,
  },
  cancelBtnText: {
    color: Colors.charcoal,
    fontSize: 13,
    fontWeight: '700',
  },
});

