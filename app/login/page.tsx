"use client";

import { FormEvent, Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabase";

function LoginForm() {
  const router = useRouter();
  const query = useSearchParams();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (data.user) router.replace("/");
    });
  }, [router]);

  async function signIn(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    const f = new FormData(e.currentTarget);
    const { error } = await supabase.auth.signInWithPassword({
      email: String(f.get("email")),
      password: String(f.get("password")),
    });
    setBusy(false);
    if (error) {
      setMessage(error.message);
      return;
    }
    router.replace(query.get("next") || "/");
  }

  return (
    <main className="login">
      <form className="card form" onSubmit={signIn}>
        <p className="brand">
          House of Goths<small>Business manager</small>
        </p>
        <div>
          <h1>Sign in</h1>
          <p className="hint">Use the account created by the business owner.</p>
        </div>
        <div className="field">
          <label>Email</label>
          <input name="email" type="email" autoComplete="email" required />
        </div>
        <div className="field">
          <label>Password</label>
          <input
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </div>
        <button className="primary" disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
        {query.get("reason") === "inactive" && (
          <p className="error">This account is inactive. Contact the owner.</p>
        )}
        {message && <p className="error">{message}</p>}
      </form>
    </main>
  );
}

export default function Login() {
  return (
    <Suspense fallback={<main className="auth-loading">Loading…</main>}>
      <LoginForm />
    </Suspense>
  );
}
