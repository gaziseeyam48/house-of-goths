import { createClient } from "@supabase/supabase-js";
// Fallback values let CI build the UI before credentials are provisioned. Real use requires .env.local.
export const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "https://placeholder.supabase.co", process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "placeholder-anon-key");
