import React, { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { login } from '@workspace/api-client-react';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { AppText, Button, Field, Illustration, SheetHeader, useBottomInset, useTopInset } from '@/components/ui';
import { useSessionLogin } from '@/components/auth/useSessionLogin';
import { useColors } from '@/hooks/useColors';
import { space } from '@/constants/layout';

export default function SignIn() {
  const c = useColors();
  const top = useTopInset();
  const bottom = useBottomInset(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const { run, error, busy } = useSessionLogin();
  const canSubmit = email.includes('@') && password.length >= 6;

  return (
    <KeyboardAwareScrollViewCompat
      style={{ flex: 1, backgroundColor: c.canvas }}
      contentContainerStyle={{ paddingTop: top + space.sm, paddingBottom: bottom, paddingHorizontal: space.page, gap: space.xl }}
      keyboardShouldPersistTaps="handled"
    >
      <SheetHeader />
      <View style={{ alignItems: 'center', gap: space.md }}>
        <Illustration name="scan" size={120} />
        <AppText variant="title" align="center">
          Welcome back
        </AppText>
        <AppText variant="body" color="ink3" align="center">
          Sign in to see your Pulse Line.
        </AppText>
      </View>
      <View style={{ gap: space.lg }}>
        <Field
          testID="input-email"
          label="Email"
          icon="mail"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
          autoComplete="email"
          placeholder="you@example.com"
        />
        <Field
          testID="input-password"
          label="Password"
          icon="lock"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete="password"
          placeholder="At least 6 characters"
          error={error}
          onSubmitEditing={() => canSubmit && run(() => login({ email: email.trim(), password }))}
        />
      </View>
      <Button
        testID="button-submit-sign-in"
        label="Sign in"
        loading={busy}
        disabled={!canSubmit}
        onPress={() => run(() => login({ email: email.trim(), password }))}
      />
      <Button label="New here? Create an account" variant="ghost" onPress={() => router.replace('/sign-up')} />
    </KeyboardAwareScrollViewCompat>
  );
}
