import { NextResponse } from "next/server";
import { getAvailableAiCapabilities } from "@/lib/ai/client";
import { isSupabaseConfigured, sbFetch } from "@/lib/storage/supabase-server";

export async function GET() {
  const supabaseConfigured = isSupabaseConfigured();
  let supabaseReachable = false;

  if (supabaseConfigured) {
    try {
      await sbFetch("arautopilot_workspaces?select=id&limit=1");
      supabaseReachable = true;
    } catch {
      supabaseReachable = false;
    }
  }

  return NextResponse.json({
    ok: true,
    service: "arautopilot",
    persistence: supabaseReachable ? "supabase" : "localStorage",
    supabaseConfigured,
    supabaseReachable,
    ai: getAvailableAiCapabilities(),
    timestamp: new Date().toISOString(),
  });
}
