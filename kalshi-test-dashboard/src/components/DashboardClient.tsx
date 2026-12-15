"use client";

import {
  BookOpen,
  Check,
  CheckCircle2,
  CircleDashed,
  Clock,
  Copy,
  Layers,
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
import { HistoryDots, StatusPill } from "./StatusPill";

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
  const [viewer, setViewer] = useState<JourneysResponse["viewer"] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [featureFilter, setFeatureFilter] = useState("all");
  const [skillFilter, setSkillFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [platformFilter, setPlatformFilter] = useState("all");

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
        setError("Authentication required. Sign in to view the Visual Test Dashboard.");
        return;
      }
      if (!res.ok) {
        throw new Error(`Request failed with status ${res.status}`);
      }
      const data = (await res.json()) as JourneysResponse;
      setJourneys(data.journeys);
      setSummary(data.summary);
      setViewer(data.viewer);
    } catch {
      setError("Could not load journeys. Check server status and retry.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const featureOptions = useMemo(
    () => Array.from(new Set(journeys.map((j) => j.feature))).sort(),
    [journeys],
  );
  const skillOptions = useMemo(
    () => Array.from(new Set(journeys.map((j) => j.skill ?? "Unassigned"))),
    [journeys],
  );
  const platformOptions = useMemo(() => {
    const set = new Set<string>(["ios", "android", "web"]);
    for (const j of journeys) {
      if (j.latestRun?.platform) set.add(j.latestRun.platform);
    }
    return Array.from(set).sort();
  }, [journeys]);

  const filteredJourneys = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return journeys.filter((j) => {
      if (featureFilter !== "all" && j.feature !== featureFilter) return false;
      if (skillFilter !== "all" && (j.skill ?? "Unassigned") !== skillFilter) return false;
      if (statusFilter !== "all" && j.latestStatus !== statusFilter) return false;
      if (platformFilter !== "all") {
        const hasPlatform =
          j.latestRun?.platform === platformFilter ||
          j.recentRuns.some((r) => r.platform === platformFilter);
        if (!hasPlatform) return false;
      }
      if (q) {
        const hay = `${j.id} ${j.title} ${j.feature} ${j.skill ?? ""} ${j.category} ${j.groupName} ${
          j.latestRun?.summary ?? ""
        }`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [journeys, searchQuery, featureFilter, skillFilter, statusFilter, platformFilter]);

  const groupedJourneys = useMemo(() => {
    const groups = new Map<
      string,
      { skill: string; subtitle: string; items: JourneyItem[]; passedCount: number }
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
          subtitle: j.groupName,
          items: [j],
          passedCount: j.latestStatus === "passed" ? 1 : 0,
        });
      }
    }
    return Array.from(groups.values());
  }, [filteredJourneys]);

  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    featureFilter !== "all" ||
    skillFilter !== "all" ||
    statusFilter !== "all" ||
    platformFilter !== "all";

  const selectedJourney = useMemo(
    () => journeys.find((j) => j.id === selectedJourneyId) ?? null,
    [journeys, selectedJourneyId],
  );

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

  const handleRunsCreated = async (runs: TestRunDetail[]) => {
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
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Navigation */}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white shadow-xs">
              <Layers className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-semibold tracking-tight text-slate-900 sm:text-base">
                  MetaMask Mobile Visual Test Dashboard
                </h1>
                <span className="hidden sm:inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                  Kalshi &amp; Journeys
                </span>
              </div>
              <p className="text-xs text-slate-500">
                User journey runs, checkpoints, network traces, and error logs
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {viewer && (
              <span
                className="hidden md:inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600"
                title={viewer.simulated ? "Local development simulated viewer" : "Signed-in viewer"}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                {viewer.name}
                {viewer.simulated && <span className="text-slate-400">(dev)</span>}
              </span>
            )}
            <button
              type="button"
              onClick={() => setPayloadRefOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
            >
              <BookOpen className="h-3.5 w-3.5" />
              Agent Payload
            </button>
            <button
              type="button"
              onClick={() => setAddJourneyOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Journey
            </button>
            <button
              type="button"
              onClick={() => {
                setRecordDefaultJourneyId(journeys[0]?.id ?? null);
                setRecordModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 shadow-xs transition-colors"
            >
              <Upload className="h-3.5 w-3.5" />
              Record Run
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 space-y-6">
        {/* Summary Bar */}
        <section
          aria-label="Test summary metrics"
          className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5"
        >
          <StatCard
            label="Total Journeys"
            value={String(summary.total)}
            icon={<Layers className="h-4 w-4 text-slate-500" />}
          />
          <StatCard
            label="Passed"
            value={String(summary.passed)}
            accent="text-emerald-700"
            icon={<CheckCircle2 className="h-4 w-4 text-emerald-600" />}
          />
          <StatCard
            label="Failed"
            value={String(summary.failed)}
            sublabel={summary.blocked > 0 ? `+ ${summary.blocked} blocked` : undefined}
            accent={summary.failed > 0 ? "text-rose-700" : "text-slate-900"}
            icon={<XCircle className="h-4 w-4 text-rose-500" />}
          />
          <StatCard
            label="Not Run"
            value={String(summary.notRun)}
            accent="text-slate-600"
            icon={<CircleDashed className="h-4 w-4 text-slate-400" />}
          />
          <StatCard
            label="Last Tested"
            value={summary.lastTestedAt ? formatRelativeTime(summary.lastTestedAt) : "Never"}
            sublabel={summary.lastTestedAt ? formatShortDateTime(summary.lastTestedAt) : "No runs yet"}
            icon={<Clock className="h-4 w-4 text-slate-500" />}
            className="col-span-2 sm:col-span-1"
          />
        </section>

        {/* Filters */}
        <section
          aria-label="Journey filters"
          className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-3 shadow-2xs"
        >
          <div className="relative flex-1 min-w-[220px]">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by ID, title, or summary…"
              className="w-full rounded-lg border border-slate-200 bg-slate-50/70 pl-8.5 pr-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:bg-white focus:outline-none"
            />
          </div>

          <FilterSelect
            ariaLabel="Filter by feature"
            value={featureFilter}
            onChange={setFeatureFilter}
            allLabel="All Features"
            options={featureOptions}
          />
          <FilterSelect
            ariaLabel="Filter by skill"
            value={skillFilter}
            onChange={setSkillFilter}
            allLabel="All Skills"
            options={skillOptions}
          />
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-slate-400 focus:outline-none"
          >
            <option value="all">All Statuses</option>
            <option value="passed">Passed</option>
            <option value="failed">Failed</option>
            <option value="blocked">Blocked</option>
            <option value="not_run">Not Run</option>
          </select>
          <FilterSelect
            ariaLabel="Filter by platform"
            value={platformFilter}
            onChange={setPlatformFilter}
            allLabel="All Platforms"
            options={platformOptions}
          />

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setFeatureFilter("all");
                setSkillFilter("all");
                setStatusFilter("all");
                setPlatformFilter("all");
              }}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            >
              <X className="h-3.5 w-3.5" />
              Clear
            </button>
          )}

          <button
            type="button"
            onClick={() => void loadDashboard()}
            title="Refresh"
            className="ml-auto inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </section>

        {/* Error banner */}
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

        {/* Journey Groups */}
        {loading && journeys.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            Loading visual test journeys…
          </div>
        ) : groupedJourneys.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
            <p className="text-sm font-medium text-slate-800">No journeys match your filters</p>
            <p className="mt-1 text-xs text-slate-500">
              Adjust your filters or add a new journey to the catalog.
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {groupedJourneys.map((group) => (
              <section
                key={group.skill}
                className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/80 px-4 py-2.5 sm:px-5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center rounded-md bg-indigo-50 px-2 py-0.5 font-mono text-xs font-semibold text-indigo-700 ring-1 ring-inset ring-indigo-600/20">
                      {group.skill}
                    </span>
                    <span className="text-xs font-medium text-slate-500">{group.subtitle}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-medium text-emerald-700 ring-1 ring-emerald-600/20">
                      {group.passedCount}/{group.items.length} passed
                    </span>
                    <span className="rounded-full bg-white px-2 py-0.5 font-mono text-[11px] font-medium text-slate-500 ring-1 ring-slate-200">
                      {group.items.length} {group.items.length === 1 ? "story" : "stories"}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopySkillPrompt(group.skill)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-50 transition-colors"
                    >
                      {copiedSkill === group.skill ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5 text-slate-500" />
                          Copy Agent Prompt
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <div className="divide-y divide-slate-100">
                  {group.items.map((journey) => (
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
                      className="group flex flex-col gap-3 px-4 py-3.5 hover:bg-slate-50/80 transition-colors cursor-pointer sm:px-5 lg:flex-row lg:items-center lg:gap-4"
                    >
                      {/* ID + Title + Summary */}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center rounded-md bg-slate-900 px-2 py-0.5 font-mono text-xs font-semibold text-white">
                            {journey.id}
                          </span>
                          <span className="text-sm font-semibold text-slate-900 group-hover:text-blue-700 transition-colors">
                            {journey.title}
                          </span>
                          <span className="inline-flex items-center rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
                            {journey.feature}
                          </span>
                        </div>
                        <p className="mt-1 truncate text-xs text-slate-500">
                          {journey.latestRun
                            ? journey.latestRun.summary
                            : "No test runs recorded yet — click to inspect scenario or copy prompt."}
                        </p>
                      </div>

                      {/* Metadata columns */}
                      <div className="flex flex-wrap items-center gap-3 sm:gap-5 lg:shrink-0">
                        <div className="w-24">
                          <StatusPill status={journey.latestStatus} />
                        </div>

                        <div className="w-32 text-xs tabular-nums">
                          {journey.latestRun ? (
                            <div>
                              <div className="font-medium text-slate-700">
                                {formatShortDateTime(journey.latestRun.ranAt)}
                              </div>
                              <div className="text-[11px] text-slate-400">
                                {formatRelativeTime(journey.latestRun.ranAt)} ·{" "}
                                {journey.latestRun.platform}
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </div>

                        <div className="w-24">
                          <HistoryDots runs={journey.recentRuns} />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </main>

      {/* Detail Drawer */}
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

      {/* Modals */}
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

function StatCard({
  label,
  value,
  sublabel,
  accent = "text-slate-900",
  icon,
  className = "",
}: {
  label: string;
  value: string;
  sublabel?: string;
  accent?: string;
  icon: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-xl border border-slate-200 bg-white px-4 py-3.5 shadow-2xs ${className}`}
    >
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-slate-500">{label}</span>
        {icon}
      </div>
      <div className={`mt-1.5 text-2xl font-semibold tracking-tight tabular-nums ${accent}`}>
        {value}
      </div>
      {sublabel && <div className="mt-0.5 text-[11px] text-slate-400">{sublabel}</div>}
    </div>
  );
}

function FilterSelect({
  ariaLabel,
  value,
  onChange,
  allLabel,
  options,
}: {
  ariaLabel: string;
  value: string;
  onChange: (value: string) => void;
  allLabel: string;
  options: string[];
}) {
  return (
    <select
      aria-label={ariaLabel}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-slate-400 focus:outline-none"
    >
      <option value="all">{allLabel}</option>
      {options.map((opt) => (
        <option key={opt} value={opt}>
          {opt}
        </option>
      ))}
    </select>
  );
}
