import React, { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { signupPatient } from '@workspace/api-client-react';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { AppText, Button, Field, Illustration, SheetHeader, useBottomInset, useTopInset } from '@/components/ui';
import { useSessionLogin } from '@/components/auth/useSessionLogin';
import { useColors } from '@/hooks/useColors';
import { space } from '@/constants/layout';

export default function SignUp() {
  const c = useColors();
  const top = useTopInset();
  const bottom = useBottomInset(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const { run, error, busy } = useSessionLogin();
  const canSubmit = name.trim().length > 1 && email.includes('@') && password.length >= 6;

  const submit = () =>
    run(() =>
      signupPatient({ name: name.trim(), email: email.trim(), password, ...(phone.trim() ? { phone: phone.trim() } : {}) }),
    );

  return (
    <KeyboardAwareScrollViewCompat
      style={{ flex: 1, backgroundColor: c.canvas }}
      contentContainerStyle={{ paddingTop: top + space.sm, paddingBottom: bottom, paddingHorizontal: space.page, gap: space.xl }}
      keyboardShouldPersistTaps="handled"
    >
      <SheetHeader />
      <View style={{ alignItems: 'center', gap: space.md }}>
        <Illustration name="heart" size={110} />
        <AppText variant="title" align="center">
          Create your PulseLine
        </AppText>
        <AppText variant="body" color="ink3" align="center">
          You get a PulseLine ID that any hospital can scan.
        </AppText>
      </View>
      <View style={{ gap: space.lg }}>
        <Field testID="input-name" label="Full name" icon="user" value={name} onChangeText={setName} placeholder="As on your ID" autoComplete="name" />
        <Field
          testID="input-email"
          label="Email"
          icon="mail"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
          placeholder="you@example.com"
        />
        <Field testID="input-phone" label="Phone (optional)" icon="phone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="+91" />
        <Field
          testID="input-password"
          label="Password"
          icon="lock"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          placeholder="At least 6 characters"
          error={error}
        />
      </View>
      <Button testID="button-submit-sign-up" label="Create account" loading={busy} disabled={!canSubmit} onPress={submit} />
      <Button label="I already have an account" variant="ghost" onPress={() => router.replace('/sign-in')} />
    </KeyboardAwareScrollViewCompat>
  );
}
