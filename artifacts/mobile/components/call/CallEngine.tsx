/**
 * Hidden WebView that runs the live call (iOS and Android).
 * React Native in Expo Go can't stream mic audio or play audio as it arrives,
 * but the WebView's browser engine can, so the website's call code runs here.
 */
import React, { forwardRef, useImperativeHandle, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView, type WebViewMessageEvent, type WebViewProps } from 'react-native-webview';
import { apiUrl } from '@/lib/api';
import { ENGINE_PATH, type CallEngineHandle, type CallEngineProps, type EngineMessage } from './types';

// The library's class typings don't line up with React 19's JSX types; same component, plain props type.
const Web = WebView as unknown as React.ComponentType<WebViewProps & { ref?: React.Ref<WebView> }>;

export const CallEngine = forwardRef<CallEngineHandle, CallEngineProps>(function CallEngine({ onMessage }, ref) {
  const web = useRef<WebView>(null);
  useImperativeHandle(ref, () => ({
    send: (c) => web.current?.injectJavaScript(`window.__pulselineCall && window.__pulselineCall(${JSON.stringify(c)}); true;`),
  }));
  return (
    <View pointerEvents="none" style={styles.hidden}>
      <Web
        ref={web}
        source={{ uri: apiUrl(ENGINE_PATH) }}
        originWhitelist={['*']}
        javaScriptEnabled
        mediaCapturePermissionGrantType="grant"
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        onMessage={(e: WebViewMessageEvent) => {
          try {
            onMessage(JSON.parse(e.nativeEvent.data) as EngineMessage);
          } catch {
            /* not ours */
          }
        }}
        style={styles.web}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  hidden: { position: 'absolute', width: 2, height: 2, opacity: 0.01, left: 0, top: 0, overflow: 'hidden' },
  web: { width: 2, height: 2, backgroundColor: 'transparent' },
});
