import React, { useState } from "react";
import {
  Briefcase,
  FileText,
  TrendingUp,
  Sparkles,
  RefreshCw,
  Copy,
  Check,
  Award,
  Layers,
  ArrowRight,
  Milestone,
  Calculator,
  Download,
  AlertCircle,
  Plus,
  Trash2,
  RotateCcw,
  ExternalLink,
  Search,
  MapPin,
  Building2,
} from "lucide-react";
import { TimelineViewer } from "./visual/TimelineViewer.tsx";
import { TimelineEvent } from "./visual/types.ts";
import { MetricCard } from "./visual/MetricCard.tsx";
import { DataFreshnessBadge } from "./visual/DataFreshnessBadge.tsx";
import { deriveFreshnessStatus } from "../lib/freshnessUtils.ts";
import { SimpleMarkdownBlock } from "./SimpleMarkdownBlock";
import { computeVentureEconomics, formatCurrencyCompact } from "../lib/ventureMath.ts";

const MILESTONES_STORAGE_KEY = "sarvagya_venture_milestones_v1";

const DEFAULT_VENTURE_MILESTONES: TimelineEvent[] = [
  {
    id: "m1",
    title: "Seed Round & Core AI Engine Prototyping",
    timestamp: "Q1 2026",
    status: "completed",
    description: "Initial seed fund closure and multi-model gateway integration with sub-500ms latency.",
  },
  {
    id: "m2",
    title: "Enterprise Pilot & SOC-2 Type II Compliance",
    timestamp: "Q2 2026",
    status: "completed",
    description: "Deployment across 12 tier-1 enterprise beta clients with automated data isolation.",
  },
  {
    id: "m3",
    title: "Series A Expansion & Sovereign Edge Deployments",
    timestamp: "Q3 2026",
    status: "current",
    description: "Scale to 50 enterprise contracts and deploy on-premise sovereign weights for defense and healthcare.",
  },
  {
    id: "m4",
    title: "Global Autonomous Multi-Agent Marketplace",
    timestamp: "Q4 2026",
    status: "pending",
    description: "Launch public multi-agent DAG ecosystem allowing third-party verifiable tool compilation.",
  },
];

export const BusinessJobModule: React.FC = () => {
  type BusinessTab = "jobs" | "resume" | "plan" | "swot" | "roadmap";
  const [activeTab, setActiveTab] = useState<BusinessTab>("jobs");

  // Live Job Radar States
  const [jobQuery, setJobQuery] = useState("AI Engineer");
  const [liveJobsData, setLiveJobsData] = useState<{
    query: string;
    count: number;
    jobs: Array<{
      id: string;
      title: string;
      company: string;
      location: string;
      category: string;
      salary: string;
      url: string;
      publishedAt: string;
      sourceProvider: string;
    }>;
    marketBrief: string;
    sources: Array<{ title: string; uri: string }>;
    isLive: boolean;
    timestamp: string;
  } | null>(null);
  const [loadingJobs, setLoadingJobs] = useState(false);
  const [jobsError, setJobsError] = useState<string | null>(null);
  const [jobsLastAt, setJobsLastAt] = useState<number | null>(null);

  // Resume Generator States
  const [roleTarget, setRoleTarget] = useState("Staff AI Platform Engineer");
  const [experienceYears, setExperienceYears] = useState("5+");
  const [coreSkills, setCoreSkills] = useState("TypeScript, Python, Distributed Systems, Google GenAI SDK, PostgreSQL, Kubernetes");
  const [generatedResume, setGeneratedResume] = useState<string | null>(null);
  const [resumeSources, setResumeSources] = useState<Array<{ title: string; uri: string }>>([]);
  const [loadingResume, setLoadingResume] = useState(false);
  const [resumeError, setResumeError] = useState<string | null>(null);

  // Business Plan States
  const [businessIdea, setBusinessIdea] = useState("Autonomous multi-agent customer support orchestration for enterprise logistics.");
  const [targetMarket, setTargetMarket] = useState("B2B Supply Chain & Logistics Operators");
  const [generatedPlan, setGeneratedPlan] = useState<string | null>(null);
  const [planSources, setPlanSources] = useState<Array<{ title: string; uri: string }>>([]);
  const [loadingPlan, setLoadingPlan] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);

  // SWOT States
  const [companyName, setCompanyName] = useState("SARVAGYA AI");
  const [generatedSwot, setGeneratedSwot] = useState<string | null>(null);
  const [swotSources, setSwotSources] = useState<Array<{ title: string; uri: string }>>([]);
  const [loadingSwot, setLoadingSwot] = useState(false);
  const [swotError, setSwotError] = useState<string | null>(null);

  const [copied, setCopied] = useState(false);

  // Persistent Interactive Venture Milestones
  const [milestones, setMilestones] = useState<TimelineEvent[]>(() => {
    try {
      const saved = localStorage.getItem(MILESTONES_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return DEFAULT_VENTURE_MILESTONES;
  });
  const [newMilestoneTitle, setNewMilestoneTitle] = useState("");
  const [newMilestoneQuarter, setNewMilestoneQuarter] = useState("Q1 2027");
  const [newMilestoneDesc, setNewMilestoneDesc] = useState("");

  React.useEffect(() => {
    try {
      localStorage.setItem(MILESTONES_STORAGE_KEY, JSON.stringify(milestones));
    } catch {}
  }, [milestones]);

  // Interactive Venture Unit Economics Calculator States
  const [monthlyCustomers, setMonthlyCustomers] = useState<number>(250);
  const [arpuUsd, setArpuUsd] = useState<number>(480);
  const [cacUsd, setCacUsd] = useState<number>(1150);
  const [monthlyChurnPct, setMonthlyChurnPct] = useState<number>(2.0);
  const [stressTestResult, setStressTestResult] = useState<string | null>(null);
  const [stressTestSources, setStressTestSources] = useState<Array<{ title: string; uri: string }>>([]);
  const [loadingStressTest, setLoadingStressTest] = useState(false);
  const [stressTestError, setStressTestError] = useState<string | null>(null);

  const unitEconomics = computeVentureEconomics({
    monthlyCustomers,
    arpuUsd,
    cacUsd,
    monthlyChurnPct,
  });

  const handleStressTestEconomics = async () => {
    if (loadingStressTest) return;
    setLoadingStressTest(true);
    setStressTestError(null);
    setStressTestResult(null);
    setStressTestSources([]);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: `Stress-test these SaaS venture unit economics for "${businessIdea}" (${targetMarket}):
- Active Customers: ${monthlyCustomers}
- Monthly ARPU: $${arpuUsd}
- Blended CAC: $${cacUsd}
- Monthly Logo Churn: ${monthlyChurnPct}%
- Calculated MRR: $${unitEconomics.mrr.toLocaleString()}
- Calculated ARR: $${unitEconomics.arr.toLocaleString()}
- LTV:CAC Ratio: ${unitEconomics.ltvCacRatio}x
- CAC Payback: ${unitEconomics.paybackMonths} months
- Annualized Retention: ${unitEconomics.annualRetentionPct}%
Provide concise, rigorous CFO feedback covering burn risks, pricing leverage, current SaaS industry benchmarks, and concrete improvements.`,
          model: "gemini-4-hydrogen",
          enableSearch: true,
          allowFallback: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error) throw new Error(data.error || `Request failed (${res.status})`);
      setStressTestResult(data.reply || "Stress test completed.");
      setStressTestSources(Array.isArray(data.sources) ? data.sources : []);
    } catch (err: any) {
      setStressTestError(err?.message || "Unable to run AI stress test.");
    } finally {
      setLoadingStressTest(false);
    }
  };

  const handleSearchLiveJobs = async (e?: React.FormEvent, overrideQuery?: string) => {
    if (e) e.preventDefault();
    const targetQ = (overrideQuery ?? jobQuery).trim();
    if (!targetQ || loadingJobs) return;
    setLoadingJobs(true);
    setJobsError(null);
    try {
      const res = await fetch(`/api/jobs/live?q=${encodeURIComponent(targetQ)}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error) {
        throw new Error(data.error || `Live job radar failed (HTTP ${res.status})`);
      }
      setLiveJobsData(data);
      setJobsLastAt(Date.now());
    } catch (err: any) {
      setJobsError(err?.message || "Failed to fetch live job openings.");
    } finally {
      setLoadingJobs(false);
    }
  };

  React.useEffect(() => {
    void handleSearchLiveJobs(undefined, "AI Engineer");
  }, []);

  const handleGenerateResume = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!roleTarget || loadingResume) return;

    setLoadingResume(true);
    setResumeError(null);
    setResumeSources([]);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: `Create a publication-grade, ATS-optimized technical resume summary, key competencies, and high-impact accomplishment bullets for a candidate targeting the role of: "${roleTarget}".
Years of experience: ${experienceYears}
Core skills: ${coreSkills}
Format clearly with:
- Professional Summary
- Core Technical Competencies
- Highlighted Impact Projects (with quantifiable metrics)
- Certifications & Education recommendation`,
          model: "gemini-4-hydrogen",
          enableSearch: true,
          allowFallback: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error) throw new Error(data.error || `Resume request failed (${res.status})`);
      setGeneratedResume(data.reply || "Resume synthesis complete.");
      setResumeSources(Array.isArray(data.sources) ? data.sources : []);
    } catch (err: any) {
      setResumeError(err?.message || "Failed to generate ATS resume.");
    } finally {
      setLoadingResume(false);
    }
  };

  const handleGeneratePlan = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!businessIdea || loadingPlan) return;

    setLoadingPlan(true);
    setPlanError(null);
    setPlanSources([]);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: `Draft a strategic startup business plan for the following venture idea: "${businessIdea}".
Target Market: ${targetMarket}
Structure with live market context:
1. Executive Summary & Problem-Solution Fit
2. Total Addressable Market (TAM / SAM / SOM) Sizing
3. Revenue Model & Unit Economics (CAC, LTV)
4. Go-To-Market (GTM) Strategy & Distribution Channels
5. Key Execution Risks and Mitigation Tactics`,
          model: "gemini-4-hydrogen",
          enableSearch: true,
          allowFallback: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error) throw new Error(data.error || `Plan request failed (${res.status})`);
      setGeneratedPlan(data.reply || "Business plan generated.");
      setPlanSources(Array.isArray(data.sources) ? data.sources : []);
    } catch (err: any) {
      setPlanError(err?.message || "Failed to generate venture business plan.");
    } finally {
      setLoadingPlan(false);
    }
  };

  const handleGenerateSwot = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!companyName || loadingSwot) return;

    setLoadingSwot(true);
    setSwotError(null);
    setSwotSources([]);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: `Generate a comprehensive SWOT Analysis Matrix for: "${companyName}" grounded in live market dynamics.
Format with 4 clear quadrants:
1. Strengths (Internal competitive advantages)
2. Weaknesses (Internal structural constraints)
3. Opportunities (Market catalysts, macro shifts)
4. Threats (Competitor responses, regulatory headwinds)`,
          model: "gemini-4-hydrogen",
          enableSearch: true,
          allowFallback: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error) throw new Error(data.error || `SWOT request failed (${res.status})`);
      setGeneratedSwot(data.reply || "SWOT analysis generated.");
      setSwotSources(Array.isArray(data.sources) ? data.sources : []);
    } catch (err: any) {
      setSwotError(err?.message || "Failed to generate SWOT matrix.");
    } finally {
      setLoadingSwot(false);
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const downloadMarkdown = (filename: string, content: string) => {
    const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const cycleMilestoneStatus = (id: string) => {
    const order: TimelineEvent["status"][] = ["pending", "current", "completed"];
    setMilestones((prev) =>
      prev.map((m) => {
        if (m.id !== id) return m;
        const idx = order.indexOf(m.status);
        const nextStatus = order[(idx + 1) % order.length];
        return { ...m, status: nextStatus };
      })
    );
  };

  const handleAddMilestone = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMilestoneTitle.trim()) return;
    const item: TimelineEvent = {
      id: `m-${Date.now()}`,
      title: newMilestoneTitle.trim(),
      timestamp: newMilestoneQuarter.trim() || "Upcoming",
      status: "pending",
      description: newMilestoneDesc.trim() || "Custom strategic venture milestone.",
    };
    setMilestones((prev) => [...prev, item]);
    setNewMilestoneTitle("");
    setNewMilestoneDesc("");
  };

  const handleDeleteMilestone = (id: string) => {
    setMilestones((prev) => prev.filter((m) => m.id !== id));
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-1.5 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
              <Briefcase className="w-5 h-5" />
            </span>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Job & Business Intelligence</h1>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-[10px] font-bold bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/30">
              🇮🇳 Made in India • Aryan Sharma
            </span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            Created by Aryan Sharma. ATS-optimized career profiles, venture business plans, corporate SWOT analytics, and interactive startup roadmaps.
          </p>
        </div>

        {/* Sub-tab Switcher */}
        <div className="flex flex-wrap items-center bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-1 gap-1">
          <button
            onClick={() => setActiveTab("jobs")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
              activeTab === "jobs" ? "bg-amber-600 text-white shadow-sm" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
            }`}
          >
            <Search className="w-3.5 h-3.5" />
            Live Job Radar
          </button>
          <button
            onClick={() => setActiveTab("resume")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
              activeTab === "resume" ? "bg-amber-600 text-white shadow-sm" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            ATS Resume
          </button>
          <button
            onClick={() => setActiveTab("plan")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
              activeTab === "plan" ? "bg-amber-600 text-white shadow-sm" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            Business Plan
          </button>
          <button
            onClick={() => setActiveTab("swot")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
              activeTab === "swot" ? "bg-amber-600 text-white shadow-sm" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            SWOT Analysis
          </button>
          <button
            onClick={() => setActiveTab("roadmap")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
              activeTab === "roadmap" ? "bg-amber-600 text-white shadow-sm" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
            }`}
          >
            <Milestone className="w-3.5 h-3.5" />
            Venture Milestones & Metrics
          </button>
        </div>
      </div>

      {/* 0. LIVE JOB MARKET RADAR */}
      {activeTab === "jobs" && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-sm dark:shadow-none">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Briefcase className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  Live Global Job Radar (Remotive + Arbeitnow + Google Search)
                </h2>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                  Real-time open positions pulled directly from global job boards alongside live salary &amp; hiring trends.
                </p>
              </div>
              <DataFreshnessBadge
                status={deriveFreshnessStatus({
                  isLoading: loadingJobs,
                  hasError: Boolean(jobsError),
                  isLive: Boolean(liveJobsData?.isLive),
                  lastRetrievedAt: jobsLastAt,
                })}
                source="Remotive + Arbeitnow + Google Search"
                lastRetrievedAt={jobsLastAt}
                error={jobsError}
                onRefresh={() => void handleSearchLiveJobs()}
                isRefreshing={loadingJobs}
                compact
              />
            </div>

            <form onSubmit={handleSearchLiveJobs} className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={jobQuery}
                  onChange={(e) => setJobQuery(e.target.value)}
                  placeholder="Search live roles (e.g. AI Engineer, Full Stack TypeScript, Data Scientist, Product Manager)..."
                  className="w-full pl-9 pr-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-amber-500"
                />
              </div>
              <button
                type="submit"
                disabled={loadingJobs || !jobQuery.trim()}
                className="px-5 py-2 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white font-semibold text-xs disabled:opacity-50 flex items-center justify-center gap-1.5"
              >
                {loadingJobs ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                <span>Search Live Jobs</span>
              </button>
            </form>

            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {["Staff AI Engineer", "Full Stack TypeScript", "Data Scientist", "DevOps Kubernetes", "Product Manager"].map((role) => (
                <button
                  key={role}
                  type="button"
                  onClick={() => {
                    setJobQuery(role);
                    void handleSearchLiveJobs(undefined, role);
                  }}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium transition ${
                    jobQuery === role
                      ? "bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/40"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                  }`}
                >
                  {role}
                </button>
              ))}
            </div>
          </div>

          {jobsError && (
            <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{jobsError}</span>
            </div>
          )}

          {liveJobsData?.marketBrief && (
            <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3 shadow-sm dark:shadow-none text-xs">
              <div className="font-bold text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4" />
                <span>Live Hiring Trends &amp; Compensation Benchmarks ({liveJobsData.query})</span>
              </div>
              <SimpleMarkdownBlock text={liveJobsData.marketBrief} />
            </div>
          )}

          {liveJobsData && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                <span className="font-semibold">
                  {liveJobsData.jobs.length} Live Open Roles Found
                </span>
                <span className="font-mono text-[11px]">
                  Updated {new Date(liveJobsData.timestamp).toLocaleTimeString()}
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {liveJobsData.jobs.map((job) => (
                  <a
                    key={job.id}
                    href={job.url}
                    target="_blank"
                    rel="noreferrer"
                    className="p-4 rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 hover:border-amber-500/50 transition flex flex-col justify-between gap-2 shadow-sm dark:shadow-none"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 line-clamp-2">{job.title}</h3>
                        <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20 shrink-0">
                          {job.sourceProvider}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1">
                          <Building2 className="w-3.5 h-3.5" />
                          {job.company}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5" />
                          {job.location}
                        </span>
                      </div>
                    </div>
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-[11px]">
                      <span className="font-mono text-emerald-700 dark:text-emerald-400">{job.salary}</span>
                      <span className="text-amber-600 dark:text-amber-400 font-semibold inline-flex items-center gap-1">
                        Apply / View <ExternalLink className="w-3 h-3" />
                      </span>
                    </div>
                  </a>
                ))}
              </div>
              {Array.isArray(liveJobsData.sources) && liveJobsData.sources.length > 0 && (
                <div className="pt-2 text-[11px] text-slate-600 dark:text-slate-400 flex items-center gap-2 flex-wrap">
                  <span className="font-semibold text-amber-700 dark:text-amber-300">Verified Career Sources:</span>
                  {liveJobsData.sources.map((s, idx) => (
                    <a key={idx} href={s.uri} target="_blank" rel="noreferrer" className="text-amber-600 dark:text-amber-400 hover:underline inline-flex items-center gap-1">
                      {s.title} <ExternalLink className="w-2.5 h-2.5" />
                    </a>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 1. RESUME BUILDER */}
      {activeTab === "resume" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-sm dark:shadow-none">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <FileText className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              ATS Career Profile Parameters
            </h2>

            <form onSubmit={handleGenerateResume} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Target Role Title</label>
                <input
                  type="text"
                  value={roleTarget}
                  onChange={(e) => setRoleTarget(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 text-xs focus:outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Years of Experience</label>
                <select
                  aria-label="Years of experience"
                  value={experienceYears}
                  onChange={(e) => setExperienceYears(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 text-xs focus:outline-none focus:border-amber-500"
                >
                  <option value="Entry / 0-2">Entry Level (0-2 Years)</option>
                  <option value="Mid / 3-5">Mid Level (3-5 Years)</option>
                  <option value="5+">Senior / Staff (5+ Years)</option>
                  <option value="10+">Principal / Executive (10+ Years)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Core Competencies & Stack</label>
                <textarea
                  rows={3}
                  value={coreSkills}
                  onChange={(e) => setCoreSkills(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 text-xs focus:outline-none focus:border-amber-500"
                />
              </div>

              <button
                type="submit"
                disabled={loadingResume || !roleTarget}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white font-semibold text-xs disabled:opacity-50 flex items-center justify-center gap-2 shadow-md shadow-amber-950/40"
              >
                {loadingResume ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    Synthesizing ATS-Optimized Resume...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    Generate ATS Technical Resume
                  </>
                )}
              </button>
            </form>
          </div>

          <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between shadow-sm dark:shadow-none">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Award className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  Generated Resume Output
                </h3>
                {generatedResume && (
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => copyToClipboard(generatedResume)}
                      className="text-xs text-amber-700 dark:text-amber-400 hover:text-amber-600 dark:hover:text-amber-300 flex items-center gap-1"
                    >
                      {copied ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      {copied ? "Copied" : "Copy Resume"}
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadMarkdown(`${roleTarget.replace(/\s+/g, "_").toLowerCase()}_resume.md`, generatedResume)}
                      className="text-xs text-cyan-700 dark:text-cyan-400 hover:text-cyan-600 dark:hover:text-cyan-300 flex items-center gap-1"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download .md
                    </button>
                  </div>
                )}
              </div>

              {resumeError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{resumeError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleGenerateResume()}
                    className="px-2.5 py-1 rounded bg-rose-500/20 hover:bg-rose-500/30 font-semibold shrink-0"
                  >
                    Retry
                  </button>
                </div>
              )}

              {generatedResume ? (
                <div className="space-y-3">
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap max-h-[420px] overflow-y-auto">
                    {generatedResume}
                  </div>
                  {resumeSources.length > 0 && (
                    <div className="text-[11px] text-slate-600 dark:text-slate-400 flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-amber-700 dark:text-amber-300">Verified Sources:</span>
                      {resumeSources.map((s, idx) => (
                        <a key={idx} href={s.uri} target="_blank" rel="noreferrer" className="text-amber-600 dark:text-amber-400 hover:underline inline-flex items-center gap-1">
                          {s.title} <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="h-64 flex flex-col items-center justify-center text-slate-500 text-xs space-y-2">
                  <FileText className="w-10 h-10 stroke-1" />
                  <p>Configure career target parameters to synthesize an ATS-ready resume.</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2. BUSINESS PLAN */}
      {activeTab === "plan" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-sm dark:shadow-none">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              Startup Venture Scope
            </h2>

            <form onSubmit={handleGeneratePlan} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Venture Concept</label>
                <textarea
                  rows={3}
                  value={businessIdea}
                  onChange={(e) => setBusinessIdea(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 text-xs focus:outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Target Demographic / Market</label>
                <input
                  type="text"
                  value={targetMarket}
                  onChange={(e) => setTargetMarket(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 text-xs focus:outline-none focus:border-amber-500"
                />
              </div>

              <button
                type="submit"
                disabled={loadingPlan || !businessIdea}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white font-semibold text-xs disabled:opacity-50 flex items-center justify-center gap-2 shadow-md shadow-amber-950/40"
              >
                {loadingPlan ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    Synthesizing Business Model & Unit Economics...
                  </>
                ) : (
                  <>
                    <TrendingUp className="w-3.5 h-3.5" />
                    Generate Venture Business Plan
                  </>
                )}
              </button>
            </form>
          </div>

          <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between shadow-sm dark:shadow-none">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Executive Plan Output</h3>
                {generatedPlan && (
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => copyToClipboard(generatedPlan)}
                      className="text-xs text-amber-700 dark:text-amber-400 hover:text-amber-600 dark:hover:text-amber-300 flex items-center gap-1"
                    >
                      {copied ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      {copied ? "Copied" : "Copy Plan"}
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadMarkdown("venture_business_plan.md", generatedPlan)}
                      className="text-xs text-cyan-700 dark:text-cyan-400 hover:text-cyan-600 dark:hover:text-cyan-300 flex items-center gap-1"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download .md
                    </button>
                  </div>
                )}
              </div>

              {planError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{planError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleGeneratePlan()}
                    className="px-2.5 py-1 rounded bg-rose-500/20 hover:bg-rose-500/30 font-semibold shrink-0"
                  >
                    Retry
                  </button>
                </div>
              )}

              {generatedPlan ? (
                <div className="space-y-3">
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap max-h-[420px] overflow-y-auto">
                    {generatedPlan}
                  </div>
                  {planSources.length > 0 && (
                    <div className="text-[11px] text-slate-600 dark:text-slate-400 flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-amber-700 dark:text-amber-300">Verified Sources:</span>
                      {planSources.map((s, idx) => (
                        <a key={idx} href={s.uri} target="_blank" rel="noreferrer" className="text-amber-600 dark:text-amber-400 hover:underline inline-flex items-center gap-1">
                          {s.title} <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="h-64 flex flex-col items-center justify-center text-slate-500 text-xs space-y-2">
                  <TrendingUp className="w-10 h-10 stroke-1" />
                  <p>Describe your venture to synthesize market sizing, revenue model, and GTM strategy.</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 3. SWOT MATRIX */}
      {activeTab === "swot" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-sm dark:shadow-none">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Layers className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              Corporate SWOT Audit
            </h2>

            <form onSubmit={handleGenerateSwot} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Company or Product Entity</label>
                <input
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 text-xs focus:outline-none focus:border-amber-500"
                />
              </div>

              <button
                type="submit"
                disabled={loadingSwot || !companyName}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white font-semibold text-xs disabled:opacity-50 flex items-center justify-center gap-2 shadow-md shadow-amber-950/40"
              >
                {loadingSwot ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    Auditing 4-Quadrant Matrix...
                  </>
                ) : (
                  <>
                    <Layers className="w-3.5 h-3.5" />
                    Synthesize SWOT Matrix
                  </>
                )}
              </button>
            </form>
          </div>

          <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between shadow-sm dark:shadow-none">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">SWOT Matrix Output</h3>
                {generatedSwot && (
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => copyToClipboard(generatedSwot)}
                      className="text-xs text-amber-700 dark:text-amber-400 hover:text-amber-600 dark:hover:text-amber-300 flex items-center gap-1"
                    >
                      {copied ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      {copied ? "Copied" : "Copy SWOT"}
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadMarkdown(`${companyName.replace(/\s+/g, "_").toLowerCase()}_swot.md`, generatedSwot)}
                      className="text-xs text-cyan-700 dark:text-cyan-400 hover:text-cyan-600 dark:hover:text-cyan-300 flex items-center gap-1"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download .md
                    </button>
                  </div>
                )}
              </div>

              {swotError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{swotError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleGenerateSwot()}
                    className="px-2.5 py-1 rounded bg-rose-500/20 hover:bg-rose-500/30 font-semibold shrink-0"
                  >
                    Retry
                  </button>
                </div>
              )}

              {generatedSwot ? (
                <div className="space-y-3">
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap max-h-[420px] overflow-y-auto">
                    {generatedSwot}
                  </div>
                  {swotSources.length > 0 && (
                    <div className="text-[11px] text-slate-600 dark:text-slate-400 flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-amber-700 dark:text-amber-300">Verified Sources:</span>
                      {swotSources.map((s, idx) => (
                        <a key={idx} href={s.uri} target="_blank" rel="noreferrer" className="text-amber-600 dark:text-amber-400 hover:underline inline-flex items-center gap-1">
                          {s.title} <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="h-64 flex flex-col items-center justify-center text-slate-500 text-xs space-y-2">
                  <Layers className="w-10 h-10 stroke-1" />
                  <p>Enter an entity name to audit Strengths, Weaknesses, Opportunities, and Threats.</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 4. INTERACTIVE VENTURE UNIT ECONOMICS CALCULATOR & ROADMAP */}
      {activeTab === "roadmap" && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-sm dark:shadow-none">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Calculator className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  Interactive SaaS Unit Economics &amp; Venture Calculator
                </h2>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  Adjust live model inputs below to compute deterministic ARR, LTV:CAC ratio, payback horizon, and annual cohort retention.
                </p>
              </div>
              <button
                type="button"
                onClick={handleStressTestEconomics}
                disabled={loadingStressTest}
                className="px-4 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-semibold text-xs flex items-center gap-1.5 disabled:opacity-50 shrink-0"
              >
                {loadingStressTest ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                <span>Run AI Stress Test</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div>
                <label htmlFor="econ-customers" className="block text-slate-600 dark:text-slate-400 font-medium mb-1">Active Customers</label>
                <input
                  id="econ-customers"
                  type="number"
                  min={1}
                  value={monthlyCustomers}
                  onChange={(e) => setMonthlyCustomers(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 font-mono tabular-nums focus:outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label htmlFor="econ-arpu" className="block text-slate-600 dark:text-slate-400 font-medium mb-1">Monthly ARPU ($ USD)</label>
                <input
                  id="econ-arpu"
                  type="number"
                  min={1}
                  value={arpuUsd}
                  onChange={(e) => setArpuUsd(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 font-mono tabular-nums focus:outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label htmlFor="econ-cac" className="block text-slate-600 dark:text-slate-400 font-medium mb-1">Blended CAC ($ USD)</label>
                <input
                  id="econ-cac"
                  type="number"
                  min={0}
                  value={cacUsd}
                  onChange={(e) => setCacUsd(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 font-mono tabular-nums focus:outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label htmlFor="econ-churn" className="block text-slate-600 dark:text-slate-400 font-medium mb-1">Monthly Churn (%)</label>
                <input
                  id="econ-churn"
                  type="number"
                  step="0.5"
                  min={0.1}
                  max={50}
                  value={monthlyChurnPct}
                  onChange={(e) => setMonthlyChurnPct(Math.max(0.1, Number(e.target.value) || 0.1))}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 font-mono tabular-nums focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
              <MetricCard
                title="Projected ARR"
                value={formatCurrencyCompact(unitEconomics.arr)}
                subValue={`MRR ${formatCurrencyCompact(unitEconomics.mrr)}`}
              />
              <MetricCard
                title="LTV : CAC Ratio"
                value={`${unitEconomics.ltvCacRatio}x`}
                trend={unitEconomics.ltvCacRatio >= 3 ? "up" : "down"}
                subValue={`LTV ${formatCurrencyCompact(unitEconomics.ltv)}`}
              />
              <MetricCard
                title="CAC Payback Horizon"
                value={`${unitEconomics.paybackMonths} mo`}
                subValue={unitEconomics.paybackMonths <= 12 ? "Efficient payback" : "Extended payback"}
              />
              <MetricCard
                title="Annual Logo Retention"
                value={`${unitEconomics.annualRetentionPct}%`}
                subValue={`${monthlyCustomers} active accounts`}
              />
            </div>

            {stressTestError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{stressTestError}</span>
                </div>
                <button
                  type="button"
                  onClick={handleStressTestEconomics}
                  className="px-2.5 py-1 rounded bg-rose-500/20 hover:bg-rose-500/30 font-semibold shrink-0"
                >
                  Retry
                </button>
              </div>
            )}

            {stressTestResult && (
              <div className="space-y-2.5">
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-amber-500/30 text-xs text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
                  {stressTestResult}
                </div>
                {stressTestSources.length > 0 && (
                  <div className="text-[11px] text-slate-600 dark:text-slate-400 flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-amber-700 dark:text-amber-300">Verified Benchmarks:</span>
                    {stressTestSources.map((s, idx) => (
                      <a key={idx} href={s.uri} target="_blank" rel="noreferrer" className="text-amber-600 dark:text-amber-400 hover:underline inline-flex items-center gap-1">
                        {s.title} <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Interactive Persistent Venture Milestones Controls */}
          <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-sm dark:shadow-none">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Interactive Milestone Tracker</h3>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  Persisted locally in your browser. Add custom venture milestones, cycle status, or remove entries.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMilestones(DEFAULT_VENTURE_MILESTONES)}
                className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs flex items-center gap-1 border border-slate-300 dark:border-slate-700"
              >
                <RotateCcw className="w-3 h-3" />
                Reset Defaults
              </button>
            </div>

            <form onSubmit={handleAddMilestone} className="grid grid-cols-1 md:grid-cols-4 gap-2 text-xs">
              <input
                type="text"
                value={newMilestoneTitle}
                onChange={(e) => setNewMilestoneTitle(e.target.value)}
                placeholder="Milestone title (e.g. Series B Closing)"
                aria-label="New milestone title"
                className="md:col-span-2 px-3 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
              <input
                type="text"
                value={newMilestoneQuarter}
                onChange={(e) => setNewMilestoneQuarter(e.target.value)}
                placeholder="Timeline (e.g. Q1 2027)"
                aria-label="New milestone timeline"
                className="px-3 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
              <button
                type="submit"
                disabled={!newMilestoneTitle.trim()}
                className="px-3 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold flex items-center justify-center gap-1 disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Milestone
              </button>
              <input
                type="text"
                value={newMilestoneDesc}
                onChange={(e) => setNewMilestoneDesc(e.target.value)}
                placeholder="Optional milestone description..."
                aria-label="New milestone description"
                className="md:col-span-4 px-3 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </form>

            <div className="flex flex-wrap gap-2">
              {milestones.map((m) => (
                <div
                  key={m.id}
                  className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => cycleMilestoneStatus(m.id)}
                    title="Click to cycle milestone status"
                    className="font-semibold text-amber-700 dark:text-amber-300 hover:text-amber-600 dark:hover:text-amber-200"
                  >
                    {m.title} ({m.status})
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteMilestone(m.id)}
                    aria-label={`Remove milestone ${m.title}`}
                    className="text-slate-500 hover:text-rose-600 dark:hover:text-rose-400"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <TimelineViewer
            title="Strategic Venture Milestones & GTM Execution DAG"
            events={milestones}
          />
        </div>
      )}
    </div>
  );
};
