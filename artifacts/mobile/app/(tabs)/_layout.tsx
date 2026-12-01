import React, { useEffect } from 'react';
import { router } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { useGetSession } from '@workspace/api-client-react';
import { FloatingTabBar } from '@/components/navigation/FloatingTabBar';
import { useAuth } from '@/providers/AuthProvider';
import colors from '@/constants/colors';

/** Tabs: Home, Pulse Line, Ask AI (centre), Records, Care. */
export default function TabLayout() {
  const { signOut } = useAuth();
  const session = useGetSession();

  // Token expired, account removed, or not a patient: back to the welcome screen.
  useEffect(() => {
    const s = session.data;
    if (s && (!s.user || s.user.role !== 'patient')) signOut();
    // New account: collect the basics first, same as the web app.
    else if (s?.user && !s.user.onboardingComplete) router.replace('/onboarding');
  }, [session.data, signOut]);

  return (
    <Tabs
      tabBar={(props) => <FloatingTabBar {...props} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.light.canvas } }}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="timeline" />
      <Tabs.Screen name="ai" />
      <Tabs.Screen name="records" />
      <Tabs.Screen name="care" />
    </Tabs>
  );
}
