/** Past chats and calls with PulseLine. Tap one to carry on from it. */
import React from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useListConversations } from '@workspace/api-client-react';
import { AppText, Card, EmptyState, ErrorState, Screen, SheetHeader, SkeletonList } from '@/components/ui';
import { useChat } from '@/providers/ChatProvider';
import { useColors } from '@/hooks/useColors';
import { relativeDay, time } from '@/lib/format';
import { space } from '@/constants/layout';

const CHANNEL: Record<string, { label: string; icon: keyof typeof Feather.glyphMap }> = {
  text: { label: 'Chat', icon: 'message-circle' },
  voice: { label: 'Voice', icon: 'mic' },
  call: { label: 'Call', icon: 'phone' },
  doctor: { label: 'Doctor', icon: 'user' },
};

export default function ConversationsScreen() {
  const c = useColors();
  const list = useListConversations();
  const { open, opening, reset } = useChat();

  const toChat = () => (router.canGoBack() ? router.back() : router.replace('/ai'));
  const pick = async (id: number) => {
    await open(id).catch(() => undefined);
    toChat();
  };

  return (
    <Screen
      testID="screen-conversations"
      withTabBar={false}
      header={<SheetHeader title="Past conversations" mode="close" />}
      onRefresh={() => list.refetch()}
      refreshing={list.isRefetching}
    >
      <Card
        testID="button-new-conversation"
        onPress={() => {
          reset();
          toChat();
        }}
        style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}
      >
        <Feather name="edit-3" size={18} color={c.brandInk} />
        <AppText variant="bodyStrong" color="brandInk">
          Start a new chat
        </AppText>
      </Card>
      {list.isLoading ? (
        <SkeletonList />
      ) : list.isError ? (
        <ErrorState onRetry={() => list.refetch()} />
      ) : !list.data?.length ? (
        <EmptyState art="ai" title="No conversations yet" body="Your chats and calls with PulseLine will show up here." />
      ) : (
        <View style={{ gap: space.sm }}>
          {list.data
            .filter((x) => x.channel !== 'doctor')
            .map((x) => {
              const ch = CHANNEL[x.channel] ?? CHANNEL.text!;
              return (
                <Card key={x.id} testID={`conversation-${x.id}`} onPress={opening ? undefined : () => pick(x.id)} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                  <View style={{ width: 40, height: 40, borderRadius: 14, backgroundColor: x.channel === 'call' ? c.brandSoft : c.subtle, alignItems: 'center', justifyContent: 'center' }}>
                    <Feather name={ch.icon} size={17} color={x.channel === 'call' ? c.brandInk : c.ink2} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppText variant="bodyStrong" numberOfLines={1}>
                      {x.title || 'Conversation'}
                    </AppText>
                    <AppText variant="caption" color="ink3">
                      {ch.label} · {relativeDay(x.updatedAt)}, {time(x.updatedAt)}
                    </AppText>
                  </View>
                  <Feather name="chevron-right" size={18} color={c.ink3} />
                </Card>
              );
            })}
        </View>
      )}
    </Screen>
  );
}
