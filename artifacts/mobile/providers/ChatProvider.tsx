/**
 * The current AI conversation, shared by the Ask tab and the voice screen,
 * so a question asked by voice also shows up in the chat.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { aiChat, getConversation, getListAgentActionsQueryKey, getListConversationsQueryKey, type AiTurn } from '@workspace/api-client-react';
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
  /** Loads a past conversation (chat or call) so you can carry on from it. */
  open: (conversationId: number) => Promise<void>;
  opening: boolean;
  reset: () => void;
};

const ChatContext = createContext<ChatState | null>(null);
let seq = 0;
const nextId = () => `m${++seq}`;

export function ChatProvider({ children }: { children: React.ReactNode }) {
  const { signedIn } = useAuth();
  const [items, setItems] = useState<ChatItem[]>([]);
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [opening, setOpening] = useState(false);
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
      qc.invalidateQueries({ queryKey: getListConversationsQueryKey() });
      qc.invalidateQueries({ queryKey: getListAgentActionsQueryKey({ status: 'pending' }) });
    } catch (e) {
      setItems((prev) => [...prev, { id: nextId(), role: 'assistant', text: errorMessage(e, 'I could not answer that just now. Please try again.') }]);
    } finally {
      setBusy(false);
    }
  }, [qc]);

  const addVoiceTurn = useCallback((turn: AiTurn) => {
    if (turn.conversationId) convRef.current = turn.conversationId;
    setLastTurn(turn);
    setItems((prev) => [
      ...prev,
      ...(turn.transcript ? [{ id: nextId(), role: 'user' as const, text: turn.transcript, voice: true }] : []),
      { id: nextId(), role: 'assistant' as const, text: turn.reply, turn },
    ]);
  }, []);

  const open = useCallback(async (conversationId: number) => {
    setOpening(true);
    try {
      const d = await getConversation(conversationId);
      convRef.current = d.conversation.id;
      setLastTurn(null);
      setItems(
        d.messages
          .filter((m) => m.content.trim())
          .map((m) =>
            m.role === 'user'
              ? { id: nextId(), role: 'user' as const, text: m.content, voice: d.conversation.channel !== 'text' }
              : { id: nextId(), role: 'assistant' as const, text: m.content },
          ),
      );
    } finally {
      setOpening(false);
    }
  }, []);

  const value = useMemo(
    () => ({ items, busy, lastTurn, conversationId: convRef.current, send, addVoiceTurn, open, opening, reset }),
    [items, busy, lastTurn, send, addVoiceTurn, open, opening, reset],
  );
  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
}

export function useChat(): ChatState {
  const ctx = useContext(ChatContext);
  if (!ctx) throw new Error('useChat must be used inside ChatProvider');
  return ctx;
}
