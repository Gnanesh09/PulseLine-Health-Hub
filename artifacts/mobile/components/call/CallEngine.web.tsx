/**
 * Browser preview version: the same call page in a hidden iframe.
 */
import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { apiUrl } from '@/lib/api';
import { ENGINE_PATH, type CallEngineHandle, type CallEngineProps, type EngineMessage } from './types';

export const CallEngine = forwardRef<CallEngineHandle, CallEngineProps>(function CallEngine({ onMessage }, ref) {
  const frame = useRef<HTMLIFrameElement>(null);
  const handler = useRef(onMessage);
  handler.current = onMessage;

  useImperativeHandle(ref, () => ({
    send: (c) => frame.current?.contentWindow?.postMessage({ __pulselineCmd: 1, ...c }, '*'),
  }));

  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      const d = e.data as (EngineMessage & { __pulseline?: number }) | null;
      if (d && d.__pulseline) handler.current(d);
    };
    window.addEventListener('message', on);
    return () => window.removeEventListener('message', on);
  }, []);

  return (
    <iframe
      ref={frame}
      title="PulseLine call"
      src={apiUrl(ENGINE_PATH)}
      allow="microphone; autoplay"
      style={{ position: 'absolute', width: 2, height: 2, opacity: 0.01, border: 0, left: 0, top: 0, pointerEvents: 'none' }}
    />
  );
});
