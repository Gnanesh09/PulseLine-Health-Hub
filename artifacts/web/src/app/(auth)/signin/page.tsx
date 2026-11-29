"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { useQueryClient } from "@tanstack/react-query";
import { Building2, Eye, EyeOff, FlaskConical, Loader2, ShieldCheck, User } from "lucide-react";
import {
  getGetSessionQueryKey,
  getListTestPersonasQueryKey,
  useGetSession,
  useListTestPersonas,
  useLogin,
  useTestLogin,
  type Session,
} from "@workspace/api-client-react";
import { landingForSession } from "@/lib/auth";
import { AuthFrame, authInput } from "@/components/patient/AuthFrame";
import { errMsg } from "@/components/patient/kit";

const ROLE_ICON = { patient: User, org_admin: Building2, org_staff: Building2, super_admin: ShieldCheck } as const;

export default function SignInPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const session = useGetSession();
  const isTest = session.data?.mode === "test";
  const personas = useListTestPersonas({ query: { enabled: isTest, queryKey: getListTestPersonasQueryKey() } });

  const enter = async (s: Session) => {
    qc.setQueryData(getGetSessionQueryKey(), s);
    await qc.invalidateQueries();
    router.push(landingForSession(s));
  };
  const login = useLogin({ mutation: { onSuccess: enter, onError: (e) => setError(errMsg(e, "That email and password don't match.")) } });
  const testLogin = useTestLogin({ mutation: { onSuccess: enter, onError: (e) => setError(errMsg(e)) } });

  const submit = (e: FormEvent) => { e.preventDefault(); setError(null); login.mutate({ data: { email, password } }); };

  return (
    <AuthFrame eyebrow="One connected health line" headline="Your records, medicines and care circle — waiting for you.">
      <h1 className="font-domine text-3xl sm:text-4xl font-bold tracking-tight mb-2">Welcome back</h1>
      <p className="text-[15px] text-[#7d7177] mb-8">Patients, hospital teams and PulseLine admins all sign in here.</p>

      {isTest && (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mb-8 rounded-3xl bg-[#fff6db] p-4" data-testid="panel-test-mode">
          <div className="flex items-center gap-2 text-[13px] font-semibold text-[#7a5a00]"><FlaskConical className="h-4 w-4" /> Test mode — enter as anyone, no password</div>
          <div className="mt-3 space-y-2">
            {personas.isLoading && <div className="h-14 rounded-2xl bg-white/60 animate-pulse" />}
            {(personas.data ?? []).map((p) => {
              const Icon = ROLE_ICON[p.role] ?? User;
              return (
                <motion.button key={p.userId} whileTap={{ scale: 0.98 }} disabled={testLogin.isPending} onClick={() => testLogin.mutate({ data: { userId: p.userId } })} className="flex w-full items-center gap-3 rounded-2xl bg-white p-3 text-left hover:shadow-sm transition disabled:opacity-60" data-testid={`button-persona-${p.userId}`}>
                  <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#f53b2a] text-white"><Icon className="h-4 w-4" /></div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[14px] font-semibold truncate">{p.name} <span className="font-normal text-[#7d7177]">· {p.role.replace("_", " ")}</span></div>
                    <div className="text-[12px] text-[#7d7177] truncate">{p.organizationName ? `${p.organizationName} — ` : ""}{p.description}</div>
                  </div>
                  {testLogin.isPending && testLogin.variables?.data.userId === p.userId && <Loader2 className="h-4 w-4 animate-spin text-[#f53b2a]" />}
                </motion.button>
              );
            })}
          </div>
        </motion.div>
      )}

      <form onSubmit={submit} className="space-y-5">
        <label className="block">
          <span className="block text-sm font-medium text-[#5c5158] mb-2">Email</span>
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" className={authInput} data-testid="input-email" />
        </label>
        <label className="block">
          <span className="block text-sm font-medium text-[#5c5158] mb-2">Password</span>
          <div className="relative">
            <input type={show ? "text" : "password"} required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Your password" className={`${authInput} pr-12`} data-testid="input-password" />
            <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-4 top-1/2 -translate-y-1/2 text-[#9b8f95]" aria-label="Toggle password" data-testid="button-toggle-password">{show ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}</button>
          </div>
        </label>
        {error && <div className="rounded-2xl bg-[#fff1ee] px-4 py-3 text-sm text-[#b3241a]" data-testid="text-signin-error">{error}</div>}
        <button type="submit" disabled={login.isPending} className="font-righteous tracking-wide w-full rounded-2xl bg-[#f53b2a] hover:bg-[#e2301f] disabled:opacity-60 text-white py-4 text-base shadow-[0_14px_30px_-14px_rgba(245,59,42,0.8)] transition-colors" data-testid="button-signin">
          {login.isPending ? "Signing in..." : "Sign in"}
        </button>
      </form>

      <div className="mt-8 space-y-2 text-center text-sm text-[#7d7177]">
        <p>New to PulseLine? <Link href="/signup" className="text-[#f53b2a] font-semibold hover:underline" data-testid="link-signup">Create your health line</Link></p>
        <p>Run a hospital, clinic, lab or pharmacy? <Link href="/org/signup" className="text-[#f53b2a] font-semibold hover:underline" data-testid="link-org-signup">Register your organization</Link></p>
      </div>
    </AuthFrame>
  );
}
