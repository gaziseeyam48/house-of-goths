"use client";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

export function AuthGate({ children }: { children: React.ReactNode }) {
  const router = useRouter(); const pathname = usePathname(); const [ready, setReady] = useState(false);
  useEffect(() => { let mounted = true; async function verify() { const { data: { user } } = await supabase.auth.getUser(); if (!user) { router.replace(`/login?next=${encodeURIComponent(pathname)}`); return; } const { data: profile } = await supabase.from("profiles").select("is_active").eq("id", user.id).maybeSingle(); if (!profile?.is_active) { await supabase.auth.signOut(); router.replace("/login?reason=inactive"); return; } if (mounted) setReady(true); } verify(); const { data: listener } = supabase.auth.onAuthStateChange(() => verify()); return () => { mounted = false; listener.subscription.unsubscribe(); }; }, [pathname, router]);
  if (!ready) return <main className="auth-loading">Checking your access…</main>;
  return <>{children}</>;
}
