import React, { useEffect } from 'react';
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
