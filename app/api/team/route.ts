import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

const createManagerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8, "Password must be at least 8 characters"),
  full_name: z.string().trim().min(2).max(120),
});

export async function POST(req: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceKey) {
    return NextResponse.json(
      {
        error:
          "Server-side SUPABASE_SERVICE_ROLE_KEY is not configured. Add it to .env.local (never prefix with NEXT_PUBLIC_).",
      },
      { status: 503 },
    );
  }

  const authHeader = req.headers.get("authorization") ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  if (!token) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: callerAuth, error: authErr } = await admin.auth.getUser(token);
  if (authErr || !callerAuth.user) {
    return NextResponse.json({ error: "Invalid session" }, { status: 401 });
  }

  const { data: callerProfile } = await admin
    .from("profiles")
    .select("role,is_active")
    .eq("id", callerAuth.user.id)
    .maybeSingle();

  if (
    !callerProfile ||
    callerProfile.role !== "owner" ||
    !callerProfile.is_active
  ) {
    return NextResponse.json(
      { error: "Owner access required" },
      { status: 403 },
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = createManagerSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input" },
      { status: 400 },
    );
  }

  const { data: created, error: createErr } = await admin.auth.admin.createUser(
    {
      email: parsed.data.email,
      password: parsed.data.password,
      email_confirm: true,
      user_metadata: { full_name: parsed.data.full_name },
    },
  );

  if (createErr || !created.user) {
    return NextResponse.json(
      { error: createErr?.message ?? "Failed to create auth user" },
      { status: 400 },
    );
  }

  const { error: profileErr } = await admin.from("profiles").insert({
    id: created.user.id,
    full_name: parsed.data.full_name,
    role: "manager",
    is_active: true,
  });

  if (profileErr) {
    return NextResponse.json({ error: profileErr.message }, { status: 400 });
  }

  return NextResponse.json(
    {
      id: created.user.id,
      full_name: parsed.data.full_name,
      role: "manager",
      is_active: true,
    },
    { status: 201 },
  );
}

