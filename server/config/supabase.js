import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL, SUPABASE_KEY } from "./env.js";

export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_KEY);

export const supabase = isSupabaseConfigured
    ? createClient(SUPABASE_URL, SUPABASE_KEY, {
          auth: {
              persistSession: false,
              autoRefreshToken: false,
          },
      })
    : null;

if (!isSupabaseConfigured) {
    console.warn(
        "Warning: Supabase URL or key is missing from .env. Running without database persistence."
    );
}

/**
 * Helper to check if a Supabase error is due to a missing table or relation
 * (so the backend can gracefully fall back before schema.sql is applied).
 */
export function isMissingTableError(error) {
    if (!error) return false;
    const code = String(error.code || "");
    const message = String(error.message || "").toLowerCase();
    return (
        code === "42P01" ||
        code === "PGRST205" ||
        message.includes("does not exist") ||
        message.includes("could not find the table")
    );
}
