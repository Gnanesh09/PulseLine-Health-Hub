/** Ask tab: chat with the PulseLine care assistant. */
import React from 'react';
import { FlatList, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { useListAgentActions } from '@workspace/api-client-react';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { AppText, Chip, IconButton, KeyMissingNote, useBottomInset, useTopInset } from '@/components/ui';
import { ChatWelcome } from '@/components/ai/ChatWelcome';
import { Composer } from '@/components/ai/Composer';
import { MessageBubble, TypingDots } from '@/components/ai/MessageBubble';
import { useChat } from '@/providers/ChatProvider';
import { useKeyboardVisible } from '@/hooks/useKeyboardVisible';
import { useColors } from '@/hooks/useColors';
import { space } from '@/constants/layout';

export default function AskScreen() {
  const c = useColors();
  const top = useTopInset();
  const withBar = useBottomInset(true);
  const kb = useKeyboardVisible();
  const { items, busy, lastTurn, send, reset } = useChat();
  const pending = useListAgentActions({ status: 'pending' });
  const waiting = pending.data?.length ?? 0;
  const openVoice = () => router.push('/voice');
  const reversed = [...items].reverse();
  const suggestions = !busy && lastTurn?.suggestions?.length ? lastTurn.suggestions.slice(0, 4) : [];

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: c.canvas }}>
      <View style={{ paddingTop: top + space.sm, paddingHorizontal: space.page, paddingBottom: space.sm, flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <View style={{ flex: 1 }}>
          <AppText variant="label" color="ink3">
            Care assistant
          </AppText>
          <AppText variant="display" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
            Ask PulseLine
          </AppText>
        </View>
        <IconButton testID="button-approvals" size={40} icon="check-square" badge={waiting || undefined} onPress={() => router.push('/approvals')} />
        <IconButton testID="button-phone-calls" size={40} icon="phone-call" onPress={() => router.push('/calls')} />
        <IconButton testID="button-history" size={40} icon="clock" onPress={() => router.push('/conversations')} />
        {items.length ? <IconButton testID="button-new-chat" size={40} icon="edit-3" onPress={reset} /> : null}
      </View>

      {items.length === 0 ? (
        <ScrollView contentContainerStyle={{ padding: space.page, paddingTop: space.sm }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <ChatWelcome onAsk={send} onVoice={openVoice} />
        </ScrollView>
      ) : (
        <FlatList
          testID="list-chat"
          data={reversed}
          inverted
          keyExtractor={(m) => m.id}
          renderItem={({ item }) => <MessageBubble item={item} />}
          contentContainerStyle={{ padding: space.page, gap: space.md }}
          ListHeaderComponent={busy ? <TypingDots /> : undefined}
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        />
      )}

      <View style={{ paddingHorizontal: space.page, paddingBottom: kb ? space.sm : withBar - space.xl + space.sm, gap: space.sm }}>
        {lastTurn?.keyMissing?.length ? <KeyMissingNote keys={lastTurn.keyMissing} /> : null}
        {suggestions.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }} keyboardShouldPersistTaps="handled">
            {suggestions.map((s, i) => (
              <Chip key={s} label={s} onPress={() => send(s)} testID={`suggestion-${i}`} />
            ))}
          </ScrollView>
        ) : null}
        <Composer onSend={send} onVoice={openVoice} busy={busy} />
      </View>
    </KeyboardAvoidingView>
  );
}
