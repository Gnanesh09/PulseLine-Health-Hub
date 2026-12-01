/** Family: people who can see (or help manage) each other's health line. */
import React, { useState } from 'react';
import { View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import {
  getGetPatientHomeQueryKey,
  getListFamilyQueryKey,
  useAddFamilyMember,
  useListFamily,
  useRemoveFamilyMember,
  type FamilyMember,
} from '@workspace/api-client-react';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { AppText, Avatar, Button, Card, Chip, EmptyState, Field, PressableScale, SectionHeader, SheetHeader, SkeletonList, useBottomInset, useTopInset } from '@/components/ui';
import { useColors } from '@/hooks/useColors';
import { errorMessage } from '@/lib/api';
import { haptic } from '@/lib/haptics';
import { confirm } from '@/lib/confirm';
import { initials } from '@/lib/format';
import { space } from '@/constants/layout';

const RELATIONS = ['Parent', 'Spouse', 'Child', 'Sibling', 'Grandparent', 'Other'];

export default function FamilyScreen() {
  const c = useColors();
  const top = useTopInset();
  const bottom = useBottomInset(false);
  const qc = useQueryClient();
  const family = useListFamily();
  const [identifier, setIdentifier] = useState('');
  const [relation, setRelation] = useState('Parent');
  const [permission, setPermission] = useState<'view' | 'manage'>('view');
  const [added, setAdded] = useState<string | null>(null);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: getListFamilyQueryKey() });
    qc.invalidateQueries({ queryKey: getGetPatientHomeQueryKey() });
  };
  const add = useAddFamilyMember({
    mutation: {
      onSuccess: (m) => {
        haptic.success();
        setAdded(`${m.name} added`);
        setIdentifier('');
        refresh();
      },
      onError: () => haptic.error(),
    },
  });
  const remove = useRemoveFamilyMember({ mutation: { onSuccess: refresh } });
  const drop = async (f: FamilyMember) => {
    if (await confirm(`Remove ${f.name}?`, 'They will no longer be linked to your health line.', 'Remove')) remove.mutate({ id: f.id });
  };

  return (
    <KeyboardAwareScrollViewCompat
      style={{ flex: 1, backgroundColor: c.canvas }}
      contentContainerStyle={{ paddingTop: top + space.sm, paddingBottom: bottom, paddingHorizontal: space.page, gap: space.lg }}
      keyboardShouldPersistTaps="handled"
      bottomOffset={40}
    >
      <SheetHeader title="Family" mode="close" />
      {family.isLoading ? (
        <SkeletonList count={2} />
      ) : family.data?.length ? (
        <Card style={{ paddingVertical: space.xs }}>
          {family.data.map((f, i) => (
            <View
              key={f.id}
              testID={`card-family-${f.id}`}
              style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 12, borderBottomWidth: i < family.data!.length - 1 ? 1 : 0, borderBottomColor: c.line }}
            >
              <Avatar label={initials(f.name)} size={42} tone={i % 2 ? 'sun' : 'brand'} />
              <View style={{ flex: 1 }}>
                <AppText variant="bodyStrong" numberOfLines={1}>
                  {f.name}
                </AppText>
                <AppText variant="caption" color="ink3" numberOfLines={1}>
                  {f.relation}
                  {f.age ? ` · ${f.age}` : ''}
                  {f.isCaregiver ? ' · Caregiver' : ''} · {f.permission === 'manage' ? 'Can manage' : 'Can view'}
                </AppText>
              </View>
              <PressableScale testID={`button-remove-family-${f.id}`} hitSlop={8} onPress={() => drop(f)} style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}>
                <Feather name="trash-2" size={16} color={c.ink3} />
              </PressableScale>
            </View>
          ))}
        </Card>
      ) : (
        <EmptyState art="family" title="No family linked yet" body="Link a parent, spouse or child who also uses PulseLine." />
      )}

      <SectionHeader title="Add family" />
      <Field
        testID="input-family-identifier"
        label="Email or PulseLine ID"
        icon="at-sign"
        value={identifier}
        onChangeText={(v) => {
          setIdentifier(v);
          setAdded(null);
        }}
        autoCapitalize="none"
        placeholder="name@example.com or PL-XXXX"
      />
      <View style={{ gap: space.sm }}>
        <AppText variant="label" color="ink2">
          Relation
        </AppText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {RELATIONS.map((r) => (
            <Chip key={r} label={r} active={relation === r} onPress={() => setRelation(r)} testID={`chip-relation-${r}`} />
          ))}
        </View>
      </View>
      <View style={{ gap: space.sm }}>
        <AppText variant="label" color="ink2">
          Access
        </AppText>
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Chip label="Can view" active={permission === 'view'} onPress={() => setPermission('view')} testID="chip-permission-view" />
          <Chip label="Can manage" active={permission === 'manage'} onPress={() => setPermission('manage')} testID="chip-permission-manage" />
        </View>
      </View>
      {add.isError ? (
        <AppText variant="label" color="brandInk">
          {errorMessage(add.error, 'No PulseLine account found with that email or ID.')}
        </AppText>
      ) : added ? (
        <AppText variant="label" style={{ color: c.ok }}>
          {added}
        </AppText>
      ) : null}
      <Button
        testID="button-submit-family"
        label="Add"
        icon="user-plus"
        loading={add.isPending}
        disabled={identifier.trim().length < 3}
        onPress={() => add.mutate({ data: { identifier: identifier.trim(), relation, permission } })}
      />
    </KeyboardAwareScrollViewCompat>
  );
}
