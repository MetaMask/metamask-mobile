"use client";

import {
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  ExternalLink,
  FileCode2,
  FileText,
  Globe,
  Image as ImageIcon,
  Layers,
  Plus,
  Search,
  Terminal,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  formatDuration,
  formatRelativeTime,
  formatShortDateTime,
  isSafeDisplayUrl,
} from "@/lib/format";
import type { JourneyItem, LogLevel, TestRunDetail } from "@/lib/types";
import { StatusPill } from "./StatusPill";

type TabId = "steps" | "network" | "logs" | "scenario";

interface JourneyDetailDrawerProps {
  journey: JourneyItem | null;
  initialRunId?: string | null;
  onClose: () => void;
  onRecordRunForJourney: (journeyId: string) => void;
}

export function JourneyDetailDrawer({
  journey,
  initialRunId,
  onClose,
  onRecordRunForJourney,
}: JourneyDetailDrawerProps) {
  const [runs, setRuns] = useState<TestRunDetail[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<string>("");
  const [loadingRuns, setLoadingRuns] = useState(false);
  const [activeTab, setActiveTab] = useState<TabId>("steps");
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  const [expandedScreenshot, setExpandedScreenshot] = useState<string | null>(null);
  const [expandedNetIdx, setExpandedNetIdx] = useState<number | null>(null);
  const [netOnlyErrors, setNetOnlyErrors] = useState(false);
  const [netQuery, setNetQuery] = useState("");
  const [logLevel, setLogLevel] = useState<"all" | LogLevel>("all");
  const [logQuery, setLogQuery] = useState("");

  useEffect(() => {
    if (!journey) return;
    let cancelled = false;
    setLoadingRuns(true);
    setExpandedNetIdx(null);
    setExpandedScreenshot(null);
    setNetOnlyErrors(false);
    setNetQuery("");
    setLogLevel("all");
    setLogQuery("");

    fetch(`/api/runs?journeyId=${encodeURIComponent(journey.id)}&limit=50`, {
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("Failed to load runs"))))
      .then((data: { runs: TestRunDetail[] }) => {
        if (cancelled) return;
        setRuns(data.runs);
        if (data.runs.length > 0) {
          const preferred =
            initialRunId && data.runs.some((r) => r.id === initialRunId)
              ? initialRunId
              : data.runs[0].id;
          setSelectedRunId(preferred);
          setActiveTab("steps");
        } else {
          setSelectedRunId("");
          setActiveTab("scenario");
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRuns([]);
          setSelectedRunId("");
          setActiveTab("scenario");
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingRuns(false);
      });

    return () => {
      cancelled = true;
    };
  }, [journey, initialRunId]);

  useEffect(() => {
    if (!journey) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (expandedScreenshot) setExpandedScreenshot(null);
        else onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [journey, expandedScreenshot, onClose]);

  const activeRun = useMemo(
    () => runs.find((r) => r.id === selectedRunId) ?? runs[0] ?? null,
    [runs, selectedRunId],
  );

  const networkErrorCount = useMemo(
    () => (activeRun ? activeRun.network.filter((n) => n.status >= 400).length : 0),
    [activeRun],
  );

  const filteredNetwork = useMemo(() => {
    if (!activeRun) return [];
    const q = netQuery.trim().toLowerCase();
    return activeRun.network.filter((entry) => {
      if (netOnlyErrors && entry.status < 400) return false;
      if (
        q &&
        !entry.url.toLowerCase().includes(q) &&
        !entry.method.toLowerCase().includes(q) &&
        !String(entry.status).includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [activeRun, netOnlyErrors, netQuery]);

  const logErrorCount = useMemo(
    () => (activeRun ? activeRun.logs.filter((l) => l.level === "error").length : 0),
    [activeRun],
  );

  const filteredLogs = useMemo(() => {
    if (!activeRun) return [];
    const q = logQuery.trim().toLowerCase();
    return activeRun.logs.filter((entry) => {
      if (logLevel !== "all" && entry.level !== logLevel) return false;
      if (
        q &&
        !entry.message.toLowerCase().includes(q) &&
        !(entry.source ?? "").toLowerCase().includes(q) &&
        !(entry.stack ?? "").toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [activeRun, logLevel, logQuery]);

  if (!journey) return null;

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(journey.promptTemplate);
      setCopiedPrompt(true);
      setTimeout(() => setCopiedPrompt(false), 1800);
    } catch {
      // ignore clipboard error
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-slate-900/30 backdrop-blur-[1px]">
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`Journey ${journey.id} inspector`}
        className="relative z-10 flex h-full w-full max-w-3xl flex-col bg-white shadow-2xl border-l border-slate-200"
      >
        {/* Top Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-md bg-slate-900 px-2 py-0.5 font-mono text-xs font-semibold text-white">
                {journey.id}
              </span>
              <span className="text-xs font-medium text-slate-500">
                {journey.skill ? `${journey.skill} · ` : ""}
                {journey.feature} · {journey.category} · {journey.groupName}
              </span>
            </div>
            <h2 className="mt-1.5 text-lg font-semibold text-slate-900 truncate">
              {journey.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
            aria-label="Close drawer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Run Selector Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/80 px-6 py-3">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-500 shrink-0">
              Run
            </span>
            {loadingRuns ? (
              <span className="text-xs text-slate-500">Loading history…</span>
            ) : runs.length > 0 ? (
              <select
                value={activeRun?.id ?? ""}
                onChange={(e) => {
                  setSelectedRunId(e.target.value);
                  setExpandedNetIdx(null);
                }}
                aria-label="Select historical test run"
                className="min-w-0 max-w-md flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 shadow-xs focus:border-slate-500 focus:outline-none"
              >
                {runs.map((r, idx) => (
                  <option key={r.id} value={r.id}>
                    {idx === 0 ? "Latest · " : ""}
                    {r.status.toUpperCase()} · {r.platform}/{r.theme}/{r.environment} ·{" "}
                    {formatShortDateTime(r.ranAt)}
                  </option>
                ))}
              </select>
            ) : (
              <span className="text-xs text-slate-500">No runs recorded yet</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyPrompt}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
            >
              {copiedPrompt ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Copy Prompt
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => onRecordRunForJourney(journey.id)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 transition-colors"
            >
              <Plus className="h-3.5 w-3.5" />
              Record Run
            </button>
          </div>
        </div>

        {/* Run Metadata Header */}
        {activeRun ? (
          <div className="border-b border-slate-200 px-6 py-4 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <StatusPill status={activeRun.status} />
                <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                  {activeRun.platform} · {activeRun.theme} · {activeRun.environment}
                </span>
                {activeRun.buildRef && (
                  <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700">
                    {activeRun.buildRef}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-3 text-xs text-slate-500 tabular-nums">
                <span title={activeRun.ranAt}>
                  {formatShortDateTime(activeRun.ranAt)} ({formatRelativeTime(activeRun.ranAt)})
                </span>
                {activeRun.durationMs !== null && (
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5" />
                    {formatDuration(activeRun.durationMs)}
                  </span>
                )}
              </div>
            </div>
            <p className="mt-2.5 text-sm text-slate-800 leading-relaxed">{activeRun.summary}</p>
            <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
              {activeRun.reportedBy && <span>Reported by {activeRun.reportedBy}</span>}
              {activeRun.skillRunId && (
                <span className="font-mono text-[11px] text-indigo-600">
                  skill run: {activeRun.skillRunId}
                </span>
              )}
              <span className="font-mono text-[11px] text-slate-400">id: {activeRun.id}</span>
              {isSafeDisplayUrl(activeRun.agentSessionUrl) && (
                <a
                  href={activeRun.agentSessionUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-blue-600 hover:text-blue-700 hover:underline"
                >
                  Agent session
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          </div>
        ) : (
          !loadingRuns && (
            <div className="border-b border-slate-200 bg-slate-50 px-6 py-4 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <StatusPill status="not_run" />
                <p className="text-xs text-slate-600">
                  This journey has not been executed yet. Copy the agent prompt or record a run JSON.
                </p>
              </div>
            </div>
          )
        )}

        {/* Tabs */}
        <div className="flex items-center gap-1 border-b border-slate-200 px-6 bg-white">
          <TabButton
            active={activeTab === "steps"}
            onClick={() => setActiveTab("steps")}
            icon={<Layers className="h-3.5 w-3.5" />}
            label="Steps & Screenshots"
            count={activeRun?.steps.length ?? 0}
          />
          <TabButton
            active={activeTab === "network"}
            onClick={() => setActiveTab("network")}
            icon={<Globe className="h-3.5 w-3.5" />}
            label="Network"
            count={activeRun?.network.length ?? 0}
            alertCount={networkErrorCount}
          />
          <TabButton
            active={activeTab === "logs"}
            onClick={() => setActiveTab("logs")}
            icon={<Terminal className="h-3.5 w-3.5" />}
            label="Logs & Errors"
            count={activeRun?.logs.length ?? 0}
            alertCount={logErrorCount}
          />
          <TabButton
            active={activeTab === "scenario"}
            onClick={() => setActiveTab("scenario")}
            icon={<FileText className="h-3.5 w-3.5" />}
            label="Scenario"
          />
        </div>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {activeTab === "steps" && (
            <div>
              {!activeRun || activeRun.steps.length === 0 ? (
                <EmptyState
                  title="No step checkpoints captured"
                  description="Include a `steps` array when posting to POST /api/runs to inspect step-by-step pass/fail status, timings, notes, and screenshots."
                />
              ) : (
                <ol className="space-y-2.5">
                  {activeRun.steps.map((step, idx) => (
                    <li
                      key={`${step.index}-${idx}`}
                      className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-slate-100 font-mono text-[11px] font-semibold text-slate-700">
                            {step.index}
                          </span>
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-900">{step.name}</p>
                            {step.note && (
                              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                                {step.note}
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {step.durationMs !== undefined && (
                            <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                              {formatDuration(step.durationMs)}
                            </span>
                          )}
                          <StatusPill status={step.status} size="xs" />
                        </div>
                      </div>
                      {isSafeDisplayUrl(step.screenshotUrl) && (
                        <div className="mt-3 pl-7">
                          <button
                            type="button"
                            onClick={() => setExpandedScreenshot(step.screenshotUrl ?? null)}
                            className="group relative inline-flex items-center gap-2 overflow-hidden rounded-lg border border-slate-200 bg-slate-50 p-1.5 hover:border-slate-400 transition-colors"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={step.screenshotUrl}
                              alt={`Step ${step.index}: ${step.name}`}
                              className="h-20 w-auto rounded object-cover"
                            />
                            <span className="pr-2 text-xs font-medium text-slate-600 group-hover:text-slate-900 inline-flex items-center gap-1">
                              <ImageIcon className="h-3.5 w-3.5" />
                              Preview
                            </span>
                          </button>
                        </div>
                      )}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}

          {activeTab === "network" && (
            <div className="space-y-3">
              {!activeRun || activeRun.network.length === 0 ? (
                <EmptyState
                  title="No network requests captured"
                  description="Include a `network` array in your run payload to inspect HTTP methods, paths, status codes, timings, and payloads."
                />
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative flex-1 min-w-[200px]">
                      <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                      <input
                        type="text"
                        value={netQuery}
                        onChange={(e) => setNetQuery(e.target.value)}
                        placeholder="Filter by URL, method, or status…"
                        className="w-full rounded-lg border border-slate-300 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setNetOnlyErrors((v) => !v)}
                      className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                        netOnlyErrors
                          ? "border-rose-300 bg-rose-50 text-rose-700"
                          : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      4xx / 5xx only ({networkErrorCount})
                    </button>
                  </div>

                  <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200">
                        <tr>
                          <th className="w-6 px-2 py-2" />
                          <th className="px-2.5 py-2">Method</th>
                          <th className="px-2.5 py-2">URL / Path</th>
                          <th className="px-2.5 py-2 text-right">Status</th>
                          <th className="px-3 py-2 text-right">Time</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredNetwork.map((req, idx) => {
                          const isExpanded = expandedNetIdx === idx;
                          const isErr = req.status >= 400;
                          const statusColor =
                            req.status >= 500
                              ? "bg-rose-100 text-rose-800 ring-rose-600/20"
                              : req.status >= 400
                                ? "bg-amber-100 text-amber-800 ring-amber-600/20"
                                : req.status >= 200 && req.status < 300
                                  ? "bg-emerald-50 text-emerald-700 ring-emerald-600/20"
                                  : "bg-slate-100 text-slate-700 ring-slate-500/20";
                          const hasBody = Boolean(req.requestBody || req.responseBody);

                          return (
                            <tr
                              key={`${req.method}-${req.url}-${idx}`}
                              className={`group align-top ${isErr ? "bg-rose-50/30" : ""}`}
                            >
                              <td className="px-2 py-2.5 text-slate-400">
                                {hasBody && (
                                  <button
                                    type="button"
                                    onClick={() => setExpandedNetIdx(isExpanded ? null : idx)}
                                    aria-label="Toggle request details"
                                    className="p-0.5 hover:text-slate-700"
                                  >
                                    {isExpanded ? (
                                      <ChevronDown className="h-3.5 w-3.5" />
                                    ) : (
                                      <ChevronRight className="h-3.5 w-3.5" />
                                    )}
                                  </button>
                                )}
                              </td>
                              <td className="px-2.5 py-2.5 font-mono font-semibold text-slate-700 whitespace-nowrap">
                                {req.method}
                              </td>
                              <td className="px-2.5 py-2.5 font-mono text-[11px] text-slate-800 break-all">
                                <button
                                  type="button"
                                  onClick={() =>
                                    hasBody ? setExpandedNetIdx(isExpanded ? null : idx) : undefined
                                  }
                                  className={`text-left ${hasBody ? "hover:underline" : "cursor-default"}`}
                                >
                                  {req.url}
                                </button>
                                {isExpanded && hasBody && (
                                  <div className="mt-2.5 space-y-2">
                                    {req.requestBody && (
                                      <div>
                                        <div className="text-[10px] font-sans font-semibold uppercase tracking-wider text-slate-500">
                                          Request Body
                                        </div>
                                        <pre className="mt-1 max-h-44 overflow-auto rounded-lg bg-slate-900 p-2.5 font-mono text-[11px] text-slate-100 whitespace-pre-wrap break-all">
                                          {req.requestBody}
                                        </pre>
                                      </div>
                                    )}
                                    {req.responseBody && (
                                      <div>
                                        <div className="text-[10px] font-sans font-semibold uppercase tracking-wider text-slate-500">
                                          Response Body
                                        </div>
                                        <pre className="mt-1 max-h-44 overflow-auto rounded-lg bg-slate-900 p-2.5 font-mono text-[11px] text-slate-100 whitespace-pre-wrap break-all">
                                          {req.responseBody}
                                        </pre>
                                      </div>
                                    )}
                                  </div>
                                )}
                              </td>
                              <td className="px-2.5 py-2.5 text-right whitespace-nowrap">
                                <span
                                  className={`inline-flex items-center rounded-md px-1.5 py-0.5 font-mono text-[11px] font-semibold ring-1 ring-inset ${statusColor}`}
                                >
                                  {req.status || "ERR"}
                                </span>
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono text-[11px] text-slate-500 tabular-nums whitespace-nowrap">
                                {formatDuration(req.durationMs)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          )}

          {activeTab === "logs" && (
            <div className="space-y-3">
              {!activeRun || activeRun.logs.length === 0 ? (
                <EmptyState
                  title="No logs or errors captured"
                  description="Include a `logs` array in your run payload to inspect console output, warnings, and stack traces."
                />
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative flex-1 min-w-[200px]">
                      <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                      <input
                        type="text"
                        value={logQuery}
                        onChange={(e) => setLogQuery(e.target.value)}
                        placeholder="Search log messages, sources, or stack traces…"
                        className="w-full rounded-lg border border-slate-300 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
                      />
                    </div>
                    <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5 text-xs">
                      {(["all", "error", "warn", "info", "debug"] as const).map((lvl) => (
                        <button
                          key={lvl}
                          type="button"
                          onClick={() => setLogLevel(lvl)}
                          className={`rounded-md px-2 py-1 font-medium capitalize transition-colors ${
                            logLevel === lvl
                              ? "bg-slate-900 text-white"
                              : "text-slate-600 hover:text-slate-900"
                          }`}
                        >
                          {lvl}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    {filteredLogs.map((log, idx) => {
                      const badgeStyle =
                        log.level === "error"
                          ? "bg-rose-100 text-rose-800 ring-rose-600/20"
                          : log.level === "warn"
                            ? "bg-amber-100 text-amber-800 ring-amber-600/20"
                            : log.level === "info"
                              ? "bg-blue-50 text-blue-700 ring-blue-600/20"
                              : "bg-slate-100 text-slate-600 ring-slate-500/20";

                      return (
                        <div
                          key={`${log.level}-${idx}`}
                          className="rounded-xl border border-slate-200 bg-white p-3"
                        >
                          <div className="flex flex-wrap items-center gap-2 text-[11px]">
                            <span
                              className={`inline-flex items-center rounded px-1.5 py-0.5 font-mono font-semibold uppercase ring-1 ring-inset ${badgeStyle}`}
                            >
                              {log.level}
                            </span>
                            {log.source && (
                              <span className="font-mono font-medium text-slate-600">
                                {log.source}
                              </span>
                            )}
                            {log.timestamp && (
                              <span className="font-mono text-slate-400 tabular-nums">
                                {log.timestamp}
                              </span>
                            )}
                          </div>
                          <p className="mt-1.5 font-mono text-xs text-slate-900 whitespace-pre-wrap break-words">
                            {log.message}
                          </p>
                          {log.stack && (
                            <pre className="mt-2 max-h-48 overflow-auto rounded-lg bg-slate-950 p-2.5 font-mono text-[11px] text-rose-200 whitespace-pre-wrap break-words">
                              {log.stack}
                            </pre>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}

          {activeTab === "scenario" && (
            <div className="space-y-5">
              <section className="rounded-xl border border-slate-200 bg-white p-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Scenario Steps
                </h3>
                <div className="mt-2.5 space-y-2 text-sm text-slate-800 whitespace-pre-line leading-relaxed">
                  {journey.scenario}
                </div>
              </section>

              <section className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-emerald-800">
                  Expected Result
                </h3>
                <p className="mt-2 text-sm text-emerald-950 leading-relaxed">{journey.expected}</p>
              </section>

              <section className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-600">
                    <FileCode2 className="h-3.5 w-3.5" />
                    Agent Prompt
                  </h3>
                  <button
                    type="button"
                    onClick={handleCopyPrompt}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors"
                  >
                    {copiedPrompt ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy Prompt
                      </>
                    )}
                  </button>
                </div>
                <pre className="mt-2.5 rounded-lg bg-slate-900 p-3 font-mono text-xs text-slate-100 whitespace-pre-wrap leading-relaxed">
                  {journey.promptTemplate}
                </pre>
              </section>
            </div>
          )}
        </div>
      </aside>

      {/* Lightbox for screenshot */}
      {expandedScreenshot && isSafeDisplayUrl(expandedScreenshot) && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-6"
          onClick={() => setExpandedScreenshot(null)}
        >
          <div className="relative max-h-[90vh] max-w-4xl">
            <button
              type="button"
              onClick={() => setExpandedScreenshot(null)}
              className="absolute -top-10 right-0 rounded-lg bg-white/10 p-1.5 text-white hover:bg-white/20"
              aria-label="Close screenshot preview"
            >
              <X className="h-5 w-5" />
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={expandedScreenshot}
              alt="Step screenshot preview"
              className="max-h-[85vh] w-auto rounded-xl shadow-2xl border border-white/10"
              onClick={(e) => e.stopPropagation()}
            />
          </div>
        </div>
      )}
    </div>
  );
}

function TabButton({
  active,
  onClick,
  icon,
  label,
  count,
  alertCount = 0,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  count?: number;
  alertCount?: number;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`relative inline-flex items-center gap-1.5 border-b-2 px-3 py-3 text-xs font-medium transition-colors whitespace-nowrap ${
        active
          ? "border-slate-900 text-slate-900"
          : "border-transparent text-slate-500 hover:text-slate-800"
      }`}
    >
      {icon}
      <span>{label}</span>
      {count !== undefined && (
        <span className="rounded-full bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
          {count}
        </span>
      )}
      {alertCount > 0 && (
        <span className="rounded-full bg-rose-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-rose-700">
          {alertCount}
        </span>
      )}
    </button>
  );
}

function EmptyState({ title, description }: { title: string; description: string }) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-6 py-10 text-center">
      <p className="text-sm font-medium text-slate-800">{title}</p>
      <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto leading-relaxed">{description}</p>
    </div>
  );
}
