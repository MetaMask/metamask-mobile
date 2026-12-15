"use client";

import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  CircleDashed,
  Copy,
  Plus,
  RefreshCw,
  Search,
  Upload,
  X,
  XCircle,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { buildSkillAgentPrompt, formatRelativeTime, formatShortDateTime } from "@/lib/format";
import type { DashboardSummary, JourneyItem, JourneysResponse, TestRunDetail } from "@/lib/types";
import { AddJourneyModal } from "./AddJourneyModal";
import { JourneyDetailDrawer } from "./JourneyDetailDrawer";
import { PayloadReferenceModal } from "./PayloadReferenceModal";
import { RecordRunModal } from "./RecordRunModal";
import { StatusPill } from "./StatusPill";

const SKILL_DISPLAY_NAMES: Record<string, string> = {
  "kalshi-kyc-visual-testing": "New User Sign-Up",
  "kalshi-kyc-linking-visual-testing": "Link Existing Kalshi Account",
  "kalshi-kyc-step-up-visual-testing": "Level 2 Identity Check",
};

export function DashboardClient() {
  const [journeys, setJourneys] = useState<JourneyItem[]>([]);
  const [summary, setSummary] = useState<DashboardSummary>({
    total: 0,
    passed: 0,
    failed: 0,
    blocked: 0,
    notRun: 0,
    lastTestedAt: null,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [skillFilter, setSkillFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  const [copiedSkill, setCopiedSkill] = useState<string | null>(null);
  const [selectedJourneyId, setSelectedJourneyId] = useState<string | null>(null);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);

  const [recordModalOpen, setRecordModalOpen] = useState(false);
  const [recordDefaultJourneyId, setRecordDefaultJourneyId] = useState<string | null>(null);
  const [addJourneyOpen, setAddJourneyOpen] = useState(false);
  const [payloadRefOpen, setPayloadRefOpen] = useState(false);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/journeys", { cache: "no-store" });
      if (res.status === 401) {
        setError("Sign in required to view the Visual Test Dashboard.");
        return;
      }
      if (!res.ok) {
        throw new Error(`Request failed with status ${res.status}`);
      }
      const data = (await res.json()) as JourneysResponse;
      setJourneys(data.journeys);
      setSummary(data.summary);
    } catch {
      setError("Could not load test results. Please retry.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const skillOptions = useMemo(
    () =>
      Array.from(new Set(journeys.map((j) => j.skill ?? "Unassigned"))).map((slug) => ({
        slug,
        label: SKILL_DISPLAY_NAMES[slug] ?? slug,
      })),
    [journeys],
  );

  const filteredJourneys = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return journeys.filter((j) => {
      if (skillFilter !== "all" && (j.skill ?? "Unassigned") !== skillFilter) return false;
      if (statusFilter !== "all" && j.latestStatus !== statusFilter) return false;
      if (q) {
        const hay = `${j.id} ${j.title} ${j.expected} ${j.skill ?? ""} ${j.groupName} ${
          j.latestRun?.summary ?? ""
        }`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [journeys, searchQuery, skillFilter, statusFilter]);

  const groupedJourneys = useMemo(() => {
    const groups = new Map<
      string,
      { skill: string; title: string; items: JourneyItem[]; passedCount: number }
    >();
    for (const j of filteredJourneys) {
      const skillKey = j.skill ?? "Unassigned";
      const existing = groups.get(skillKey);
      if (existing) {
        existing.items.push(j);
        if (j.latestStatus === "passed") existing.passedCount += 1;
      } else {
        groups.set(skillKey, {
          skill: skillKey,
          title: SKILL_DISPLAY_NAMES[skillKey] ?? j.groupName ?? skillKey,
          items: [j],
          passedCount: j.latestStatus === "passed" ? 1 : 0,
        });
      }
    }
    return Array.from(groups.values());
  }, [filteredJourneys]);

  const allStoryIdsBySkill = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const j of journeys) {
      const key = j.skill ?? "Unassigned";
      const list = map.get(key);
      if (list) list.push(j.id);
      else map.set(key, [j.id]);
    }
    return map;
  }, [journeys]);

  const hasActiveFilters =
    searchQuery.trim() !== "" || skillFilter !== "all" || statusFilter !== "all";

  const selectedJourney = useMemo(
    () => journeys.find((j) => j.id === selectedJourneyId) ?? null,
    [journeys, selectedJourneyId],
  );

  const handleCopySkillPrompt = async (skill: string) => {
    const storyIds = allStoryIdsBySkill.get(skill) ?? [];
    try {
      await navigator.clipboard.writeText(buildSkillAgentPrompt(skill, storyIds));
      setCopiedSkill(skill);
      setTimeout(() => setCopiedSkill((prev) => (prev === skill ? null : prev)), 1800);
    } catch {
      // ignore clipboard error
    }
  };

  const handleRunsCreated = async (runs: TestRunDetail[], notice?: string | null) => {
    setUploadNotice(notice ?? null);
    await loadDashboard();
    if (runs.length > 0) {
      setSelectedJourneyId(runs[0].journeyId);
      setSelectedRunId(runs[0].id);
    }
  };

  const handleJourneyCreated = async (journey: JourneyItem) => {
    await loadDashboard();
    setSelectedJourneyId(journey.id);
    setSelectedRunId(null);
  };

  return (
    <div className="min-h-screen bg-slate-50/80 text-slate-900">
      {/* Clean Top Bar */}
      <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-8">
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-slate-900">
              Kalshi Visual Test Results
            </h1>
            <p className="text-xs text-slate-500">
              MetaMask Mobile ·{" "}
              {summary.lastTestedAt
                ? `Last updated ${formatRelativeTime(summary.lastTestedAt)} (${formatShortDateTime(summary.lastTestedAt)})`
                : `${summary.total} core user journeys`}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setRecordDefaultJourneyId(journeys[0]?.id ?? null);
                setRecordModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 shadow-xs transition-colors"
            >
              <Upload className="h-3.5 w-3.5" />
              Record Run
            </button>
            <button
              type="button"
              onClick={() => setAddJourneyOpen(true)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors"
              title="Add a new story"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Add Story</span>
            </button>
            <button
              type="button"
              onClick={() => setPayloadRefOpen(true)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors"
              title="API payload reference"
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">API</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-5 py-7 sm:px-8 space-y-6">
        {/* Clean 4-Card Summary Bar */}
        <section
          aria-label="Test summary"
          className="grid grid-cols-2 gap-3 sm:grid-cols-4"
        >
          <SummaryCard
            label="Passed"
            value={summary.passed}
            total={summary.total}
            active={statusFilter === "passed"}
            onClick={() => setStatusFilter((s) => (s === "passed" ? "all" : "passed"))}
            colorClass="text-emerald-700"
            ringClass="ring-emerald-500"
            icon={<CheckCircle2 className="h-4 w-4 text-emerald-600" />}
          />
          <SummaryCard
            label="Failed"
            value={summary.failed}
            total={summary.total}
            active={statusFilter === "failed"}
            onClick={() => setStatusFilter((s) => (s === "failed" ? "all" : "failed"))}
            colorClass={summary.failed > 0 ? "text-rose-700" : "text-slate-900"}
            ringClass="ring-rose-500"
            icon={<XCircle className="h-4 w-4 text-rose-500" />}
          />
          <SummaryCard
            label="Blocked"
            value={summary.blocked}
            total={summary.total}
            active={statusFilter === "blocked"}
            onClick={() => setStatusFilter((s) => (s === "blocked" ? "all" : "blocked"))}
            colorClass={summary.blocked > 0 ? "text-amber-800" : "text-slate-900"}
            ringClass="ring-amber-500"
            icon={<AlertTriangle className="h-4 w-4 text-amber-500" />}
          />
          <SummaryCard
            label="Not Run"
            value={summary.notRun}
            total={summary.total}
            active={statusFilter === "not_run"}
            onClick={() => setStatusFilter((s) => (s === "not_run" ? "all" : "not_run"))}
            colorClass="text-slate-600"
            ringClass="ring-slate-400"
            icon={<CircleDashed className="h-4 w-4 text-slate-400" />}
          />
        </section>

        {/* Minimal Filter Row */}
        <section aria-label="Filters" className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search stories or results…"
              className="w-full rounded-lg border border-slate-200 bg-white pl-8.5 pr-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none"
            />
          </div>

          <select
            aria-label="Filter by skill"
            value={skillFilter}
            onChange={(e) => setSkillFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-slate-400 focus:outline-none"
          >
            <option value="all">All Test Suites</option>
            {skillOptions.map((opt) => (
              <option key={opt.slug} value={opt.slug}>
                {opt.label}
              </option>
            ))}
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setSkillFilter("all");
                setStatusFilter("all");
              }}
              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-500 hover:bg-slate-200/60 hover:text-slate-800"
            >
              <X className="h-3.5 w-3.5" />
              Reset
            </button>
          )}

          <button
            type="button"
            onClick={() => void loadDashboard()}
            title="Refresh"
            className="ml-auto inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-500 hover:bg-slate-50 hover:text-slate-800"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </section>

        {uploadNotice && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 flex items-center justify-between gap-4">
            <span>{uploadNotice}</span>
            <button
              type="button"
              onClick={() => setUploadNotice(null)}
              className="rounded-lg p-1 text-amber-700 hover:bg-amber-100"
              aria-label="Dismiss notice"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 flex items-center justify-between gap-4">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void loadDashboard()}
              className="rounded-lg border border-rose-300 bg-white px-3 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
            >
              Retry
            </button>
          </div>
        )}

        {/* Skill Groups */}
        {loading && journeys.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
            Loading test results…
          </div>
        ) : groupedJourneys.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
            <p className="text-sm font-medium text-slate-800">No stories match this filter</p>
            <p className="mt-1 text-xs text-slate-500">Clear your filters to see all journeys.</p>
          </div>
        ) : (
          <div className="space-y-6">
            {groupedJourneys.map((group) => (
              <section
                key={group.skill}
                className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs"
              >
                {/* Plain-English Skill Group Header */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-5 py-3.5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-baseline gap-2.5">
                      <h2 className="text-sm font-semibold text-slate-900">{group.title}</h2>
                      <span className="font-mono text-[11px] text-slate-400">{group.skill}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-medium text-slate-500 tabular-nums">
                      {group.passedCount} of {group.items.length} passed
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopySkillPrompt(group.skill)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-50 transition-colors"
                    >
                      {copiedSkill === group.skill ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5 text-slate-400" />
                          Copy Agent Prompt
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Spacious Story Rows */}
                <div className="divide-y divide-slate-100">
                  {group.items.map((journey) => {
                    const isFailed = journey.latestStatus === "failed";
                    const isBlocked = journey.latestStatus === "blocked";
                    const borderAccent = isFailed
                      ? "border-l-4 border-l-rose-500"
                      : isBlocked
                        ? "border-l-4 border-l-amber-400"
                        : journey.latestStatus === "passed"
                          ? "border-l-4 border-l-emerald-500"
                          : "border-l-4 border-l-transparent";

                    return (
                      <div
                        key={journey.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => {
                          setSelectedJourneyId(journey.id);
                          setSelectedRunId(journey.latestRun?.id ?? null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setSelectedJourneyId(journey.id);
                            setSelectedRunId(journey.latestRun?.id ?? null);
                          }
                        }}
                        className={`group px-5 py-4 hover:bg-slate-50/70 transition-colors cursor-pointer ${borderAccent}`}
                      >
                        <div className="flex items-start justify-between gap-4">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-baseline gap-2">
                              <h3 className="text-[15px] font-semibold text-slate-900 group-hover:text-blue-700 transition-colors">
                                {journey.title}
                              </h3>
                              <span className="font-mono text-xs text-slate-400">{journey.id}</span>
                            </div>

                            {journey.latestRun ? (
                              <p
                                className={`mt-2 text-sm leading-relaxed line-clamp-3 ${
                                  isFailed
                                    ? "rounded-lg bg-rose-50/80 border border-rose-200/70 px-3 py-2 text-rose-900"
                                    : isBlocked
                                      ? "rounded-lg bg-amber-50/80 border border-amber-200/70 px-3 py-2 text-amber-950"
                                      : "text-slate-600"
                                }`}
                              >
                                {journey.latestRun.summary}
                              </p>
                            ) : (
                              <p className="mt-1.5 text-sm text-slate-500 leading-relaxed line-clamp-2">
                                {journey.expected}
                              </p>
                            )}
                          </div>

                          <div className="flex flex-col items-end gap-1.5 shrink-0 pt-0.5">
                            <StatusPill status={journey.latestStatus} />
                            {journey.latestRun && (
                              <span
                                className="text-[11px] text-slate-400 tabular-nums"
                                title={formatShortDateTime(journey.latestRun.ranAt)}
                              >
                                {formatRelativeTime(journey.latestRun.ranAt)}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}
      </main>

      <JourneyDetailDrawer
        journey={selectedJourney}
        initialRunId={selectedRunId}
        onClose={() => {
          setSelectedJourneyId(null);
          setSelectedRunId(null);
        }}
        onRecordRunForJourney={(jId) => {
          setRecordDefaultJourneyId(jId);
          setRecordModalOpen(true);
        }}
      />

      <RecordRunModal
        open={recordModalOpen}
        journeys={journeys}
        defaultJourneyId={recordDefaultJourneyId}
        onClose={() => setRecordModalOpen(false)}
        onCreated={handleRunsCreated}
      />

      <AddJourneyModal
        open={addJourneyOpen}
        onClose={() => setAddJourneyOpen(false)}
        onCreated={handleJourneyCreated}
      />

      <PayloadReferenceModal
        open={payloadRefOpen}
        onClose={() => setPayloadRefOpen(false)}
      />
    </div>
  );
}

function SummaryCard({
  label,
  value,
  total,
  active,
  onClick,
  colorClass,
  ringClass,
  icon,
}: {
  label: string;
  value: number;
  total: number;
  active: boolean;
  onClick: () => void;
  colorClass: string;
  ringClass: string;
  icon: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`text-left rounded-2xl border bg-white px-4 py-3.5 shadow-2xs transition-all hover:border-slate-300 ${
        active ? `border-transparent ring-2 ${ringClass}` : "border-slate-200/90"
      }`}
    >
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-slate-500">{label}</span>
        {icon}
      </div>
      <div className="mt-1.5 flex items-baseline gap-1.5">
        <span className={`text-2xl font-semibold tracking-tight tabular-nums ${colorClass}`}>
          {value}
        </span>
        <span className="text-xs text-slate-400 tabular-nums">/ {total}</span>
      </div>
    </button>
  );
}
