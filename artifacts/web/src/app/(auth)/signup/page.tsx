"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { getGetSessionQueryKey, useSignupPatient } from "@workspace/api-client-react";
import { AuthFrame, authInput } from "@/components/patient/AuthFrame";
import { errMsg } from "@/components/patient/kit";

export default function SignUpPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const [f, setF] = useState({ name: "", email: "", phone: "", password: "" });
  const [error, setError] = useState<string | null>(null);
  const signup = useSignupPatient({
    mutation: {
      onSuccess: async (s) => { qc.setQueryData(getGetSessionQueryKey(), s); await qc.invalidateQueries(); router.push("/onboarding"); },
      onError: (e) => setError(errMsg(e)),
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault(); setError(null);
    if (f.password.length < 6) { setError("Password needs at least 6 characters."); return; }
    signup.mutate({ data: { name: f.name, email: f.email, phone: f.phone || undefined, password: f.password } });
  };
  const field = (k: keyof typeof f, label: string, type: string, placeholder: string, required = true) => (
    <label className="block">
      <span className="block text-sm font-medium text-[#5c5158] mb-2">{label}</span>
      <input type={type} required={required} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} placeholder={placeholder} className={authInput} data-testid={`input-${k}`} />
    </label>
  );

  return (
    <AuthFrame eyebrow="For you and the people you care for" headline="One line for every report, prescription and visit.">
      <h1 className="font-domine text-3xl sm:text-4xl font-bold tracking-tight mb-2">Start your health line</h1>
      <p className="text-[15px] text-[#7d7177] mb-8">Takes a minute. Then we&apos;ll ask a few gentle questions.</p>
      <form onSubmit={submit} className="space-y-4">
        {field("name", "Full name", "text", "Priya Sharma")}
        {field("email", "Email", "email", "you@example.com")}
        {field("phone", "Phone (optional)", "tel", "+91 98xxx xxxxx", false)}
        {field("password", "Password", "password", "At least 6 characters")}
        {error && <div className="rounded-2xl bg-[#fff1ee] px-4 py-3 text-sm text-[#b3241a]" data-testid="text-signup-error">{error}</div>}
        <button type="submit" disabled={signup.isPending} className="font-righteous tracking-wide w-full rounded-2xl bg-[#f53b2a] hover:bg-[#e2301f] disabled:opacity-60 text-white py-4 text-base shadow-[0_14px_30px_-14px_rgba(245,59,42,0.8)]" data-testid="button-signup">
          {signup.isPending ? "Creating..." : "Create account"}
        </button>
      </form>
      <div className="mt-8 space-y-2 text-center text-sm text-[#7d7177]">
        <p>Already on PulseLine? <Link href="/signin" className="text-[#f53b2a] font-semibold hover:underline" data-testid="link-signin">Sign in</Link></p>
        <p>Registering a hospital or clinic? <Link href="/org/signup" className="text-[#f53b2a] font-semibold hover:underline" data-testid="link-org-signup">Organization sign-up</Link></p>
      </div>
    </AuthFrame>
  );
}
