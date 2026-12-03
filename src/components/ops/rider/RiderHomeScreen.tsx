/**
 * AY Pizza Operations — Rider Home Screen
 *
 * Dedicated workspace for authenticated delivery couriers.
 *
 * Capabilities:
 * 1. Shows live deliveries assigned specifically to this rider via `get_rider_deliveries`.
 * 2. Visual indicators for orders awaiting pickup vs active in transit.
 * 3. Atomic status transitions via `startRiderDelivery` and `completeRiderDelivery`.
 * 4. Automatic background polling (every 25 seconds) and pull-to-refresh.
 * 5. Secure sign-out action clearing operations session.
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  StyleSheet,
  View,
  Text,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  ActivityIndicator,
  AppState,
  type AppStateStatus,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Palette, Radius, Spacing, Typography, Shadows } from '../../../theme';
import { AYBadge } from '../../ui/AYBadge';
import { AYButton } from '../../ui/AYButton';
import {
  StaffProfile,
  signOutStaff,
} from '../../../domains/auth/ops-auth-service';
import {
  fetchRiderDeliveries,
  startRiderDelivery,
  RiderDelivery,
  VerifyDeliveryCodeResult,
} from '../../../domains/rider/rider-service';
import { RiderDeliveryCard } from './RiderDeliveryCard';
import { RiderDeliveryVerificationModal } from './RiderDeliveryVerificationModal';

interface RiderHomeScreenProps {
  staff: StaffProfile;
  onSignOut: () => void;
}

type DeliveryFilterTab = 'ACTIVE' | 'COMPLETED';

export const RiderHomeScreen: React.FC<RiderHomeScreenProps> = ({
  staff,
  onSignOut,
}) => {
  const insets = useSafeAreaInsets();
  const [deliveries, setDeliveries] = useState<RiderDelivery[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [signingOut, setSigningOut] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<DeliveryFilterTab>('ACTIVE');
  const [processingOrderId, setProcessingOrderId] = useState<string | null>(null);
  const [verifyingDelivery, setVerifyingDelivery] = useState<RiderDelivery | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const isMountedRef = useRef(true);
  const isFetchingRef = useRef(false);
  const needsFollowupRef = useRef(false);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const appStateRef = useRef<AppStateStatus>((AppState?.currentState as AppStateStatus) || 'active');

  const fetchDeliveries = useCallback(() => {
    if (isFetchingRef.current) {
      // If a fetch is already in flight, mark for immediate follow-up
      needsFollowupRef.current = true;
      if (isMountedRef.current) {
        setRefreshing(false);
      }
      return;
    }

    isFetchingRef.current = true;

    const doFetch = () => {
      fetchRiderDeliveries()
        .then((res) => {
          if (!isMountedRef.current) return;

          if (res.success) {
            setDeliveries(res.deliveries);
          } else {
            if (res.code === 'MIGRATION_PENDING') {
              setFeedbackMessage({
                type: 'error',
                text: 'Notice: Rider delivery RPC (Phase 2.1) is awaiting staging deployment. Showing local offline status.',
              });
            } else {
              setFeedbackMessage({
                type: 'error',
                text: res.message || 'Unable to refresh deliveries from server.',
              });
            }
          }
        })
        .catch((err: any) => {
          if (!isMountedRef.current) return;
          setFeedbackMessage({
            type: 'error',
            text: err?.message || 'Error communicating with delivery service.',
          });
        })
        .finally(() => {
          if (!isMountedRef.current) {
            isFetchingRef.current = false;
            return;
          }
          setLoading(false);
          setRefreshing(false);

          // If another fetch request was queued while this one was in flight, execute it now
          if (needsFollowupRef.current) {
            needsFollowupRef.current = false;
            doFetch();
          } else {
            isFetchingRef.current = false;
          }
        });
    };

    doFetch();
  }, []);

  const handlePullToRefresh = useCallback(() => {
    setRefreshing(true);
    fetchDeliveries();
  }, [fetchDeliveries]);

  // AppState and Polling Lifecycle (25s interval while foreground/active)
  useEffect(() => {
    isMountedRef.current = true;
    appStateRef.current = (AppState?.currentState as AppStateStatus) || 'active';

    const stopPolling = () => {
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };

    const startPolling = () => {
      stopPolling();
      pollTimerRef.current = setInterval(() => {
        if (appStateRef.current === 'active') {
          fetchDeliveries();
        }
      }, 25000);
    };

    // Initial fetch on mount
    fetchDeliveries();

    if (appStateRef.current === 'active') {
      startPolling();
    }

    const subscription = AppState?.addEventListener
      ? AppState.addEventListener('change', (nextAppState: AppStateStatus) => {
          const prevAppState = appStateRef.current;
          appStateRef.current = nextAppState;

          if (nextAppState === 'active') {
            // App returned to foreground: refresh queue immediately and resume polling
            if (prevAppState !== 'active') {
              fetchDeliveries();
            }
            startPolling();
          } else {
            // App entered background or inactive state: pause polling timer
            stopPolling();
          }
        })
      : { remove: () => {} };

    return () => {
      isMountedRef.current = false;
      stopPolling();
      subscription.remove();
    };
  }, [fetchDeliveries]);

  const handleStartDelivery = async (delivery: RiderDelivery) => {
    try {
      setProcessingOrderId(delivery.id);
      setFeedbackMessage(null);

      const res = await startRiderDelivery(delivery.id, delivery.status);

      if (!isMountedRef.current) return;

      if (res.success) {
        setFeedbackMessage({
          type: 'success',
          text: `Delivery ${delivery.orderNumber} is now IN TRANSIT! Safe travels.`,
        });
        fetchDeliveries();
      } else {
        setFeedbackMessage({
          type: 'error',
          text: res.message || 'Failed to start delivery transition.',
        });
      }
    } finally {
      if (isMountedRef.current) {
        setProcessingOrderId(null);
      }
    }
  };

  const handleRequestVerifyDelivery = (delivery: RiderDelivery) => {
    setFeedbackMessage(null);
    setVerifyingDelivery(delivery);
  };

  const handleDeliveryVerified = (
    delivery: RiderDelivery,
    _result: VerifyDeliveryCodeResult
  ) => {
    setVerifyingDelivery(null);
    setFeedbackMessage({
      type: 'success',
      text: `Delivery #${delivery.orderNumber} verified & marked DELIVERED! Great job.`,
    });
    fetchDeliveries();
  };

  const handleSignOut = async () => {
    try {
      setSigningOut(true);
      await signOutStaff();
      onSignOut();
    } finally {
      if (isMountedRef.current) {
        setSigningOut(false);
      }
    }
  };

  // Metrics computation
  const readyCount = deliveries.filter((d) => d.status === 'READY_FOR_PICKUP').length;
  const inTransitCount = deliveries.filter((d) => d.status === 'IN_TRANSIT').length;
  const completedCount = deliveries.filter((d) => d.status === 'DELIVERED').length;

  const displayedDeliveries = deliveries.filter((d) => {
    if (activeTab === 'ACTIVE') {
      return d.status === 'READY_FOR_PICKUP' || d.status === 'IN_TRANSIT';
    }
    return d.status === 'DELIVERED';
  });

  return (
    <View style={[styles.container, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      {/* Top Application Bar */}
      <View style={styles.topBar}>
        <View style={styles.brandRow}>
          <Text style={styles.logoEmoji}>🍕</Text>
          <View>
            <View style={styles.titleBadgeRow}>
              <Text style={styles.brandTitle}>AY PIZZA</Text>
              <AYBadge label="COURIER DISPATCH" variant="promo" />
            </View>
            <Text style={styles.staffGreeting}>
              Rider: <Text style={styles.staffName}>{staff.fullName || 'Authorized Courier'}</Text>
            </Text>
          </View>
        </View>

        <TouchableOpacity
          style={styles.signOutBtn}
          onPress={handleSignOut}
          disabled={signingOut}
          accessibilityRole="button"
          accessibilityLabel="Sign out of operations"
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Text style={styles.signOutText}>
            {signingOut ? 'Signing out...' : 'Sign Out'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Metric Counters Banner */}
      <View style={styles.metricsContainer}>
        <View style={styles.metricCard}>
          <Text style={styles.metricNumber}>{readyCount}</Text>
          <Text style={styles.metricLabel}>Ready at Store</Text>
        </View>
        <View style={styles.metricCard}>
          <Text style={[styles.metricNumber, { color: Palette.goldenOrange }]}>
            {inTransitCount}
          </Text>
          <Text style={styles.metricLabel}>In Transit</Text>
        </View>
        <View style={styles.metricCard}>
          <Text style={[styles.metricNumber, { color: Palette.statusSuccess }]}>
            {completedCount}
          </Text>
          <Text style={styles.metricLabel}>Delivered</Text>
        </View>
      </View>

      {/* Filter Tabs */}
      <View style={styles.tabContainer}>
        <TouchableOpacity
          style={[styles.tabButton, activeTab === 'ACTIVE' && styles.tabButtonActive]}
          onPress={() => setActiveTab('ACTIVE')}
          accessibilityRole="tab"
          accessibilityState={{ selected: activeTab === 'ACTIVE' }}
        >
          <Text
            style={[styles.tabButtonText, activeTab === 'ACTIVE' && styles.tabButtonTextActive]}
          >
            Active Deliveries ({readyCount + inTransitCount})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.tabButton, activeTab === 'COMPLETED' && styles.tabButtonActive]}
          onPress={() => setActiveTab('COMPLETED')}
          accessibilityRole="tab"
          accessibilityState={{ selected: activeTab === 'COMPLETED' }}
        >
          <Text
            style={[
              styles.tabButtonText,
              activeTab === 'COMPLETED' && styles.tabButtonTextActive,
            ]}
          >
            Completed ({completedCount})
          </Text>
        </TouchableOpacity>
      </View>

      {/* Status Feedback Notice */}
      {feedbackMessage ? (
        <View
          style={[
            styles.feedbackBanner,
            feedbackMessage.type === 'error'
              ? styles.feedbackBannerError
              : styles.feedbackBannerSuccess,
          ]}
        >
          <Text
            style={[
              styles.feedbackText,
              feedbackMessage.type === 'error'
                ? styles.feedbackTextError
                : styles.feedbackTextSuccess,
            ]}
          >
            {feedbackMessage.text}
          </Text>
          <TouchableOpacity
            onPress={() => setFeedbackMessage(null)}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Text style={styles.dismissText}>✕</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {/* Main Delivery ScrollView */}
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handlePullToRefresh}
            colors={[Palette.primaryRed]}
            tintColor={Palette.primaryRed}
          />
        }
      >
        {loading && !refreshing ? (
          <View style={styles.centerContainer}>
            <ActivityIndicator size="large" color={Palette.primaryRed} />
            <Text style={styles.loadingText}>Syncing Assigned Deliveries...</Text>
          </View>
        ) : displayedDeliveries.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyEmoji}>🛵</Text>
            <Text style={styles.emptyTitle}>
              {activeTab === 'ACTIVE'
                ? 'No Active Deliveries'
                : 'No Completed Deliveries'}
            </Text>
            <Text style={styles.emptySubtitle}>
              {activeTab === 'ACTIVE'
                ? 'You have no deliveries awaiting pickup or in transit. Store counter clerks will assign ready orders to you.'
                : 'Deliveries you complete during your shift will be listed here.'}
            </Text>
            <AYButton
              title="Refresh Queue"
              variant="outline"
              size="sm"
              onPress={handlePullToRefresh}
              style={styles.refreshBtn}
            />
          </View>
        ) : (
          displayedDeliveries.map((delivery) => (
            <RiderDeliveryCard
              key={delivery.id}
              delivery={delivery}
              isProcessing={processingOrderId === delivery.id}
              onStartDelivery={handleStartDelivery}
              onCompleteDelivery={handleRequestVerifyDelivery}
            />
          ))
        )}
      </ScrollView>

      <RiderDeliveryVerificationModal
        key={verifyingDelivery?.id || 'closed'}
        visible={Boolean(verifyingDelivery)}
        delivery={verifyingDelivery}
        onClose={() => setVerifyingDelivery(null)}
        onVerified={handleDeliveryVerified}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Palette.canvasCream,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    backgroundColor: Palette.cardWhite,
    borderBottomWidth: 1,
    borderBottomColor: Palette.borderLight,
    ...Shadows.subtle,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  logoEmoji: {
    fontSize: 28,
  },
  titleBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  brandTitle: {
    ...Typography.sectionTitle,
    color: Palette.primaryRed,
    letterSpacing: 0.5,
  },
  staffGreeting: {
    ...Typography.caption,
    color: Palette.textMuted,
    marginTop: 2,
  },
  staffName: {
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  signOutBtn: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Palette.borderLight,
  },
  signOutText: {
    ...Typography.caption,
    fontWeight: '700',
    color: Palette.textSecondary,
  },
  metricsContainer: {
    flexDirection: 'row',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    gap: Spacing.sm,
  },
  metricCard: {
    flex: 1,
    backgroundColor: Palette.cardWhite,
    borderRadius: Radius.md,
    padding: Spacing.md,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Palette.borderLight,
    ...Shadows.subtle,
  },
  metricNumber: {
    ...Typography.cardTitle,
    fontSize: 20,
    color: Palette.primaryRed,
  },
  metricLabel: {
    ...Typography.caption,
    color: Palette.textMuted,
    marginTop: 2,
    textAlign: 'center',
  },
  tabContainer: {
    flexDirection: 'row',
    paddingHorizontal: Spacing.lg,
    marginBottom: Spacing.sm,
    gap: Spacing.sm,
  },
  tabButton: {
    flex: 1,
    paddingVertical: Spacing.sm,
    alignItems: 'center',
    borderRadius: Radius.sm,
    backgroundColor: Palette.surfaceCream,
    borderWidth: 1,
    borderColor: Palette.borderLight,
  },
  tabButtonActive: {
    backgroundColor: Palette.primaryRed,
    borderColor: Palette.primaryRed,
  },
  tabButtonText: {
    ...Typography.caption,
    fontWeight: '700',
    color: Palette.textSecondary,
  },
  tabButtonTextActive: {
    color: Palette.cardWhite,
  },
  feedbackBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: Spacing.lg,
    marginBottom: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radius.sm,
  },
  feedbackBannerSuccess: {
    backgroundColor: Palette.surfaceCream,
    borderLeftWidth: 4,
    borderLeftColor: Palette.statusSuccess,
  },
  feedbackBannerError: {
    backgroundColor: Palette.statusDangerBg,
    borderLeftWidth: 4,
    borderLeftColor: Palette.primaryRed,
  },
  feedbackText: {
    ...Typography.caption,
    flex: 1,
    lineHeight: 18,
  },
  feedbackTextSuccess: {
    color: Palette.textPrimary,
  },
  feedbackTextError: {
    color: Palette.primaryRed,
    fontWeight: '600',
  },
  dismissText: {
    ...Typography.caption,
    paddingLeft: Spacing.sm,
    color: Palette.textMuted,
  },
  scrollContent: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.xxl,
  },
  centerContainer: {
    paddingVertical: Spacing.xxxl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    ...Typography.caption,
    color: Palette.textMuted,
    marginTop: Spacing.sm,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.xxxl,
    paddingHorizontal: Spacing.xl,
  },
  emptyEmoji: {
    fontSize: 48,
    marginBottom: Spacing.sm,
  },
  emptyTitle: {
    ...Typography.sectionTitle,
    color: Palette.textPrimary,
    marginBottom: Spacing.xs,
  },
  emptySubtitle: {
    ...Typography.caption,
    color: Palette.textMuted,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: Spacing.md,
  },
  refreshBtn: {
    minWidth: 140,
  },
});
