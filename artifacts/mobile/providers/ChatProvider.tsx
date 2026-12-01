/**
 * The current AI conversation, shared by the Ask tab and the voice screen,
 * so a question asked by voice also shows up in the chat.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { aiChat, type AiTurn } from '@workspace/api-client-react';
import type { ChatItem } from '@/components/ai/MessageBubble';
import { useAuth } from '@/providers/AuthProvider';
import { errorMessage } from '@/lib/api';

type ChatState = {
  items: ChatItem[];
  busy: boolean;
  lastTurn: AiTurn | null;
  conversationId: number | undefined;
  send: (text: string) => Promise<void>;
  addVoiceTurn: (turn: AiTurn) => void;
  reset: () => void;
};

const ChatContext = createContext<ChatState | null>(null);
let seq = 0;
const nextId = () => `m${++seq}`;

export function ChatProvider({ children }: { children: React.ReactNode }) {
  const { signedIn } = useAuth();
  const [items, setItems] = useState<ChatItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [lastTurn, setLastTurn] = useState<AiTurn | null>(null);
  const convRef = useRef<number | undefined>(undefined);

  const reset = useCallback(() => {
    setItems([]);
    setLastTurn(null);
    convRef.current = undefined;
  }, []);

  useEffect(() => {
    if (!signedIn) reset();
  }, [signedIn, reset]);

  const send = useCallback(async (text: string) => {
    setItems((prev) => [...prev, { id: nextId(), role: 'user', text }]);
    setBusy(true);
    try {
      const turn = await aiChat({ message: text, conversationId: convRef.current, mode: 'text' });
      if (turn.conversationId) convRef.current = turn.conversationId;
      setLastTurn(turn);
      setItems((prev) => [...prev, { id: nextId(), role: 'assistant', text: turn.reply, turn }]);
    } catch (e) {
      setItems((prev) => [...prev, { id: nextId(), role: 'assistant', text: errorMessage(e, 'I could not answer that just now. Please try again.') }]);
    } finally {
      setBusy(false);
    }
  }, []);

  const addVoiceTurn = useCallback((turn: AiTurn) => {
    if (turn.conversationId) convRef.current = turn.conversationId;
    setLastTurn(turn);
    setItems((prev) => [
      ...prev,
      ...(turn.transcript ? [{ id: nextId(), role: 'user' as const, text: turn.transcript, voice: true }] : []),
      { id: nextId(), role: 'assistant' as const, text: turn.reply, turn },
    ]);
  }, []);

  const value = useMemo(
    () => ({ items, busy, lastTurn, conversationId: convRef.current, send, addVoiceTurn, reset }),
    [items, busy, lastTurn, send, addVoiceTurn, reset],
  );
  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
}

export function useChat(): ChatState {
  const ctx = useContext(ChatContext);
  if (!ctx) throw new Error('useChat must be used inside ChatProvider');
  return ctx;
}
