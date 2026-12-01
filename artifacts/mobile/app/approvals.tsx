/** Things PulseLine wants to do for you. Nothing happens until you approve. */
import React from 'react';
import { View } from 'react-native';
import { useListAgentActions } from '@workspace/api-client-react';
import { AppText, EmptyState, ErrorState, Screen, SheetHeader, SkeletonList } from '@/components/ui';
import { ActionCard } from '@/components/ai/Cards';
import { space } from '@/constants/layout';

export default function ApprovalsScreen() {
  const pending = useListAgentActions({ status: 'pending' });
  return (
    <Screen
      testID="screen-approvals"
      withTabBar={false}
      header={<SheetHeader title="Waiting for your OK" mode="close" />}
      onRefresh={() => pending.refetch()}
      refreshing={pending.isRefetching}
    >
      <AppText variant="body" color="ink2">
        Reminders, bookings and changes the assistant suggested. Approve the ones you want.
      </AppText>
      {pending.isLoading ? (
        <SkeletonList />
      ) : pending.isError ? (
        <ErrorState onRetry={() => pending.refetch()} />
      ) : !pending.data?.length ? (
        <EmptyState art="ai" title="All clear" body="Nothing is waiting for your approval." />
      ) : (
        <View style={{ gap: space.md }}>
          {pending.data.map((a) => (
            <ActionCard key={a.id} action={a} />
          ))}
        </View>
      )}
    </Screen>
  );
}
