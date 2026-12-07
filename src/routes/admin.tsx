import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loader2, RefreshCw, ShieldAlert, Users, MessageSquare, LogOut, Activity, BarChart3, FileText, ClipboardCheck, Compass, Eye, Check, Trash2, Copy, Search, Database } from "lucide-react";
import setupSql from "../../supabase/migrations/20261207120000_admin_panel.sql?raw";

const ADMIN_EMAIL = "suhrobaminov067@gmail.com";

type Feedback = { id: number; category: string; message: string; created_at: string; status?: string };
type Profile = { user_id: string; full_name: string | null; region: string | null; sat_score: number | null; act_score: number | null; gpa_unweighted: number | null; gpa_weighted: number | null; graduation_year: number | null; intended_majors: string | null; created_at: string; updated_at: string };
type UsageEvent = { id: number; created_at: string; kind: string; visitor: string | null; detail: Record<string, unknown> };
type Tab = "overview" | "activity" | "users" | "feedback";

// Tables outside the generated types.
const db = supabase as unknown as { from: (t: string) => any };

export const Route = createFileRoute("/admin")({
  head: () => ({ meta: [{ title: "Admin — UniCompass" }, { name: "robots", content: "noindex, nofollow" }] }),
  component: AdminPage,
});

const KIND_LABEL: Record<string, string> = {
  report_generated: "University list",
  requirement_check: "Requirement check",
  major_assessment: "Major test",
  visit: "Visit",
};
const VERDICT_LABEL: Record<string, string> = { meets: "Meets", mostly: "Mostly meets", not_yet: "Doesn't meet yet", unknown: "Unclear" };

function AdminPage() {
  const [checking, setChecking] = useState(true);
  const [authorized, setAuthorized] = useState(false);
  const [email, setEmail] = useState("");
  const [tab, setTab] = useState<Tab>("overview");
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [profileTotal, setProfileTotal] = useState(0);
  const [feedback, setFeedback] = useState<Feedback[]>([]);
  const [events, setEvents] = useState<UsageEvent[]>([]);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    const since = new Date(Date.now() - 30 * 86400_000).toISOString();
    const [profileResult, feedbackResult, eventResult] = await Promise.all([
      supabase.from("profiles").select("user_id,full_name,region,sat_score,act_score,gpa_unweighted,gpa_weighted,graduation_year,intended_majors,created_at,updated_at", { count: "exact" }).order("updated_at", { ascending: false }).limit(1000),
      db.from("site_feedback").select("*").order("created_at", { ascending: false }).limit(500),
      db.from("usage_events").select("id,created_at,kind,visitor,detail").gte("created_at", since).order("created_at", { ascending: false }).limit(10000),
    ]);
    const errs: string[] = [];
    if (profileResult.error) errs.push(`Profiles: ${profileResult.error.message}`);
    else { setProfiles((profileResult.data || []) as Profile[]); setProfileTotal(profileResult.count ?? profileResult.data?.length ?? 0); }
    if (feedbackResult.error) errs.push(`Feedback: ${feedbackResult.error.message}`);
    else setFeedback((feedbackResult.data || []) as Feedback[]);
    if (eventResult.error) {
      if (/usage_events|does not exist|schema cache/i.test(eventResult.error.message)) setNeedsSetup(true);
      else errs.push(`Activity: ${eventResult.error.message}`);
    } else { setNeedsSetup(false); setEvents((eventResult.data || []) as UsageEvent[]); }
    if (errs.length) setError(errs.join(" · "));
    setLoading(false);
  }, []);

  useEffect(() => {
    let alive = true;
    supabase.auth.getUser().then(({ data, error: authError }) => {
      if (!alive) return;
      const userEmail = data.user?.email || "";
      setEmail(userEmail);
      setAuthorized(!authError && userEmail.toLowerCase() === ADMIN_EMAIL);
      setChecking(false);
    });
    return () => { alive = false; };
  }, []);
  useEffect(() => { if (authorized) void loadData(); }, [authorized, loadData]);

  async function signOut() {
    await supabase.auth.signOut();
    window.location.assign("/");
  }

  if (checking) return <main className="grid min-h-[65vh] place-items-center"><Loader2 className="h-6 w-6 animate-spin" /></main>;
  if (!authorized) return <main className="mx-auto flex min-h-[65vh] max-w-lg flex-col items-center justify-center px-6 text-center"><ShieldAlert className="h-12 w-12 text-destructive" /><h1 className="mt-4 text-2xl font-semibold">Admin access only</h1><p className="mt-2 text-muted-foreground">Sign in with the UniCompass administrator account.</p><div className="mt-6 flex gap-3"><Link to="/auth"><Button>Sign in</Button></Link><Link to="/"><Button variant="outline">Home</Button></Link></div></main>;

  const newFeedback = feedback.filter((f) => (f.status ?? "new") === "new").length;
  const TABS: Array<[Tab, string, React.ComponentType<{ className?: string }>, number?]> = [
    ["overview", "Overview", BarChart3],
    ["activity", "Activity", Activity],
    ["users", "Students", Users, profileTotal],
    ["feedback", "Feedback", MessageSquare, newFeedback],
  ];

  return <main className="min-h-[65vh] bg-background px-4 py-8 md:px-8"><div className="mx-auto max-w-7xl">
    <header className="mb-6 grid gap-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
      <div><p className="text-sm text-muted-foreground">UniCompass / private</p><h1 className="font-display text-3xl font-semibold">Admin panel</h1><p className="mt-1 text-sm text-muted-foreground">Signed in as {email}</p></div>
      <div className="flex gap-2"><Button variant="outline" onClick={() => void loadData()} disabled={loading}><RefreshCw className={loading ? "mr-2 h-4 w-4 animate-spin" : "mr-2 h-4 w-4"} />Refresh</Button><Button variant="outline" onClick={signOut}><LogOut className="mr-2 h-4 w-4" />Sign out</Button></div>
    </header>
    <nav className="mb-6 flex gap-1 overflow-x-auto rounded-lg border bg-card p-1" aria-label="Admin sections">
      {TABS.map(([id, label, Icon, badge]) => <button key={id} onClick={() => setTab(id)} className={`inline-flex shrink-0 items-center gap-2 rounded-md px-4 py-2 text-sm font-medium transition-colors ${tab === id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-secondary hover:text-foreground"}`}><Icon className="h-4 w-4" />{label}{badge ? <span className={`rounded-full px-1.5 text-xs ${tab === id ? "bg-primary-foreground/20" : "bg-secondary"}`}>{badge}</span> : null}</button>)}
    </nav>
    {error && <div role="alert" className="mb-6 rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm">Some data couldn't load: {error}</div>}
    {needsSetup && <SetupCard />}
    {tab === "overview" && <Overview events={events} profileTotal={profileTotal} feedback={feedback} profiles={profiles} />}
    {tab === "activity" && <ActivityTab events={events} />}
    {tab === "users" && <UsersTab profiles={profiles} />}
    {tab === "feedback" && <FeedbackTab feedback={feedback} setFeedback={setFeedback} />}
  </div></main>;
}

function SetupCard() {
  const [copied, setCopied] = useState(false);
  return <section className="mb-6 rounded-lg border border-amber-500/40 bg-amber-500/5 p-5">
    <h2 className="flex items-center gap-2 text-lg font-semibold"><Database className="h-5 w-5" />One-time setup needed for activity stats</h2>
    <p className="mt-1 text-sm text-muted-foreground">Open your Supabase project → <b>SQL Editor</b> → New query, paste this, and press <b>Run</b>. Then refresh this page.</p>
    <div className="mt-3 flex gap-2"><Button size="sm" onClick={() => { void navigator.clipboard.writeText(setupSql); setCopied(true); setTimeout(() => setCopied(false), 2000); }}><Copy className="mr-2 h-4 w-4" />{copied ? "Copied" : "Copy SQL"}</Button></div>
    <pre className="mt-3 max-h-56 overflow-auto rounded-md bg-secondary/60 p-3 text-xs">{setupSql}</pre>
  </section>;
}

const dayKey = (d: string | Date) => new Date(d).toISOString().slice(0, 10);
const countBy = <T,>(items: T[], key: (x: T) => string | null | undefined) => {
  const m = new Map<string, number>();
  for (const x of items) { const k = key(x)?.trim(); if (k) m.set(k, (m.get(k) ?? 0) + 1); }
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
};

function Overview({ events, profileTotal, feedback, profiles }: { events: UsageEvent[]; profileTotal: number; feedback: Feedback[]; profiles: Profile[] }) {
  const stats = useMemo(() => {
    const now = Date.now();
    const within = (e: UsageEvent, days: number) => now - Date.parse(e.created_at) < days * 86400_000;
    const visitors = (days: number) => new Set(events.filter((e) => within(e, days)).map((e) => e.visitor)).size;
    const kind = (k: string, days = 30) => events.filter((e) => e.kind === k && within(e, days)).length;
    const days = Array.from({ length: 14 }, (_, i) => dayKey(new Date(now - (13 - i) * 86400_000)));
    const perDay = days.map((d) => ({
      day: d,
      visitors: new Set(events.filter((e) => dayKey(e.created_at) === d).map((e) => e.visitor)).size,
      actions: events.filter((e) => e.kind !== "visit" && dayKey(e.created_at) === d).length,
    }));
    const checks = events.filter((e) => e.kind === "requirement_check");
    return {
      today: visitors(1), week: visitors(7), month: visitors(30),
      reports: kind("report_generated"), checks: kind("requirement_check"), majors: kind("major_assessment"),
      perDay,
      topUnis: countBy(checks, (e) => String(e.detail.university ?? "")).slice(0, 8),
      verdicts: countBy(checks, (e) => VERDICT_LABEL[String(e.detail.verdict)] ?? null),
      topMajors: countBy(events.filter((e) => e.kind !== "visit"), (e) => String(e.detail.major ?? e.detail.program ?? e.detail.top ?? "")).slice(0, 8),
      newSignups: profiles.filter((p) => now - Date.parse(p.created_at) < 7 * 86400_000).length,
    };
  }, [events, profiles]);
  const max = Math.max(1, ...stats.perDay.map((d) => d.visitors));
  return <div className="space-y-6">
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <Stat icon={Eye} label="Visitors" value={stats.week} sub={`${stats.today} today · ${stats.month} in 30 days`} />
      <Stat icon={Users} label="Accounts" value={profileTotal} sub={`+${stats.newSignups} this week`} />
      <Stat icon={ClipboardCheck} label="Requirement checks" value={stats.checks} sub="last 30 days" />
      <Stat icon={FileText} label="University lists" value={stats.reports} sub={`${stats.majors} major tests · 30 days`} />
    </div>
    <section className="rounded-lg border bg-card p-5">
      <h2 className="font-semibold">Last 14 days</h2>
      <p className="text-xs text-muted-foreground">Bars: unique visitors · number: tools used</p>
      <div className="mt-4 flex h-40 items-end gap-1.5">
        {stats.perDay.map((d) => <div key={d.day} className="flex flex-1 flex-col items-center gap-1" title={`${d.day}: ${d.visitors} visitors, ${d.actions} tool uses`}>
          <span className="text-[10px] text-muted-foreground">{d.actions || ""}</span>
          <div className="w-full rounded-t bg-primary/80" style={{ height: `${(d.visitors / max) * 100}%`, minHeight: d.visitors ? 4 : 1 }} />
          <span className="text-[10px] text-muted-foreground">{d.day.slice(8)}</span>
        </div>)}
      </div>
    </section>
    <div className="grid gap-4 lg:grid-cols-3">
      <TopList title="Most-checked universities" rows={stats.topUnis} empty="No requirement checks yet." />
      <TopList title="Requirement check results" rows={stats.verdicts} empty="No results yet." />
      <TopList title="Popular majors" rows={stats.topMajors} empty="No data yet." />
    </div>
    {feedback.some((f) => (f.status ?? "new") === "new") && <p className="text-sm text-muted-foreground"><MessageSquare className="mr-1 inline h-4 w-4" />{feedback.filter((f) => (f.status ?? "new") === "new").length} new feedback message(s) waiting in the Feedback tab.</p>}
  </div>;
}

function Stat({ icon: Icon, label, value, sub }: { icon: React.ComponentType<{ className?: string }>; label: string; value: number; sub: string }) {
  return <div className="rounded-lg border bg-card p-5"><div className="flex items-center gap-2 text-sm text-muted-foreground"><Icon className="h-4 w-4" />{label}</div><p className="mt-2 text-3xl font-semibold tabular-nums">{value.toLocaleString()}</p><p className="text-xs text-muted-foreground">{sub}</p></div>;
}

function TopList({ title, rows, empty }: { title: string; rows: Array<[string, number]>; empty: string }) {
  const max = Math.max(1, ...rows.map((r) => r[1]));
  return <section className="rounded-lg border bg-card p-5">
    <h2 className="mb-3 font-semibold">{title}</h2>
    {rows.length === 0 ? <p className="text-sm text-muted-foreground">{empty}</p> : <ul className="space-y-2">{rows.map(([name, n]) => <li key={name} className="text-sm"><div className="flex justify-between gap-2"><span className="truncate">{name}</span><span className="tabular-nums text-muted-foreground">{n}</span></div><div className="mt-1 h-1.5 rounded bg-secondary"><div className="h-1.5 rounded bg-primary" style={{ width: `${(n / max) * 100}%` }} /></div></li>)}</ul>}
  </section>;
}

function ActivityTab({ events }: { events: UsageEvent[] }) {
  const [kind, setKind] = useState("all");
  const list = events.filter((e) => e.kind !== "visit" && (kind === "all" || e.kind === kind)).slice(0, 300);
  return <section className="overflow-hidden rounded-lg border bg-card">
    <div className="flex flex-wrap items-center justify-between gap-3 border-b p-5">
      <div><h2 className="text-xl font-semibold">Recent activity</h2><p className="text-sm text-muted-foreground">What students did on the site in the last 30 days. Anonymous.</p></div>
      <select className="h-9 rounded-md border border-input bg-background px-3 text-sm" value={kind} onChange={(e) => setKind(e.target.value)}>
        <option value="all">All tools</option><option value="requirement_check">Requirement checks</option><option value="report_generated">University lists</option><option value="major_assessment">Major tests</option>
      </select>
    </div>
    {list.length === 0 ? <p className="p-5 text-sm text-muted-foreground">Nothing yet.</p> : <ul className="divide-y">{list.map((e) => {
      const d = e.detail;
      const Icon = e.kind === "requirement_check" ? ClipboardCheck : e.kind === "major_assessment" ? Compass : FileText;
      const text = e.kind === "requirement_check" ? `${d.university ?? "?"}${d.program ? ` · ${d.program}` : ""} → ${VERDICT_LABEL[String(d.verdict)] ?? "?"}${d.chances ? ` (${d.chances})` : ""}`
        : e.kind === "report_generated" ? `${d.schools ?? 0} schools${d.major ? ` for ${d.major}` : ""}${d.sat ? ` · SAT ${d.sat}` : ""}${d.top ? ` · top: ${d.top}` : ""}`
        : `${d.profile ?? ""}${d.top ? ` → ${d.top}` : ""}`;
      return <li key={e.id} className="flex items-start gap-3 px-5 py-3 text-sm"><Icon className="mt-0.5 h-4 w-4 shrink-0 text-primary" /><div className="min-w-0 flex-1"><p className="font-medium">{KIND_LABEL[e.kind] ?? e.kind}</p><p className="truncate text-muted-foreground">{text}</p></div><time className="shrink-0 text-xs text-muted-foreground">{new Date(e.created_at).toLocaleString()}</time></li>;
    })}</ul>}
  </section>;
}

function UsersTab({ profiles }: { profiles: Profile[] }) {
  const [q, setQ] = useState("");
  const list = profiles.filter((p) => !q || [p.full_name, p.region, p.intended_majors].some((x) => x?.toLowerCase().includes(q.toLowerCase())));
  return <section className="overflow-hidden rounded-lg border bg-card">
    <div className="flex flex-wrap items-center justify-between gap-3 border-b p-5">
      <div><h2 className="text-xl font-semibold">Students</h2><p className="text-sm text-muted-foreground">Profiles saved by signed-in users. Guests keep their data on their own device.</p></div>
      <div className="relative"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" /><Input className="w-64 pl-8" placeholder="Search name, region, major" value={q} onChange={(e) => setQ(e.target.value)} /></div>
    </div>
    {list.length === 0 ? <p className="p-5 text-sm text-muted-foreground">No students found.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-left text-sm"><thead className="bg-secondary/60"><tr>{["Name", "Region", "SAT", "ACT", "GPA", "Graduation", "Intended major", "Joined", "Updated"].map((x) => <th key={x} className="px-4 py-3 font-medium">{x}</th>)}</tr></thead><tbody>{list.map((p) => <tr key={p.user_id} className="border-t"><td className="px-4 py-3 font-medium">{p.full_name || "Not provided"}</td><td className="px-4 py-3">{p.region || "—"}</td><td className="px-4 py-3">{p.sat_score ?? "—"}</td><td className="px-4 py-3">{p.act_score ?? "—"}</td><td className="px-4 py-3">{p.gpa_unweighted ?? p.gpa_weighted ?? "—"}</td><td className="px-4 py-3">{p.graduation_year ?? "—"}</td><td className="max-w-56 truncate px-4 py-3">{p.intended_majors || "—"}</td><td className="px-4 py-3">{new Date(p.created_at).toLocaleDateString()}</td><td className="px-4 py-3">{new Date(p.updated_at).toLocaleDateString()}</td></tr>)}</tbody></table></div>}
  </section>;
}

function FeedbackTab({ feedback, setFeedback }: { feedback: Feedback[]; setFeedback: (f: Feedback[]) => void }) {
  const [show, setShow] = useState<"new" | "done" | "all">("new");
  const [busy, setBusy] = useState<number | null>(null);
  const [err, setErr] = useState("");
  const list = feedback.filter((f) => show === "all" || (f.status ?? "new") === show);
  async function setStatus(f: Feedback, status: string) {
    setBusy(f.id); setErr("");
    const { error } = await db.from("site_feedback").update({ status }).eq("id", f.id);
    if (error) setErr(error.message.includes("status") ? "Run the one-time setup SQL first." : error.message);
    else setFeedback(feedback.map((x) => (x.id === f.id ? { ...x, status } : x)));
    setBusy(null);
  }
  async function remove(f: Feedback) {
    if (!window.confirm("Delete this feedback permanently?")) return;
    setBusy(f.id); setErr("");
    const { error } = await db.from("site_feedback").delete().eq("id", f.id);
    if (error) setErr(error.message); else setFeedback(feedback.filter((x) => x.id !== f.id));
    setBusy(null);
  }
  return <section className="overflow-hidden rounded-lg border bg-card">
    <div className="flex flex-wrap items-center justify-between gap-3 border-b p-5">
      <div><h2 className="text-xl font-semibold">Feedback</h2><p className="text-sm text-muted-foreground">Messages sent from the website.</p></div>
      <div className="flex gap-1 rounded-md border p-1">{(["new", "done", "all"] as const).map((s) => <button key={s} onClick={() => setShow(s)} className={`rounded px-3 py-1 text-sm capitalize ${show === s ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>{s}</button>)}</div>
    </div>
    {err && <p role="alert" className="border-b bg-destructive/5 px-5 py-2 text-sm text-destructive">{err}</p>}
    {list.length === 0 ? <p className="p-5 text-sm text-muted-foreground">Nothing here.</p> : <div className="divide-y">{list.map((item) => <article key={item.id} className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-2"><span className="rounded-full bg-secondary px-3 py-1 text-xs font-medium">{item.category}</span><time className="text-xs text-muted-foreground">{new Date(item.created_at).toLocaleString()}</time></div>
      <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-relaxed">{item.message}</p>
      <div className="mt-3 flex gap-2">
        {(item.status ?? "new") === "new"
          ? <Button size="sm" variant="outline" disabled={busy === item.id} onClick={() => void setStatus(item, "done")}><Check className="mr-1 h-4 w-4" />Mark done</Button>
          : <Button size="sm" variant="outline" disabled={busy === item.id} onClick={() => void setStatus(item, "new")}>Mark as new</Button>}
        <Button size="sm" variant="ghost" disabled={busy === item.id} onClick={() => void remove(item)}><Trash2 className="mr-1 h-4 w-4" />Delete</Button>
      </div>
    </article>)}</div>}
  </section>;
}
