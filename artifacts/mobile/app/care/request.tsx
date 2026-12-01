/** Tell a hospital what is happening. The AI checks how urgent it is and writes a short brief for them. */
import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import {
  getGetPatientHomeQueryKey,
  getListMyCareRequestsQueryKey,
  useCreateCareRequest,
  useListOrganizations,
  type CareRequest,
} from '@workspace/api-client-react';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { AppText, Button, Card, Chip, Field, Illustration, SheetHeader, Skeleton, useBottomInset, useTopInset } from '@/components/ui';
import { TriageCard } from '@/components/ai/Cards';
import { useColors } from '@/hooks/useColors';
import { errorMessage } from '@/lib/api';
import { haptic } from '@/lib/haptics';
import { space } from '@/constants/layout';

export default function NewCareRequest() {
  const c = useColors();
  const top = useTopInset();
  const bottom = useBottomInset(false);
  const qc = useQueryClient();
  const orgs = useListOrganizations();
  const [message, setMessage] = useState('');
  const [orgId, setOrgId] = useState<number | undefined>(undefined);
  const [result, setResult] = useState<CareRequest | null>(null);

  const create = useCreateCareRequest({
    mutation: {
      onSuccess: (r) => {
        haptic.success();
        setResult(r);
        qc.invalidateQueries({ queryKey: getListMyCareRequestsQueryKey() });
        qc.invalidateQueries({ queryKey: getGetPatientHomeQueryKey() });
      },
      onError: () => haptic.error(),
    },
  });

  return (
    <KeyboardAwareScrollViewCompat
      style={{ flex: 1, backgroundColor: c.canvas }}
      contentContainerStyle={{ paddingTop: top + space.sm, paddingBottom: bottom, paddingHorizontal: space.page, gap: space.lg }}
      keyboardShouldPersistTaps="handled"
      bottomOffset={40}
    >
      <SheetHeader title={result ? 'Request sent' : 'Ask a hospital'} subtitle={result?.organizationName ? `To ${result.organizationName}` : undefined} mode="close" />
      {result ? (
        <View testID="result-care" style={{ gap: space.lg }}>
          <View style={{ alignItems: 'center' }}>
            <Illustration name="care" size={140} />
          </View>
          {result.triage ? (
            <TriageCard triage={result.triage} />
          ) : (
            <Card tone="subtle">
              <AppText variant="label" color="ink2">
                The urgency check is still running. The hospital has your message.
              </AppText>
            </Card>
          )}
          {result.aiBrief ? (
            <Card style={{ gap: 4 }}>
              <AppText variant="overline" color="ink3">
                What the hospital sees
              </AppText>
              <AppText variant="label" color="ink2">
                {result.aiBrief}
              </AppText>
            </Card>
          ) : null}
          {result.triage?.urgency === 'emergency' ? (
            <Button testID="button-care-sos" label="Send SOS now" icon="alert-triangle" onPress={() => router.replace('/sos')} />
          ) : null}
          <Button testID="button-dismiss-result" label="Done" variant="outline" onPress={() => router.back()} />
        </View>
      ) : (
        <>
          <Field
            testID="input-care-message"
            label="What is happening?"
            value={message}
            onChangeText={setMessage}
            multiline
            placeholder="e.g. Fever for three days and a bad cough at night"
          />
          <View style={{ gap: space.sm }}>
            <AppText variant="label" color="ink2">
              Hospital
            </AppText>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -space.page }} contentContainerStyle={{ gap: space.sm, paddingHorizontal: space.page }}>
              <Chip label="Any hospital" active={orgId === undefined} onPress={() => setOrgId(undefined)} testID="chip-org-any" />
              {orgs.isLoading ? <Skeleton width={110} height={36} radius={18} /> : null}
              {(orgs.data ?? []).map((o) => (
                <Chip key={o.id} label={o.name} active={orgId === o.id} onPress={() => setOrgId(o.id)} testID={`chip-org-${o.id}`} />
              ))}
            </ScrollView>
          </View>
          {create.isError ? (
            <AppText variant="label" color="brandInk">
              {errorMessage(create.error, 'Could not send. Please try again.')}
            </AppText>
          ) : null}
          <Button
            testID="button-send-care"
            label={create.isPending ? 'Checking urgency' : 'Send'}
            icon="send"
            loading={create.isPending}
            disabled={!message.trim()}
            onPress={() => create.mutate({ data: { message: message.trim(), ...(orgId ? { organizationId: orgId } : {}) } })}
          />
        </>
      )}
    </KeyboardAwareScrollViewCompat>
  );
}
