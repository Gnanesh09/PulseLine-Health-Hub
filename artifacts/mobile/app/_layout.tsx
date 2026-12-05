import '@/lib/api';
import React, { useEffect } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { AuthProvider, useAuth } from '@/providers/AuthProvider';
import { ChatProvider } from '@/providers/ChatProvider';
import { fontAssets } from '@/constants/typography';
import colors from '@/constants/colors';

SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 30_000 },
  },
});

/**
 * Route map
 *  (auth)/      welcome, sign-in, sign-up      (signed out only)
 *  (tabs)/      Home, Pulse, Ask AI, Records, Care
 *  records/     record detail + upload sheet
 *  care/        book a slot at one hospital
 *  profile/     Pulse card, details, edit
 *  medicines, nudges, sos, voice              (full-screen flows)
 *  onboarding   first-time setup questions (opened from the tabs when not finished)
 */
function RootNav({ fontsReady }: { fontsReady: boolean }) {
  const { ready, signedIn } = useAuth();

  useEffect(() => {
    if (ready && fontsReady) SplashScreen.hideAsync();
  }, [ready, fontsReady]);

  if (!ready || !fontsReady) return null;

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.light.canvas }, animation: 'slide_from_right' }}>
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
        <Stack.Screen name="records/[id]" />
        <Stack.Screen name="records/new" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="care/[id]" />
        <Stack.Screen name="profile/index" />
        <Stack.Screen name="profile/edit" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="medicines" />
        <Stack.Screen name="nudges" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="sos" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="voice" options={{ presentation: 'fullScreenModal', animation: 'fade' }} />
        <Stack.Screen name="voice-steps" options={{ presentation: 'fullScreenModal', animation: 'fade' }} />
        <Stack.Screen name="conversations" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="approvals" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="calls/index" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="calls/[id]" />
        <Stack.Screen name="calls/schedule" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="schedule-new" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="family" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="medicine-edit" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="records/edit" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="care/request" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="onboarding" options={{ animation: 'fade', gestureEnabled: false }} />
      </Stack.Protected>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="(auth)" options={{ animation: 'fade' }} />
      </Stack.Protected>
      <Stack.Screen name="+not-found" />
    </Stack>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(fontAssets);
  const fontsReady = fontsLoaded || !!fontError;

  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <ChatProvider>
              <GestureHandlerRootView style={{ flex: 1 }}>
                <KeyboardProvider>
                  <StatusBar style="dark" />
                  <RootNav fontsReady={fontsReady} />
                </KeyboardProvider>
              </GestureHandlerRootView>
            </ChatProvider>
          </AuthProvider>
        </QueryClientProvider>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}
