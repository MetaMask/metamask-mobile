"use client";

import { Code2, FileInput, Sparkles, X } from "lucide-react";
import { useEffect, useState } from "react";
import { buildSampleSkillRunPayload } from "@/lib/format";
import type { JourneyItem, RunStatus, TestRunDetail } from "@/lib/types";

interface RecordRunModalProps {
  open: boolean;
  journeys: JourneyItem[];
  defaultJourneyId?: string | null;
  onClose: () => void;
  onCreated: (runs: TestRunDetail[], notice?: string | null) => void;
}

export function RecordRunModal({
  open,
  journeys,
  defaultJourneyId,
  onClose,
  onCreated,
}: RecordRunModalProps) {
  const initialJourneyId = defaultJourneyId || journeys[0]?.id || "UKYC-NEW-1";
  const [mode, setMode] = useState<"json" | "form">("json");
  const [jsonText, setJsonText] = useState(() => buildSampleSkillRunPayload());

  const [journeyId, setJourneyId] = useState(initialJourneyId);
  const [status, setStatus] = useState<RunStatus>("passed");
  const [platform, setPlatform] = useState("ios");
  const [theme, setTheme] = useState("light");
  const [environment, setEnvironment] = useState("uat");
  const [buildRef, setBuildRef] = useState("");
  const [durationMs, setDurationMs] = useState("");
  const [summary, setSummary] = useState("");
  const [reportedBy, setReportedBy] = useState("");
  const [agentSessionUrl, setAgentSessionUrl] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const target = journeys.find((j) => j.id === defaultJourneyId) ?? journeys[0];
    const targetId = target?.id ?? "UKYC-NEW-1";
    const targetSkill = target?.skill ?? "kalshi-kyc-visual-testing";
    const skillStoryIds = journeys
      .filter((j) => (j.skill ?? "Unassigned") === targetSkill)
      .map((j) => j.id);
    setJourneyId(targetId);
    setJsonText(
      buildSampleSkillRunPayload(
        targetSkill,
        skillStoryIds.length > 0 ? skillStoryIds : [targetId],
      ),
    );
    setError(null);
  }, [open, defaultJourneyId, journeys]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    let payload: Record<string, unknown>;
    if (mode === "json") {
      try {
        const parsed: unknown = JSON.parse(jsonText);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          setError("JSON payload must be an object.");
          return;
        }
        payload = parsed as Record<string, unknown>;
      } catch (err) {
        setError(err instanceof Error ? `Invalid JSON: ${err.message}` : "Invalid JSON payload.");
        return;
      }
    } else {
      if (!summary.trim()) {
        setError("Summary is required.");
        return;
      }
      payload = {
        journeyId,
        status,
        summary: summary.trim(),
        platform,
        theme,
        environment,
        ...(buildRef.trim() ? { buildRef: buildRef.trim() } : {}),
        ...(durationMs.trim() ? { durationMs: Number(durationMs) } : {}),
        ...(reportedBy.trim() ? { reportedBy: reportedBy.trim() } : {}),
        ...(agentSessionUrl.trim() ? { agentSessionUrl: agentSessionUrl.trim() } : {}),
      };
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/runs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        run?: TestRunDetail;
        runs?: TestRunDetail[];
        notice?: string;
        error?: string;
      };
      const created = data.runs ?? (data.run ? [data.run] : []);
      if (!res.ok) {
        setError(data.error ?? "Failed to record test run.");
        return;
      }
      onCreated(created, data.notice ?? null);
      onClose();
    } catch {
      setError("Network error while recording test run.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]">
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Record or import test run"
        className="relative z-10 flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Record / Import Test Run</h2>
            <p className="text-xs text-slate-500">
              Submit directly to <code className="font-mono text-slate-700">POST /api/runs</code>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-6 py-2.5">
          <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setMode("json")}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 font-medium transition-colors ${
                mode === "json" ? "bg-slate-900 text-white" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Code2 className="h-3.5 w-3.5" />
              Paste JSON
            </button>
            <button
              type="button"
              onClick={() => setMode("form")}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 font-medium transition-colors ${
                mode === "form" ? "bg-slate-900 text-white" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <FileInput className="h-3.5 w-3.5" />
              Quick Form
            </button>
          </div>

          {mode === "json" && (
            <button
              type="button"
              onClick={() => {
                const target = journeys.find((j) => j.id === journeyId) ?? journeys[0];
                const skill = target?.skill ?? "kalshi-kyc-visual-testing";
                const ids = journeys
                  .filter((j) => (j.skill ?? "Unassigned") === skill)
                  .map((j) => j.id);
                setJsonText(buildSampleSkillRunPayload(skill, ids.length > 0 ? ids : [journeyId]));
              }}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              <Sparkles className="h-3.5 w-3.5 text-amber-500" />
              Reset Sample
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
            {error && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
                {error}
              </div>
            )}

            {mode === "json" ? (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Run Payload JSON
                </label>
                <textarea
                  value={jsonText}
                  onChange={(e) => setJsonText(e.target.value)}
                  rows={16}
                  spellCheck={false}
                  className="w-full rounded-xl border border-slate-300 bg-slate-950 p-3.5 font-mono text-xs text-slate-100 leading-relaxed focus:border-slate-500 focus:outline-none"
                />
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Journey</label>
                  <select
                    value={journeyId}
                    onChange={(e) => setJourneyId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                  >
                    {journeys.map((j) => (
                      <option key={j.id} value={j.id}>
                        {j.id} — {j.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as RunStatus)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                  >
                    <option value="passed">Passed</option>
                    <option value="failed">Failed</option>
                    <option value="blocked">Blocked</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Platform</label>
                  <select
                    value={platform}
                    onChange={(e) => setPlatform(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                  >
                    <option value="ios">iOS</option>
                    <option value="android">Android</option>
                    <option value="web">Web</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Theme</label>
                  <select
                    value={theme}
                    onChange={(e) => setTheme(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                  >
                    <option value="light">Light</option>
                    <option value="dark">Dark</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Environment
                  </label>
                  <input
                    type="text"
                    value={environment}
                    onChange={(e) => setEnvironment(e.target.value)}
                    placeholder="uat"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Build Ref (optional)
                  </label>
                  <input
                    type="text"
                    value={buildRef}
                    onChange={(e) => setBuildRef(e.target.value)}
                    placeholder="ios-uat-7.44.0"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Duration ms (optional)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={durationMs}
                    onChange={(e) => setDurationMs(e.target.value)}
                    placeholder="45000"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Summary</label>
                  <textarea
                    rows={3}
                    value={summary}
                    onChange={(e) => setSummary(e.target.value)}
                    placeholder="Concise 1-2 sentence outcome of this visual test run..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Reported By (optional)
                  </label>
                  <input
                    type="text"
                    value={reportedBy}
                    onChange={(e) => setReportedBy(e.target.value)}
                    placeholder="Defaults to signed-in viewer"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Agent Session URL (optional)
                  </label>
                  <input
                    type="url"
                    value={agentSessionUrl}
                    onChange={(e) => setAgentSessionUrl(e.target.value)}
                    placeholder="https://cursor.com/agents/..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 bg-slate-50 px-6 py-3.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {submitting ? "Saving…" : "Save Test Run"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
