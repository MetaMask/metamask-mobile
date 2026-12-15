"use client";

import { Check, Copy, X } from "lucide-react";
import { useState } from "react";
import { buildSampleSkillRunPayload } from "@/lib/format";

interface PayloadReferenceModalProps {
  open: boolean;
  onClose: () => void;
}

const EXAMPLE_JSON = buildSampleSkillRunPayload("kalshi-kyc-linking-visual-testing", [
  "UKYC-LNK-7",
  "UKYC-LNK-5",
]);

export function PayloadReferenceModal({ open, onClose }: PayloadReferenceModalProps) {
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(EXAMPLE_JSON);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]">
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Agent payload reference"
        className="relative z-10 flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Agent Payload Reference</h2>
            <p className="text-xs text-slate-500">
              Skill-run batch contract accepted by{" "}
              <code className="font-mono font-semibold text-slate-800">POST /api/runs</code> (single-journey payloads also supported)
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

        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-5">
          <div className="rounded-xl border border-slate-200 overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-3.5 py-2">Field</th>
                  <th className="px-3.5 py-2">Type</th>
                  <th className="px-3.5 py-2">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                <tr>
                  <td className="px-3.5 py-2 font-mono font-semibold">skill</td>
                  <td className="px-3.5 py-2 font-mono">string</td>
                  <td className="px-3.5 py-2">Skill name, e.g. kalshi-kyc-linking-visual-testing</td>
                </tr>
                <tr>
                  <td className="px-3.5 py-2 font-mono font-semibold">runId</td>
                  <td className="px-3.5 py-2 font-mono">string</td>
                  <td className="px-3.5 py-2">Unique ID shared by every story row in this skill run</td>
                </tr>
                <tr>
                  <td className="px-3.5 py-2 font-mono font-semibold">createdAt</td>
                  <td className="px-3.5 py-2 font-mono">ISO-8601</td>
                  <td className="px-3.5 py-2">Timestamp applied to each story run (defaults to now)</td>
                </tr>
                <tr>
                  <td className="px-3.5 py-2 font-mono font-semibold">stories[]</td>
                  <td className="px-3.5 py-2 font-mono">StoryRun[] (req)</td>
                  <td className="px-3.5 py-2">
                    Each item has journeyId, status (passed|failed|blocked|not-run), summary, steps[], network[], logs[], screenshots[]
                  </td>
                </tr>
                <tr>
                  <td className="px-3.5 py-2 font-mono">unreached stories</td>
                  <td className="px-3.5 py-2 font-mono">blocked / omitted</td>
                  <td className="px-3.5 py-2">
                    Mark as blocked with a reason in summary, or omit / use not-run to leave unchanged
                  </td>
                </tr>
                <tr>
                  <td className="px-3.5 py-2 font-mono">platform / theme / environment</td>
                  <td className="px-3.5 py-2 font-mono">string</td>
                  <td className="px-3.5 py-2">Optional top-level or per-story defaults: ios, light, uat</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Example Skill-Run Payload
              </span>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy JSON
                  </>
                )}
              </button>
            </div>
            <pre className="max-h-72 overflow-auto rounded-xl bg-slate-950 p-4 font-mono text-xs text-slate-100 leading-relaxed">
              {EXAMPLE_JSON}
            </pre>
          </div>
        </div>

        <div className="flex items-center justify-end border-t border-slate-200 bg-slate-50 px-6 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
