/**
 * AY Pizza Operations Application Root (`ng.aypizza.ops`)
 *
 * Root component for the Operations mobile app.
 * Completely separate from the customer shopping experience.
 *
 * State Machine:
 * 1. CHECKING: Verifying active session and staff role against public.profiles.
 * 2. UNAUTHENTICATED: Showing StaffLoginScreen.
 * 3. AUTHORIZED: Showing StaffLandingScreen (with verified staff profile).
 */

import React, { useState, useEffect, useRef } from 'react';
import {
  StyleSheet,
  View,
  Text,
  ActivityIndicator,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Palette, Typography, Spacing } from '../../theme';
import { supabase } from '../../config/supabase';
import {
  verifyStaffSession,
  signOutStaff,
  StaffProfile,
} from '../../domains/auth/ops-auth-service';
import { StaffLoginScreen } from './StaffLoginScreen';
import { StaffLandingScreen } from './StaffLandingScreen';
import { RiderHomeScreen } from './rider/RiderHomeScreen';
import { KitchenDisplaySystem } from '../KitchenDisplaySystem';
import { kdsService } from '../../domains/kds/kds-service';
import { canAccessKitchenDisplay } from '../../domains/auth/auth-service';

export function OperationsApp() {
  const [isVerifying, setIsVerifying] = useState(true);
  const [activeStaff, setActiveStaff] = useState<StaffProfile | null>(null);
  const [activeWorkspace, setActiveWorkspace] = useState<'default' | 'kds'>('default');
  const requestGenRef = useRef(0);

  const handleKitchenSignOut = async () => {
    try {
      await signOutStaff();
    } finally {
      kdsService.disconnect();
      setActiveStaff(null);
      setActiveWorkspace('default');
    }
  };

  useEffect(() => {
    let isMounted = true;

    // Dismiss native splash screen on mount so Operations UI is visible immediately
    SplashScreen.hideAsync().catch(() => {
      /* Gracefully ignore in web or test environments */
    });

    const runVerification = (showLoading: boolean) => {
      const currentGen = ++requestGenRef.current;
      if (showLoading) {
        setIsVerifying(true);
      }

      verifyStaffSession()
        .then((res) => {
          if (!isMounted || currentGen !== requestGenRef.current) {
            return;
          }
          if (res.status === 'AUTHORIZED') {
            setActiveStaff(res.staff);
          } else {
            setActiveStaff(null);
            setActiveWorkspace('default');
          }
        })
        .catch(() => {
          if (!isMounted || currentGen !== requestGenRef.current) {
            return;
          }
          setActiveStaff(null);
          setActiveWorkspace('default');
        })
        .finally(() => {
          if (!isMounted || currentGen !== requestGenRef.current) {
            return;
          }
          setIsVerifying(false);
        });
    };

    // Initial check on mount: isVerifying is already true, so do not trigger synchronous setState
    runVerification(false);

    // Subscribe to auth state transitions
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (!isMounted) {
        return;
      }

      if (event === 'SIGNED_OUT') {
        // Invalidate in-flight verification requests immediately
        requestGenRef.current += 1;
        kdsService.disconnect();
        setActiveStaff(null);
        setActiveWorkspace('default');
        setIsVerifying(false);
      } else if (event === 'SIGNED_IN' || event === 'USER_UPDATED') {
        runVerification(true);
      }
    });

    return () => {
      isMounted = false;
      requestGenRef.current += 1;
      kdsService.disconnect();
      setActiveWorkspace('default');
      sub?.subscription?.unsubscribe?.();
    };
  }, []);

  if (isVerifying) {
    return (
      <SafeAreaProvider>
        <StatusBar style="dark" />
        <View style={styles.loadingContainer}>
          <Text style={styles.loadingLogo}>🍕</Text>
          <Text style={styles.loadingTitle}>AY PIZZA OPERATIONS</Text>
          <ActivityIndicator size="large" color={Palette.primaryRed} style={styles.spinner} />
          <Text style={styles.loadingSubtitle}>Verifying Staff Authorization...</Text>
        </View>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      {activeStaff ? (
        activeStaff.role === 'rider' ? (
          <>
            <StatusBar style="dark" />
            <RiderHomeScreen
              staff={activeStaff}
              onSignOut={() => {
                setActiveStaff(null);
                setActiveWorkspace('default');
              }}
            />
          </>
        ) : activeStaff.role === 'kitchen' ? (
          <SafeAreaView style={styles.kdsSafeArea} edges={['top', 'left', 'right']}>
            <StatusBar style="light" />
            <KitchenDisplaySystem
              currentRole={activeStaff.role}
              onClose={handleKitchenSignOut}
            />
          </SafeAreaView>
        ) : activeWorkspace === 'kds' && canAccessKitchenDisplay(activeStaff.role) ? (
          <SafeAreaView style={styles.kdsSafeArea} edges={['top', 'left', 'right']}>
            <StatusBar style="light" />
            <KitchenDisplaySystem
              currentRole={activeStaff.role}
              onClose={() => setActiveWorkspace('default')}
            />
          </SafeAreaView>
        ) : (
          <>
            <StatusBar style="dark" />
            <StaffLandingScreen
              staff={activeStaff}
              onOpenKds={() => setActiveWorkspace('kds')}
              onSignOut={() => {
                setActiveStaff(null);
                setActiveWorkspace('default');
              }}
            />
          </>
        )
      ) : (
        <>
          <StatusBar style="dark" />
          <StaffLoginScreen
            onLoginSuccess={(staff) => {
              setActiveStaff(staff);
              setActiveWorkspace('default');
            }}
          />
        </>
      )}
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    backgroundColor: Palette.canvasCream,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xl,
  },
  loadingLogo: {
    fontSize: 48,
    marginBottom: Spacing.xs,
  },
  loadingTitle: {
    ...Typography.sectionTitle,
    color: Palette.primaryRed,
    letterSpacing: 0.5,
    marginBottom: Spacing.lg,
  },
  spinner: {
    marginBottom: Spacing.md,
  },
  loadingSubtitle: {
    ...Typography.body,
    color: Palette.textMuted,
  },
  kdsSafeArea: {
    flex: 1,
    backgroundColor: '#160d07',
  },
});
