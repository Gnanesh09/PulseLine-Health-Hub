/** Turns a login / sign-up / demo response into a signed-in app. */
import { useState } from 'react';
import type { Session } from '@workspace/api-client-react';
import { useAuth } from '@/providers/AuthProvider';
import { errorMessage } from '@/lib/api';
import { haptic } from '@/lib/haptics';

export function useSessionLogin() {
  const { signIn } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(call: () => Promise<Session>) {
    setError(null);
    setBusy(true);
    try {
      const s = await call();
      if (!s.token || !s.user) throw new Error('Sign-in did not return a session.');
      if (s.user.role !== 'patient') throw new Error('This app is for patients. Hospital and admin teams use the web portal.');
      haptic.success();
      await signIn(s.token);
    } catch (e) {
      haptic.error();
      setError(errorMessage(e, 'Could not sign you in.'));
    } finally {
      setBusy(false);
    }
  }

  return { run, error, busy, setError };
}
