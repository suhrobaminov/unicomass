import { createServerFn } from "@tanstack/react-start";

type ResearchInput = {
  university: string;
  program: string;
  degree: string;
  intake: string;
  citizenship: string;
};

const decode = (value: string) => value
  .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'")
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#x2F;/g, "/");

const stripHtml = (html: string) => decode(html
  .replace(/<script[\s\S]*?<\/script>/gi, " ")
  .replace(/<style[\s\S]*?<\/style>/gi, " ")
  .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
  .replace(/<[^>]+>/g, " ")
  .replace(/\s+/g, " ")).trim();

function isOfficialish(url: string, university: string) {
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (!/^https?:$/.test(new URL(url).protocol) || /duckduckgo|google\.|bing\.|wikipedia|reddit|youtube|facebook|instagram|linkedin|commonapp|collegeboard/.test(host)) return false;
    const words = university.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(w => w.length > 3 && !["university", "college", "institute", "technology"].includes(w));
    return host.endsWith(".edu") || host.endsWith(".ac.uk") || host.endsWith(".edu.au") || host.endsWith(".ca") || words.some(w => host.includes(w));
  } catch { return false; }
}

function validateResearchInput(raw: unknown): ResearchInput {
    const d = raw as Partial<ResearchInput>;
    if (!d || typeof d.university !== "string" || d.university.trim().length < 2) throw new Error("Enter a university name.");
    return {
      university: d.university.trim().slice(0, 160),
      program: typeof d.program === "string" ? d.program.trim().slice(0, 160) : "",
      degree: typeof d.degree === "string" ? d.degree.slice(0, 40) : "Bachelor's",
      intake: typeof d.intake === "string" ? d.intake.slice(0, 60) : "",
      citizenship: typeof d.citizenship === "string" ? d.citizenship.slice(0, 80) : "",
    };
}

type Source = { title: string; url: string; snippet: string; pageStatus: string; pageText?: string };

/** Searches the web for the university's official admissions pages and reads them. */
async function runResearch(data: ResearchInput, keepText = false) {
    const query = [
      '"' + data.university + '"',
      data.program,
      data.degree,
      data.intake,
      data.citizenship ? data.citizenship + " international applicant" : "international applicant",
      "admission requirements official university",
    ].filter(Boolean).join(" ");
    const universityTerms = data.university.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/)
      .filter(word => word.length > 2 && !["the", "and", "university", "college", "institute", "of", "at"].includes(word));
    const isRelevantResult = (item: { title: string; url: string; snippet: string }) => {
      try {
        const parsed = new URL(item.url);
        const titleAndHost = (item.title + " " + parsed.hostname).toLowerCase();
        const allText = (titleAndHost + " " + item.snippet).toLowerCase();
        if (!universityTerms.length) return false;
        const strongMatches = universityTerms.filter(word => titleAndHost.includes(word)).length;
        const anyMatches = universityTerms.filter(word => allText.includes(word)).length;
        return strongMatches >= 1 && anyMatches >= Math.min(2, universityTerms.length);
      } catch { return false; }
    };
    const results: Array<{ title: string; url: string; snippet: string }> = [];
    const providers = [
      {
        name: "DuckDuckGo",
        url: "https://html.duckduckgo.com/html/?q=" + encodeURIComponent(query),
        parse: (html: string) => {
          const found: Array<{ title: string; url: string; snippet: string }> = [];
          const blocks = html.match(/<div class="result[^"]*"[^]*?(?=<div class="result[^"]*"|$)/gi) ?? [];
          for (const block of blocks) {
            const link = block.match(/<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([^]*?)<\/a>/i);
            if (!link) continue;
            let url = decode(link[1]);
            try {
              const parsed = new URL(url, "https://html.duckduckgo.com");
              if (parsed.hostname.includes("duckduckgo.com") && parsed.searchParams.has("uddg")) url = parsed.searchParams.get("uddg")!;
            } catch { continue; }
            const snippet = block.match(/<(?:a|div)[^>]+class="result__snippet"[^>]*>([^]*?)<\/(?:a|div)>/i);
            found.push({ title: stripHtml(link[2]).slice(0, 180), url, snippet: stripHtml(snippet?.[1] ?? "").slice(0, 500) });
          }
          return found;
        },
      },
      {
        name: "Bing RSS",
        url: "https://www.bing.com/search?format=rss&q=" + encodeURIComponent(query),
        parse: (xml: string) => {
          const found: Array<{ title: string; url: string; snippet: string }> = [];
          for (const item of xml.match(/<item>[\s\S]*?<\/item>/gi) ?? []) {
            const title = item.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? "";
            const link = item.match(/<link>([\s\S]*?)<\/link>/i)?.[1] ?? "";
            const description = item.match(/<description>([\s\S]*?)<\/description>/i)?.[1] ?? "";
            const url = decode(link.replace(/<!\[CDATA\[|\]\]>/g, "").trim());
            if (url) found.push({ title: stripHtml(title).slice(0, 180), url, snippet: stripHtml(description).slice(0, 500) });
          }
          return found;
        },
      },
    ];
    let providerErrors: string[] = [];
    const tavilyKey = process.env.TAVILY_API_KEY?.trim();
    if (tavilyKey) {
      try {
        const tavilyResponse = await fetch("https://api.tavily.com/search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            api_key: tavilyKey,
            query,
            search_depth: "basic",
            max_results: 10,
            include_answer: false,
            include_raw_content: false,
          }),
          signal: AbortSignal.timeout(7000),
        });
        if (!tavilyResponse.ok) {
          providerErrors.push("Tavily Search API HTTP " + tavilyResponse.status);
        } else {
          const payload = await tavilyResponse.json() as {
            results?: Array<{ title?: string; url?: string; content?: string }>;
          };
          for (const item of payload.results ?? []) {
            if (!item.title || !item.url) continue;
            const normalized = { title: item.title, url: item.url, snippet: item.content ?? "" };
            if (!isOfficialish(normalized.url, data.university) || !isRelevantResult(normalized)) continue;
            if (!results.some(existing => existing.url === normalized.url)) results.push(normalized);
            if (results.length >= 8) break;
          }
          if (!results.length) providerErrors.push("Tavily returned no matching official pages");
        }
      } catch (error) {
        providerErrors.push("Tavily Search API: " + (error instanceof Error ? error.message : "request failed"));
      }
    } else {
      providerErrors.push("Tavily API key is not configured");
    }
    const braveKey = process.env.BRAVE_SEARCH_API_KEY;
    if (braveKey) {
      try {
        const braveResponse = await fetch("https://api.search.brave.com/res/v1/web/search?" + new URLSearchParams({
          q: query,
          count: "20",
          search_lang: "en",
        }), {
          headers: { Accept: "application/json", "X-Subscription-Token": braveKey },
          signal: AbortSignal.timeout(7000),
        });
        if (!braveResponse.ok) {
          providerErrors.push("Brave Search API HTTP " + braveResponse.status);
        } else {
          const payload = await braveResponse.json() as {
            web?: { results?: Array<{ title?: string; url?: string; description?: string }> };
          };
          for (const item of payload.web?.results ?? []) {
            if (!item.title || !item.url) continue;
            const normalized = { title: item.title, url: item.url, snippet: item.description ?? "" };
            if (!isOfficialish(normalized.url, data.university) || !isRelevantResult(normalized)) continue;
            if (!results.some(existing => existing.url === normalized.url)) results.push(normalized);
            if (results.length >= 8) break;
          }
          if (!results.length) providerErrors.push("Brave Search returned no matching official pages");
        }
      } catch (error) {
        providerErrors.push("Brave Search API: " + (error instanceof Error ? error.message : "request failed"));
      }
    } else {
      providerErrors.push("Brave Search API key is not configured");
    }
    if (!results.length) for (const provider of providers) {
      try {
        const response = await fetch(provider.url, {
          headers: { "user-agent": "Mozilla/5.0 (compatible; UniCompassAdmissionsResearch/1.0)", accept: provider.name === "Bing RSS" ? "application/rss+xml, application/xml, text/xml" : "text/html" },
          signal: AbortSignal.timeout(6000),
        });
        if (!response.ok) {
          providerErrors.push(provider.name + " HTTP " + response.status);
          continue;
        }
        const parsed = provider.parse(await response.text());
        for (const item of parsed) {
          if (!isOfficialish(item.url, data.university) || !isRelevantResult(item)) continue;
          if (!results.some(existing => existing.url === item.url)) results.push(item);
          if (results.length >= 8) break;
        }
        if (results.length) break;
        providerErrors.push(provider.name + " returned no matching official pages");
      } catch (error) {
        providerErrors.push(provider.name + ": " + (error instanceof Error ? error.message : "request failed"));
      }
    }
    if (!results.length) {
      const searchQuery = [data.university, data.program, data.degree, data.intake, "admission requirements official site"].filter(Boolean).join(" ");
      const encoded = encodeURIComponent(searchQuery);
      return {
        query, researchedAt: new Date().toISOString(), status: "no-results",
        message: "Automatic retrieval is blocked or unavailable (" + providerErrors.join("; ") + "). These links open live search results so you can reach the university's official pages. No requirements have been guessed.",
        sources: [
          { title: "Search Google for official admissions pages", url: "https://www.google.com/search?q=" + encoded, snippet: "Search results for " + searchQuery, pageStatus: "search-link" },
          { title: "Search Bing for official admissions pages", url: "https://www.bing.com/search?q=" + encoded, snippet: "Alternative search results for " + searchQuery, pageStatus: "search-link" },
          { title: "Search the university domain for admissions", url: "https://www.google.com/search?q=" + encodeURIComponent("\"" + data.university + "\" official admissions " + data.program), snippet: "Searches the exact university name and program. Confirm the result domain belongs to the university.", pageStatus: "search-link" },
        ],
        findings: [],
      };
    }
    const sources = await Promise.all(results.slice(0, 5).map(async item => {
      try {
        const page = await fetch(item.url, { headers: { "user-agent": "Mozilla/5.0 (compatible; UniCompassAdmissionsResearch/1.0)", accept: "text/html" }, signal: AbortSignal.timeout(6000), redirect: "follow" });
        if (!page.ok) return { ...item, pageStatus: "blocked", pageText: "" };
        const type = page.headers.get("content-type") ?? "";
        if (!type.includes("text/html")) return { ...item, pageStatus: "not-html", pageText: "" };
        const body = (await page.text()).slice(0, 800_000);
        const text = stripHtml(body).slice(0, 16_000);
        return { ...item, url: page.url || item.url, pageStatus: text.length > 100 ? "read" : "unreadable", pageText: text };
      } catch {
        return { ...item, pageStatus: "blocked", pageText: "" };
      }
    }));
    const categories = [
      { key: "English language", regex: /\b(IELTS|TOEFL|Duolingo English Test|English language proficiency|minimum English)\b/i },
      { key: "SAT / ACT", regex: /\b(SAT|ACT|test optional|standardized test)\b/i },
      { key: "GPA / academic grades", regex: /\b(GPA|grade point average|minimum average|academic requirements|secondary school grades)\b/i },
      { key: "Application deadlines", regex: /\b(deadline|application date|apply by|priority date|application period)\b/i },
      { key: "Required documents", regex: /\b(transcript|recommendation letter|personal statement|passport|supporting documents|school report)\b/i },
      { key: "International applicants", regex: /\b(international applicant|international student|visa|country-specific|outside the United States)\b/i },
    ];
    const findings = categories.map(category => {
      const matches: Array<{ text: string; sourceTitle: string; url: string }> = [];
      for (const source of sources) {
        if (!source.pageText) continue;
        const regex = new RegExp(".{0,180}" + category.regex.source + ".{0,240}", "ig");
        for (const match of source.pageText.matchAll(regex)) {
          const snippet = (match[0] ?? "").trim();
          if (snippet && !matches.some(m => m.text === snippet)) matches.push({ text: snippet, sourceTitle: source.title, url: source.url });
          if (matches.length >= 4) break;
        }
      }
      return { category: category.key, status: matches.length ? "evidence-found" : "not-found", matches };
    });
    return {
      query, researchedAt: new Date().toISOString(),
      status: sources.some(s => s.pageStatus === "read") ? "completed" : "partial",
      message: "Automated public-web scan. Text matches are leads, not verified admissions decisions; open the official pages and confirm the exact rule for your program, citizenship and intake.",
      sources: sources.map(({ pageText, ...source }) => (keepText ? { ...source, pageText } : source)) as Source[],
      findings,
    };
}

export const researchUniversityRequirements = createServerFn({ method: "POST" })
  .inputValidator(validateResearchInput)
  .handler(async ({ data }) => runResearch(data));

// ---------------------------------------------------------------------------
// Requirement checker: compares the student's portfolio with what the
// university asks for, using the official pages found above as evidence.
// ---------------------------------------------------------------------------

export type Portfolio = Record<string, string>;

export type RequirementCheck = {
  name: string;
  required: string;
  yours: string;
  status: "meets" | "below" | "missing" | "not_required" | "unknown";
  note: string;
  source_url: string | null;
};

export type FitResult = {
  verdict: "meets" | "mostly" | "not_yet" | "unknown";
  verdict_text: string;
  competitiveness: "Reach" | "Target" | "Safety" | "Unknown";
  competitiveness_reason: string;
  requirements: RequirementCheck[];
  affordability: { cost: string; aid: string; fits_budget: "yes" | "no" | "unknown"; note: string };
  strengths: string[];
  next_steps: string[];
};

const STATUSES = ["meets", "below", "missing", "not_required", "unknown"] as const;
const str = (v: unknown, max = 600) => (typeof v === "string" ? v.trim().slice(0, max) : typeof v === "number" ? String(v) : "");
const list = (v: unknown) => (Array.isArray(v) ? v.map((x) => str(x, 400)).filter(Boolean).slice(0, 8) : []);

function normalizeFit(raw: string, sourceUrls: string[]): FitResult {
  let r: Record<string, any> = {};
  try { r = JSON.parse(raw.replace(/^\s*```(?:json)?/i, "").replace(/```\s*$/, "").trim()); } catch { /* handled below */ }
  const pick = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T =>
    (allowed as readonly string[]).includes(String(v)) ? (v as T) : fallback;
  const requirements: RequirementCheck[] = (Array.isArray(r.requirements) ? r.requirements : []).slice(0, 14).map((q: any) => {
    const url = str(q?.source_url, 500);
    return {
      name: str(q?.name, 80) || "Requirement",
      required: str(q?.required, 400) || "Not stated",
      yours: str(q?.yours, 300) || "Not provided",
      status: pick(q?.status, STATUSES, "unknown"),
      note: str(q?.note, 500),
      // Only keep links to pages we actually read, so a "source" is never invented.
      source_url: url && sourceUrls.includes(url) ? url : null,
    };
  });
  const aff = r.affordability ?? {};
  return {
    verdict: pick(r.verdict, ["meets", "mostly", "not_yet", "unknown"] as const, requirements.length ? "unknown" : "unknown"),
    verdict_text: str(r.verdict_text, 500),
    competitiveness: pick(r.competitiveness, ["Reach", "Target", "Safety", "Unknown"] as const, "Unknown"),
    competitiveness_reason: str(r.competitiveness_reason, 600),
    requirements,
    affordability: { cost: str(aff.cost, 200), aid: str(aff.aid, 300), fits_budget: pick(aff.fits_budget, ["yes", "no", "unknown"] as const, "unknown"), note: str(aff.note, 400) },
    strengths: list(r.strengths),
    next_steps: list(r.next_steps),
  };
}

const KEY_TERMS = /IELTS|TOEFL|Duolingo|English|SAT|ACT|test[- ]optional|GPA|grade|average|A[- ]level|IB |diploma|transcript|subject|mathematics|calculus|physics|chemistry|biology|prerequisite|requirement|minimum|deadline|apply|application|recommendation|reference|essay|personal statement|portfolio|interview|international|tuition|fee|cost|scholarship|financial aid|need-blind|need-based|Uzbekistan|attestat|secondary school/i;

/** Keeps only the sentences of a page that talk about admissions, so the AI reads less. */
function relevantText(text: string, max = 4500) {
  const parts = text.split(/(?<=[.!?])\s+/);
  const out: string[] = [];
  let len = 0;
  for (let i = 0; i < parts.length && len < max; i++) {
    if (!KEY_TERMS.test(parts[i])) continue;
    const chunk = parts[i].slice(0, 400);
    out.push(chunk);
    len += chunk.length + 1;
  }
  return out.length ? out.join(" ") : text.slice(0, 2500);
}

const FIT_PROMPT = `You are an experienced international admissions counselor. Compare ONE student's portfolio with ONE university's requirements.

Evidence rules (strict):
- OFFICIAL PAGES below were fetched from the web just now. Prefer them. When a requirement comes from a page, set "source_url" to that page's exact URL.
- If the pages don't state something, you may use your own knowledge of the university's most recent published requirements, but then set "source_url" to null and start "note" with "Not on the pages we read —".
- Never invent precise numbers you are unsure of; write "Not stated" and use status "unknown".
- Judge minimum requirements (eligibility) separately from competitiveness (chance of admission).

Status meanings: "meets" = student satisfies it; "below" = student has it but under the minimum/expected level; "missing" = required but the student hasn't provided/taken it yet; "not_required" = the university doesn't require it (e.g. test-optional); "unknown" = can't tell.

Cover these when relevant: English proficiency (IELTS/TOEFL/Duolingo), SAT/ACT policy and admitted-student range, GPA/grades and required subjects for the program, required documents (transcripts, recommendations, essays, portfolio), application deadline for the given intake, anything specific to applicants from the student's country.

Return ONE JSON object, no prose:
{
  "verdict": "meets" | "mostly" | "not_yet" | "unknown",
  "verdict_text": string (1-2 sentences: does the student meet the minimum requirements, and what blocks them),
  "competitiveness": "Reach" | "Target" | "Safety" | "Unknown",
  "competitiveness_reason": string (2 sentences comparing the student to admitted students),
  "requirements": (6-10 items) [ { "name": string, "required": string, "yours": string, "status": "meets"|"below"|"missing"|"not_required"|"unknown", "note": string, "source_url": string|null } ],
  "affordability": { "cost": string (approx. yearly cost of attendance in USD), "aid": string (aid for international students), "fits_budget": "yes"|"no"|"unknown", "note": string },
  "strengths": string[] (2-4 portfolio strengths for THIS university),
  "next_steps": string[] (3-6 concrete actions, most urgent first)
}`;

export const checkUniversityFit = createServerFn({ method: "POST" })
  .inputValidator((raw: unknown) => {
    const d = raw as { university?: unknown; portfolio?: unknown };
    const university = validateResearchInput(d?.university);
    const p = d?.portfolio && typeof d.portfolio === "object" ? (d.portfolio as Record<string, unknown>) : {};
    const portfolio: Portfolio = {};
    for (const [k, v] of Object.entries(p).slice(0, 30)) if (typeof v === "string" && v.trim()) portfolio[k.slice(0, 40)] = v.trim().slice(0, 1500);
    return { university, portfolio };
  })
  .handler(async ({ data }) => {
    // Web research gets at most 15 seconds; after that we compare with what we have.
    const started = Date.now();
    const research = await Promise.race([
      runResearch(data.university, true).catch(() => null),
      new Promise<null>((r) => setTimeout(() => r(null), 15_000)),
    ]);
    const read = ((research?.sources ?? []) as Source[]).filter((s) => s.pageStatus === "read" && s.pageText);
    const pages = read.map((s, i) => `--- PAGE ${i + 1}: ${s.title}\nURL: ${s.url}\n${relevantText(s.pageText ?? "")}`).join("\n\n");
    console.log("[fit] research", { ms: Date.now() - started, pages: read.length });
    const { geminiChat } = await import("@/lib/gemini.server");
    const u = data.university;
    const content = await geminiChat({
      jsonMode: true,
      temperature: 0.2,
      callTimeoutMs: 35_000,
      budgetMs: 70_000,
      messages: [
        { role: "system", content: FIT_PROMPT },
        {
          role: "user",
          content: `UNIVERSITY: ${u.university}\nPROGRAM: ${u.program || "not specified"}\nDEGREE: ${u.degree}\nINTAKE: ${u.intake || "next intake"}\nSTUDENT CITIZENSHIP: ${u.citizenship || "not specified"}\n\nSTUDENT PORTFOLIO:\n${JSON.stringify(data.portfolio, null, 2)}\n\nOFFICIAL PAGES (${read.length}):\n${pages || "None could be read. Use your own knowledge and mark every requirement as not from the pages."}`,
        },
      ],
    });
    console.log("[fit] done", { ms: Date.now() - started });
    const fit = normalizeFit(content, read.map((s) => s.url));
    if (!fit.requirements.length) throw new Error("The AI couldn't build a comparison this time. Please try again.");
    return {
      fit,
      researchedAt: research?.researchedAt ?? new Date().toISOString(),
      pagesRead: read.length,
      sources: ((research?.sources ?? []) as Source[]).map(({ pageText, ...s }) => s),
    };
  });
