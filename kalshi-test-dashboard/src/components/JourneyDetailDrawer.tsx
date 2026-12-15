"use client";

import {
  ChevronDown,
  ChevronRight,
  Clock,
  ExternalLink,
  Image as ImageIcon,
  Plus,
  Search,
  Wrench,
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

  const [expandedScreenshot, setExpandedScreenshot] = useState<string | null>(null);
  const [techOpen, setTechOpen] = useState(false);
  const [techTab, setTechTab] = useState<"network" | "logs" | "scenario">("network");
  const [expandedNetIdx, setExpandedNetIdx] = useState<number | null>(null);
  const [netOnlyErrors, setNetOnlyErrors] = useState(false);
  const [netQuery, setNetQuery] = useState("");
  const [logLevel, setLogLevel] = useState<"all" | LogLevel>("all");
  const [logQuery, setLogQuery] = useState("");

  useEffect(() => {
    if (!journey) return;
    let cancelled = false;
    setLoadingRuns(true);
    setTechOpen(false);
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
        } else {
          setSelectedRunId("");
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRuns([]);
          setSelectedRunId("");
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

  const outcomeTone =
    activeRun?.status === "passed"
      ? "border-emerald-200 bg-emerald-50/60"
      : activeRun?.status === "failed"
        ? "border-rose-200 bg-rose-50/70"
        : activeRun?.status === "blocked"
          ? "border-amber-200 bg-amber-50/70"
          : "border-slate-200 bg-slate-50/70";

  const totalTechAlerts = networkErrorCount + logErrorCount;

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-slate-900/30 backdrop-blur-[1px]">
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`Story ${journey.id} details`}
        className="relative z-10 flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl border-l border-slate-200"
      >
        {/* Clean Drawer Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span className="font-mono text-slate-400">{journey.id}</span>
              <span>·</span>
              <span>{journey.groupName}</span>
            </div>
            <h2 className="mt-1 text-lg font-semibold text-slate-900 leading-snug">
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
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-6 py-2.5">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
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
                className="min-w-0 max-w-sm flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-slate-400 focus:outline-none"
              >
                {runs.map((r, idx) => (
                  <option key={r.id} value={r.id}>
                    {idx === 0 ? "Latest · " : ""}
                    {r.status.toUpperCase()} · {formatShortDateTime(r.ranAt)}
                  </option>
                ))}
              </select>
            ) : (
              <span className="text-xs text-slate-500">No runs recorded yet</span>
            )}
          </div>
          <button
            type="button"
            onClick={() => onRecordRunForJourney(journey.id)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 transition-colors"
          >
            <Plus className="h-3.5 w-3.5" />
            Record Run
          </button>
        </div>

        {/* Scrollable Plain-English Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* What Happened vs. Expected */}
          <section className={`rounded-2xl border p-4.5 space-y-3.5 ${outcomeTone}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <StatusPill status={activeRun?.status ?? "not_run"} />
              {activeRun && (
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
              )}
            </div>

            <div>
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                What happened
              </h3>
              <p className="mt-1 text-sm text-slate-900 leading-relaxed">
                {activeRun
                  ? activeRun.summary
                  : "This story has not been tested yet. Copy the skill prompt from the dashboard or click Record Run to log a result."}
              </p>
            </div>

            <div className="border-t border-black/5 pt-3">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                What we expected
              </h3>
              <p className="mt-1 text-sm text-slate-700 leading-relaxed">{journey.expected}</p>
            </div>
          </section>

          {/* Plain-English Steps & Screenshots */}
          <section>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">
              {activeRun ? `Steps (${activeRun.steps.length})` : "Test Steps"}
            </h3>

            {activeRun ? (
              activeRun.steps.length > 0 ? (
                <ol className="space-y-2.5">
                  {activeRun.steps.map((step, idx) => (
                    <li
                      key={`${step.index}-${idx}`}
                      className="rounded-xl border border-slate-200 bg-white p-3.5"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[11px] font-semibold text-slate-600">
                            {step.index}
                          </span>
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-900">{step.name}</p>
                            {step.note && (
                              <p className="mt-1 text-xs text-slate-600 leading-relaxed whitespace-pre-line">
                                {step.note}
                              </p>
                            )}
                          </div>
                        </div>
                        <StatusPill status={step.status} size="xs" />
                      </div>
                      {isSafeDisplayUrl(step.screenshotUrl) && (
                        <div className="mt-3 pl-7">
                          <button
                            type="button"
                            onClick={() => setExpandedScreenshot(step.screenshotUrl ?? null)}
                            className="group inline-flex items-center gap-2 overflow-hidden rounded-lg border border-slate-200 bg-slate-50 p-1.5 hover:border-slate-400 transition-colors"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={step.screenshotUrl}
                              alt={`Step ${step.index}: ${step.name}`}
                              className="h-20 w-auto rounded object-cover"
                            />
                            <span className="pr-2 text-xs font-medium text-slate-600 group-hover:text-slate-900 inline-flex items-center gap-1">
                              <ImageIcon className="h-3.5 w-3.5" />
                              View
                            </span>
                          </button>
                        </div>
                      )}
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 px-4 py-5 text-xs text-slate-500">
                  No step-by-step checkpoints were included in this run.
                </p>
              )
            ) : (
              <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-700 whitespace-pre-line leading-relaxed">
                {journey.scenario}
              </div>
            )}
          </section>

          {/* Collapsed Technical Details Accordion (for engineers) */}
          <section className="rounded-2xl border border-slate-200 bg-slate-50/50 overflow-hidden">
            <button
              type="button"
              onClick={() => setTechOpen((o) => !o)}
              className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-slate-100/70 transition-colors"
              aria-expanded={techOpen}
            >
              <div className="flex items-center gap-2">
                <Wrench className="h-4 w-4 text-slate-400" />
                <span className="text-xs font-semibold text-slate-700">
                  Technical Details (for engineers)
                </span>
                {activeRun && (
                  <span className="text-[11px] text-slate-400">
                    {activeRun.network.length} requests · {activeRun.logs.length} logs
                  </span>
                )}
                {totalTechAlerts > 0 && (
                  <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
                    {totalTechAlerts} {totalTechAlerts === 1 ? "issue" : "issues"}
                  </span>
                )}
              </div>
              {techOpen ? (
                <ChevronDown className="h-4 w-4 text-slate-400" />
              ) : (
                <ChevronRight className="h-4 w-4 text-slate-400" />
              )}
            </button>

            {techOpen && (
              <div className="border-t border-slate-200 bg-white px-4 py-4 space-y-4">
                {activeRun && (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-500 font-mono">
                    <span>
                      {activeRun.platform} / {activeRun.theme} / {activeRun.environment}
                    </span>
                    {activeRun.buildRef && <span>build: {activeRun.buildRef}</span>}
                    {activeRun.reportedBy && <span>by: {activeRun.reportedBy}</span>}
                    {activeRun.skillRunId && <span>skillRun: {activeRun.skillRunId}</span>}
                    <span>run: {activeRun.id}</span>
                    {isSafeDisplayUrl(activeRun.agentSessionUrl) && (
                      <a
                        href={activeRun.agentSessionUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-sans font-medium text-blue-600 hover:underline"
                      >
                        Agent session
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                )}

                <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setTechTab("network")}
                    className={`rounded-md px-3 py-1 font-medium transition-colors ${
                      techTab === "network"
                        ? "bg-white text-slate-900 shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Network ({activeRun?.network.length ?? 0})
                  </button>
                  <button
                    type="button"
                    onClick={() => setTechTab("logs")}
                    className={`rounded-md px-3 py-1 font-medium transition-colors ${
                      techTab === "logs"
                        ? "bg-white text-slate-900 shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Logs ({activeRun?.logs.length ?? 0})
                  </button>
                  <button
                    type="button"
                    onClick={() => setTechTab("scenario")}
                    className={`rounded-md px-3 py-1 font-medium transition-colors ${
                      techTab === "scenario"
                        ? "bg-white text-slate-900 shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Scenario
                  </button>
                </div>

                {techTab === "network" && (
                  <div className="space-y-2.5">
                    {!activeRun || activeRun.network.length === 0 ? (
                      <p className="text-xs text-slate-500">No network requests captured.</p>
                    ) : (
                      <>
                        <div className="flex flex-wrap items-center gap-2">
                          <div className="relative flex-1 min-w-[160px]">
                            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                            <input
                              type="text"
                              value={netQuery}
                              onChange={(e) => setNetQuery(e.target.value)}
                              placeholder="Filter URL or status…"
                              className="w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => setNetOnlyErrors((v) => !v)}
                            className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                              netOnlyErrors
                                ? "border-rose-300 bg-rose-50 text-rose-700"
                                : "border-slate-200 bg-white text-slate-600"
                            }`}
                          >
                            4xx/5xx ({networkErrorCount})
                          </button>
                        </div>

                        <div className="overflow-hidden rounded-lg border border-slate-200">
                          <table className="w-full border-collapse text-left text-xs">
                            <thead className="bg-slate-50 text-[10px] font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200">
                              <tr>
                                <th className="px-2.5 py-1.5">Method</th>
                                <th className="px-2.5 py-1.5">URL</th>
                                <th className="px-2.5 py-1.5 text-right">Status</th>
                                <th className="px-2.5 py-1.5 text-right">Time</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {filteredNetwork.map((req, idx) => {
                                const isExpanded = expandedNetIdx === idx;
                                const hasBody = Boolean(req.requestBody || req.responseBody);
                                const statusColor =
                                  req.status >= 400
                                    ? "bg-rose-100 text-rose-800"
                                    : req.status >= 200 && req.status < 300
                                      ? "bg-emerald-50 text-emerald-700"
                                      : "bg-slate-100 text-slate-700";

                                return (
                                  <tr key={`${req.method}-${req.url}-${idx}`} className="align-top">
                                    <td className="px-2.5 py-2 font-mono font-semibold text-slate-700 whitespace-nowrap">
                                      {req.method}
                                    </td>
                                    <td className="px-2.5 py-2 font-mono text-[11px] text-slate-700 break-all">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          hasBody
                                            ? setExpandedNetIdx(isExpanded ? null : idx)
                                            : undefined
                                        }
                                        className={`text-left ${hasBody ? "hover:underline" : "cursor-default"}`}
                                      >
                                        {req.url}
                                      </button>
                                      {isExpanded && hasBody && (
                                        <div className="mt-2 space-y-2">
                                          {req.requestBody && (
                                            <pre className="max-h-36 overflow-auto rounded bg-slate-900 p-2 font-mono text-[11px] text-slate-100 whitespace-pre-wrap break-all">
                                              {req.requestBody}
                                            </pre>
                                          )}
                                          {req.responseBody && (
                                            <pre className="max-h-36 overflow-auto rounded bg-slate-900 p-2 font-mono text-[11px] text-slate-100 whitespace-pre-wrap break-all">
                                              {req.responseBody}
                                            </pre>
                                          )}
                                        </div>
                                      )}
                                    </td>
                                    <td className="px-2.5 py-2 text-right whitespace-nowrap">
                                      <span
                                        className={`inline-flex rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold ${statusColor}`}
                                      >
                                        {req.status || "ERR"}
                                      </span>
                                    </td>
                                    <td className="px-2.5 py-2 text-right font-mono text-[11px] text-slate-500 whitespace-nowrap">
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

                {techTab === "logs" && (
                  <div className="space-y-2.5">
                    {!activeRun || activeRun.logs.length === 0 ? (
                      <p className="text-xs text-slate-500">No console logs or errors captured.</p>
                    ) : (
                      <>
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            value={logQuery}
                            onChange={(e) => setLogQuery(e.target.value)}
                            placeholder="Search logs…"
                            className="flex-1 min-w-[160px] rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
                          />
                          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px]">
                            {(["all", "error", "warn", "info"] as const).map((lvl) => (
                              <button
                                key={lvl}
                                type="button"
                                onClick={() => setLogLevel(lvl)}
                                className={`rounded px-2 py-0.5 font-medium capitalize ${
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
                          {filteredLogs.map((log, idx) => (
                            <div
                              key={`${log.level}-${idx}`}
                              className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5"
                            >
                              <div className="flex items-center gap-2 text-[10px] font-mono">
                                <span
                                  className={`rounded px-1.5 py-0.5 font-semibold uppercase ${
                                    log.level === "error"
                                      ? "bg-rose-100 text-rose-800"
                                      : log.level === "warn"
                                        ? "bg-amber-100 text-amber-800"
                                        : "bg-slate-200 text-slate-700"
                                  }`}
                                >
                                  {log.level}
                                </span>
                                {log.source && <span className="text-slate-600">{log.source}</span>}
                                {log.timestamp && (
                                  <span className="text-slate-400">{log.timestamp}</span>
                                )}
                              </div>
                              <p className="mt-1 font-mono text-xs text-slate-900 whitespace-pre-wrap break-words">
                                {log.message}
                              </p>
                              {log.stack && (
                                <pre className="mt-1.5 max-h-40 overflow-auto rounded bg-slate-950 p-2 font-mono text-[11px] text-rose-200 whitespace-pre-wrap break-words">
                                  {log.stack}
                                </pre>
                              )}
                            </div>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                )}

                {techTab === "scenario" && (
                  <div className="text-xs text-slate-700 whitespace-pre-line leading-relaxed">
                    {journey.scenario}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </aside>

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
