import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, CheckCircle2, CircleHelp, CircleMinus, ExternalLink, GraduationCap, LoaderCircle, Search, ShieldCheck, ShieldAlert, UserRound, XCircle, Wallet, ListChecks, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeading } from "@/components/page-heading";
import { checkUniversityFit, type FitResult, type RequirementCheck } from "@/lib/readiness-research.functions";
import { loadStore } from "@/lib/local-store";
import { track } from "@/lib/track";

type CheckResult = { fit: FitResult; researchedAt: string; pagesRead: number; sources: Array<{ title: string; url: string; snippet: string; pageStatus: string }> };

export const Route = createFileRoute("/readiness-auditor")({
  head: () => ({ meta: [
    { title: "Requirement Checker — UniCompass" },
    { name: "description", content: "Enter your portfolio and a university, and see which admission requirements you meet, which you don't, and what to do next." },
  ] }),
  component: RequirementChecker,
});

const FORM_KEY = "unicompass.requirement-checker.v1";
const EMPTY_UNI = { name: "", program: "", degree: "Bachelor's", intake: "Fall 2027", citizenship: "Uzbekistan" };
const EMPTY_STUDENT = { gpa: "", gradingScale: "", englishTest: "IELTS", englishScore: "", sat: "", act: "", subjects: "", awards: "", projects: "", research: "", activities: "", volunteering: "", portfolio: "", budget: "" };

const LOADING_STEPS = ["Finding the university's official pages…", "Reading admission requirements…", "Comparing them with your portfolio…"];

function RequirementChecker() {
  const runCheck = useServerFn(checkUniversityFit);
  const [uni, setUni] = useState(EMPTY_UNI);
  const [student, setStudent] = useState(EMPTY_STUDENT);
  const [result, setResult] = useState<CheckResult | null>(null);
  const [checkedFor, setCheckedFor] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [step, setStep] = useState(0);

  // Restore the last form, or prefill from the student's saved profile.
  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(FORM_KEY) ?? "null");
      if (saved?.uni && saved?.student) { setUni({ ...EMPTY_UNI, ...saved.uni }); setStudent({ ...EMPTY_STUDENT, ...saved.student }); return; }
    } catch { /* ignore */ }
    const { profile } = loadStore();
    setStudent((s) => ({
      ...s,
      sat: profile.sat_score ? String(profile.sat_score) : s.sat,
      act: profile.act_score ? String(profile.act_score) : s.act,
      gpa: profile.gpa_unweighted ? String(profile.gpa_unweighted) : s.gpa,
      gradingScale: profile.gpa_unweighted ? "4.0 scale" : s.gradingScale,
    }));
    if (profile.intended_majors) setUni((u) => ({ ...u, program: profile.intended_majors.split(/[,;]/)[0].trim() }));
  }, []);
  useEffect(() => {
    try { window.localStorage.setItem(FORM_KEY, JSON.stringify({ uni, student })); } catch { /* storage full or blocked */ }
  }, [uni, student]);
  useEffect(() => {
    if (!loading) return;
    setStep(0);
    const t = window.setInterval(() => setStep((s) => Math.min(s + 1, LOADING_STEPS.length - 1)), 6000);
    return () => window.clearInterval(t);
  }, [loading]);

  const u = (k: keyof typeof uni, v: string) => setUni((p) => ({ ...p, [k]: v }));
  const s = (k: keyof typeof student, v: string) => setStudent((p) => ({ ...p, [k]: v }));
  const hasScores = Boolean(student.gpa.trim() || student.englishScore.trim() || student.sat.trim() || student.act.trim());

  const analyze = async () => {
    if (!uni.name.trim()) { setError("Enter a university name first."); return; }
    if (!hasScores) { setError("Add at least your grades or one test score so there is something to compare."); return; }
    setLoading(true); setError(""); setResult(null);
    try {
      const portfolio: Record<string, string> = {
        "GPA / grades": [student.gpa, student.gradingScale && `(${student.gradingScale})`].filter(Boolean).join(" "),
        "English test": student.englishTest === "Not taken" ? "Not taken yet" : student.englishScore ? `${student.englishTest} ${student.englishScore}` : "",
        "SAT": student.sat, "ACT": student.act,
        "Subjects / coursework": student.subjects, "Awards": student.awards, "Projects / portfolio": student.projects,
        "Research": student.research, "Extracurriculars / leadership": student.activities, "Volunteering": student.volunteering,
        "Other": student.portfolio, "Maximum yearly budget (USD)": student.budget,
      };
      const r = await runCheck({ data: { university: { university: uni.name, program: uni.program, degree: uni.degree, intake: uni.intake, citizenship: uni.citizenship }, portfolio } });
      setResult(r as CheckResult);
      track("requirement_check", { university: uni.name.trim().slice(0, 120), program: uni.program.slice(0, 80), country: uni.citizenship.slice(0, 40), verdict: (r as CheckResult).fit.verdict, chances: (r as CheckResult).fit.competitiveness, pages: (r as CheckResult).pagesRead });
      setCheckedFor(uni.name.trim());
      requestAnimationFrame(() => document.getElementById("checker-result")?.scrollIntoView({ behavior: "smooth", block: "start" }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "The check failed. Please try again.");
    } finally { setLoading(false); }
  };

  return <>
    <PageHeading eyebrow="Requirement checker" title="Do I meet this university's requirements?" description="Enter your portfolio and the university you want. We read its official admissions pages and check every requirement against your scores, grades and documents." />
    <main className="site-width space-y-6 py-8 sm:py-10">
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <section className="tool-panel space-y-4">
          <PanelTitle icon={<GraduationCap className="size-5" />} kicker="Step 1" title="The university you want" text="Be specific: the exact university name and the program you'd apply to." />
          <Field label="University name"><Input value={uni.name} onChange={(e) => u("name", e.target.value)} placeholder="e.g. University of Toronto" /></Field>
          <Field label="Program / major"><Input value={uni.program} onChange={(e) => u("program", e.target.value)} placeholder="e.g. Computer Science" /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Degree level"><select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={uni.degree} onChange={(e) => u("degree", e.target.value)}><option>Bachelor's</option><option>Associate</option><option>Foundation year</option><option>Master's</option><option>PhD</option></select></Field>
            <Field label="Intake"><Input value={uni.intake} onChange={(e) => u("intake", e.target.value)} placeholder="Fall 2027" /></Field>
          </div>
          <Field label="Citizenship"><Input value={uni.citizenship} onChange={(e) => u("citizenship", e.target.value)} /></Field>
        </section>
        <section className="tool-panel space-y-4">
          <PanelTitle icon={<UserRound className="size-5" />} kicker="Step 2" title="Your portfolio" text="Use your real scores. Leave anything you don't have yet blank: it will show as missing, not guessed." />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="GPA / grades"><Input value={student.gpa} onChange={(e) => s("gpa", e.target.value)} placeholder="e.g. 4.8 or 92" /></Field>
            <Field label="Grading scale"><Input value={student.gradingScale} onChange={(e) => s("gradingScale", e.target.value)} placeholder="e.g. out of 5" /></Field>
            <Field label="English test"><select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={student.englishTest} onChange={(e) => s("englishTest", e.target.value)}><option>IELTS</option><option>TOEFL</option><option>Duolingo English Test</option><option>Cambridge (CAE/CPE)</option><option>Not taken</option></select></Field>
            <Field label="English score"><Input value={student.englishScore} onChange={(e) => s("englishScore", e.target.value)} placeholder="e.g. 7.0" disabled={student.englishTest === "Not taken"} /></Field>
            <Field label="SAT"><Input value={student.sat} onChange={(e) => s("sat", e.target.value)} placeholder="e.g. 1450" /></Field>
            <Field label="ACT"><Input value={student.act} onChange={(e) => s("act", e.target.value)} placeholder="optional" /></Field>
          </div>
          <Area label="Subjects and grades" value={student.subjects} onChange={(v) => s("subjects", v)} placeholder="e.g. Math 5, Physics 5, Calculus in grade 11, A-Level Math A*" />
          <Area label="Awards and olympiads" value={student.awards} onChange={(v) => s("awards", v)} placeholder="Name, level (school / regional / national / international), year, result" />
          <Area label="Extracurriculars and leadership" value={student.activities} onChange={(v) => s("activities", v)} placeholder="Clubs, roles, hours per week, results" />
          <details className="rounded-lg border px-3 py-2"><summary className="cursor-pointer text-sm font-medium">More: projects, research, volunteering, budget</summary>
            <div className="mt-3 space-y-4">
              <Area label="Projects / portfolio links" value={student.projects} onChange={(v) => s("projects", v)} placeholder="Projects, GitHub, website, impact" />
              <Area label="Research" value={student.research} onChange={(v) => s("research", v)} placeholder="Topic, your role, publication" />
              <Area label="Volunteering" value={student.volunteering} onChange={(v) => s("volunteering", v)} placeholder="Organization, what you did, impact" />
              <Area label="Anything else" value={student.portfolio} onChange={(v) => s("portfolio", v)} placeholder="Certificates, internships, recommendation letters you have" />
              <Field label="Maximum your family can pay per year (USD)"><Input type="number" min="0" value={student.budget} onChange={(e) => s("budget", e.target.value)} placeholder="e.g. 10000" /></Field>
            </div>
          </details>
        </section>
      </div>

      <div className="flex flex-col items-center gap-2 rounded-xl border bg-card p-5 text-center">
        <Button size="lg" onClick={analyze} disabled={loading || !uni.name.trim()}>
          {loading ? <><LoaderCircle className="mr-2 size-4 animate-spin" />{LOADING_STEPS[step]}</> : <><Search className="mr-2 size-4" />Check my requirements</>}
        </Button>
        <p className="max-w-2xl text-xs text-muted-foreground">Takes about 20–40 seconds. Requirements change every year, so always confirm on the university's own site before applying.</p>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </div>

      {result && <Result result={result} university={checkedFor} sat={student.sat} />}
    </main>
  </>;
}

const VERDICT = {
  meets: { label: "You meet the minimum requirements", icon: ShieldCheck, cls: "border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200" },
  mostly: { label: "You meet most requirements", icon: ShieldCheck, cls: "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200" },
  not_yet: { label: "You don't meet the requirements yet", icon: ShieldAlert, cls: "border-red-500/40 bg-red-500/10 text-red-800 dark:text-red-200" },
  unknown: { label: "Not enough information to decide", icon: CircleHelp, cls: "border-border bg-muted text-foreground" },
} as const;

const STATUS = {
  meets: { label: "Meets", icon: CheckCircle2, cls: "text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border-emerald-500/30" },
  below: { label: "Below", icon: XCircle, cls: "text-red-700 dark:text-red-300 bg-red-500/10 border-red-500/30" },
  missing: { label: "Missing", icon: AlertTriangle, cls: "text-amber-700 dark:text-amber-300 bg-amber-500/10 border-amber-500/30" },
  not_required: { label: "Not required", icon: CircleMinus, cls: "text-muted-foreground bg-muted border-border" },
  unknown: { label: "Unclear", icon: CircleHelp, cls: "text-muted-foreground bg-muted border-border" },
} as const;

function Result({ result, university, sat }: { result: CheckResult; university: string; sat: string }) {
  const { fit } = result;
  const v = VERDICT[fit.verdict];
  const counts = (["meets", "below", "missing"] as const).map((k) => [k, fit.requirements.filter((r) => r.status === k).length] as const);
  const satWeak = fit.requirements.some((r) => /sat/i.test(r.name) && (r.status === "below" || r.status === "missing"));
  return <section id="checker-result" className="space-y-5 scroll-mt-24">
    <div className={`rounded-xl border p-5 ${v.cls}`}>
      <div className="flex items-start gap-3"><v.icon className="mt-0.5 size-6 shrink-0" /><div>
        <p className="text-xs font-semibold uppercase tracking-wide opacity-80">{university}</p>
        <h2 className="text-xl font-semibold">{v.label}</h2>
        {fit.verdict_text && <p className="mt-1 text-sm">{fit.verdict_text}</p>}
        <p className="mt-2 text-xs opacity-80">{counts.map(([k, n]) => `${n} ${STATUS[k].label.toLowerCase()}`).join(" · ")} · read {result.pagesRead} official page{result.pagesRead === 1 ? "" : "s"} · {new Date(result.researchedAt).toLocaleDateString()}</p>
      </div></div>
    </div>

    <div className="tool-panel">
      <h3 className="mb-3 flex items-center gap-2 text-lg font-semibold"><ListChecks className="size-5 text-primary" />Requirement by requirement</h3>
      <ul className="divide-y">
        {fit.requirements.map((r, i) => <RequirementRow key={i} r={r} />)}
      </ul>
      {result.pagesRead === 0 && <p className="mt-3 flex items-start gap-2 rounded-lg bg-muted p-3 text-xs text-muted-foreground"><AlertTriangle className="mt-0.5 size-4 shrink-0" />We couldn't open the university's pages this time, so every requirement above comes from general knowledge. Treat them as a starting point and confirm each one on the official site.</p>}
    </div>

    <div className="grid gap-4 md:grid-cols-2">
      <div className="tool-panel">
        <h3 className="mb-2 flex items-center gap-2 font-semibold"><Sparkles className="size-5 text-primary" />Your chances: {fit.competitiveness === "Unknown" ? "unclear" : fit.competitiveness}</h3>
        <p className="text-sm text-muted-foreground">{fit.competitiveness_reason || "Not enough data on admitted students."}</p>
        {fit.strengths.length > 0 && <><p className="mt-3 text-sm font-medium">What works in your favour</p><ul className="mt-1 list-disc space-y-1 pl-5 text-sm">{fit.strengths.map((x, i) => <li key={i}>{x}</li>)}</ul></>}
      </div>
      <div className="tool-panel">
        <h3 className="mb-2 flex items-center gap-2 font-semibold"><Wallet className="size-5 text-primary" />Cost and aid</h3>
        <dl className="space-y-1.5 text-sm">
          <div><dt className="inline text-muted-foreground">Yearly cost: </dt><dd className="inline font-medium">{fit.affordability.cost || "Not found"}</dd></div>
          <div><dt className="inline text-muted-foreground">Aid for internationals: </dt><dd className="inline">{fit.affordability.aid || "Not found"}</dd></div>
          <div><dt className="inline text-muted-foreground">Fits your budget: </dt><dd className="inline font-medium">{fit.affordability.fits_budget === "yes" ? "Yes" : fit.affordability.fits_budget === "no" ? "No, you'd need aid" : "Unclear"}</dd></div>
        </dl>
        {fit.affordability.note && <p className="mt-2 text-xs text-muted-foreground">{fit.affordability.note}</p>}
      </div>
    </div>

    {fit.next_steps.length > 0 && <div className="tool-panel">
      <h3 className="mb-3 font-semibold">What to do next</h3>
      <ol className="space-y-2">{fit.next_steps.map((x, i) => <li key={i} className="flex gap-3 text-sm"><span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{i + 1}</span><span>{x}</span></li>)}</ol>
      {(satWeak || (!sat.trim() && fit.requirements.some((r) => /sat/i.test(r.name) && r.status !== "not_required"))) && (
        <a href="https://www.sigmasat.site/?utm_source=unicompass&utm_medium=requirement_checker" target="_blank" rel="noreferrer" className="mt-4 flex items-center justify-between gap-3 rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm hover:bg-primary/10">
          <span><span className="font-semibold">Need a higher SAT?</span> Practice 1,300+ official questions and full adaptive tests free on SigmaSAT.</span>
          <ExternalLink className="size-4 shrink-0 text-primary" />
        </a>
      )}
    </div>}

    {result.sources.length > 0 && <details className="rounded-lg border p-3">
      <summary className="cursor-pointer text-sm font-medium">Pages we checked ({result.sources.length})</summary>
      <ul className="mt-3 space-y-2">{result.sources.map((src, i) => <li key={src.url + i} className="text-sm"><a href={src.url} target="_blank" rel="noreferrer" className="text-primary underline underline-offset-4">{src.title || src.url}</a><span className="text-xs text-muted-foreground"> · {src.pageStatus === "read" ? "read" : src.pageStatus === "search-link" ? "search link" : "couldn't open"}</span></li>)}</ul>
    </details>}
    <p className="text-xs text-muted-foreground">This is guidance, not an admissions decision. Requirements change; confirm each one on the university's official website before you apply or pay any fee.</p>
  </section>;
}

function RequirementRow({ r }: { r: RequirementCheck }) {
  const st = STATUS[r.status];
  return <li className="grid gap-2 py-3 sm:grid-cols-[9rem_1fr_7rem] sm:items-start">
    <p className="font-medium">{r.name}</p>
    <div className="text-sm">
      <p><span className="text-muted-foreground">Required: </span>{r.required}</p>
      <p><span className="text-muted-foreground">You: </span>{r.yours}</p>
      {r.note && <p className="mt-1 text-xs text-muted-foreground">{r.note}</p>}
      {r.source_url && <a href={r.source_url} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs text-primary underline underline-offset-4">Official source <ExternalLink className="size-3" /></a>}
    </div>
    <span className={`inline-flex w-fit items-center gap-1 rounded-full border px-2 py-1 text-xs font-medium sm:justify-self-end ${st.cls}`}><st.icon className="size-3.5" />{st.label}</span>
  </li>;
}

function PanelTitle({ icon, kicker, title, text }: { icon: React.ReactNode; kicker: string; title: string; text: string }) {
  return <div className="flex items-start gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">{icon}</span><div><p className="text-xs font-semibold uppercase tracking-wide text-primary">{kicker}</p><h2 className="mt-1 text-xl font-semibold">{title}</h2><p className="mt-1 text-sm text-muted-foreground">{text}</p></div></div>;
}
function Field({ label, children }: { label: string; children: React.ReactNode }) { return <label className="block space-y-1.5"><span className="text-sm font-medium">{label}</span>{children}</label>; }
function Area({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder: string }) {
  return <Field label={label}><textarea className="min-h-16 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} /></Field>;
}
