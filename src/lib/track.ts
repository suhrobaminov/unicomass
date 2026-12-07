// Anonymous usage events for the admin panel. Never blocks or breaks the UI.
import { supabase } from "@/integrations/supabase/client";

export type UsageKind = "report_generated" | "requirement_check" | "major_assessment" | "visit";

const VISITOR_KEY = "unicompass.visitor";

function visitorId(): string {
  try {
    let id = window.localStorage.getItem(VISITOR_KEY);
    if (!id) {
      id = (crypto.randomUUID?.() ?? Math.random().toString(36).slice(2)).slice(0, 36);
      window.localStorage.setItem(VISITOR_KEY, id);
    }
    return id;
  } catch {
    return "unknown";
  }
}

export function track(kind: UsageKind, detail: Record<string, string | number | boolean | null> = {}) {
  if (typeof window === "undefined") return;
  // Untyped on purpose: usage_events isn't in the generated types.
  const client = supabase as unknown as { from: (t: string) => { insert: (row: unknown) => PromiseLike<unknown> } };
  void Promise.resolve(client.from("usage_events").insert({ kind, visitor: visitorId(), detail })).catch(() => undefined);
}

/** One "visit" per visitor per day. */
export function trackVisit() {
  try {
    const key = "unicompass.visit." + new Date().toISOString().slice(0, 10);
    if (window.localStorage.getItem(key)) return;
    window.localStorage.setItem(key, "1");
  } catch {
    return;
  }
  track("visit", { path: window.location.pathname });
}
