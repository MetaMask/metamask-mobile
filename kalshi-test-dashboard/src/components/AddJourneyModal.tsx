"use client";

import { X } from "lucide-react";
import { useState } from "react";
import type { JourneyItem } from "@/lib/types";

interface AddJourneyModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (journey: JourneyItem) => void;
}

export function AddJourneyModal({ open, onClose, onCreated }: AddJourneyModalProps) {
  const [id, setId] = useState("");
  const [title, setTitle] = useState("");
  const [feature, setFeature] = useState("Kalshi");
  const [skill, setSkill] = useState("kalshi-kyc-visual-testing");
  const [category, setCategory] = useState("Happy paths");
  const [groupName, setGroupName] = useState("New Kalshi user");
  const [scenario, setScenario] = useState("");
  const [expected, setExpected] = useState("");
  const [promptTemplate, setPromptTemplate] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/journeys", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          id: id.trim(),
          title: title.trim(),
          feature: feature.trim(),
          ...(skill.trim() ? { skill: skill.trim() } : {}),
          category: category.trim(),
          groupName: groupName.trim(),
          scenario: scenario.trim(),
          expected: expected.trim(),
          ...(promptTemplate.trim() ? { promptTemplate: promptTemplate.trim() } : {}),
        }),
      });
      const data = (await res.json()) as { journey?: JourneyItem; error?: string };
      if (!res.ok || !data.journey) {
        setError(data.error ?? "Failed to create journey.");
        return;
      }
      onCreated(data.journey);
      setId("");
      setTitle("");
      setScenario("");
      setExpected("");
      setPromptTemplate("");
      onClose();
    } catch {
      setError("Network error while creating journey.");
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
        aria-label="Add visual test journey"
        className="relative z-10 flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Add Journey</h2>
            <p className="text-xs text-slate-500">
              Expand the visual test catalog (e.g. <span className="font-mono">UKYC-LNK-1</span> or{" "}
              <span className="font-mono">VBA-1</span>) without code edits.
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

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3.5">
            {error && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Journey ID</label>
                <input
                  type="text"
                  required
                  value={id}
                  onChange={(e) => setId(e.target.value)}
                  placeholder="UKYC-LNK-1"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Feature</label>
                <input
                  type="text"
                  required
                  value={feature}
                  onChange={(e) => setFeature(e.target.value)}
                  placeholder="Kalshi"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Skill (group name)
                </label>
                <input
                  type="text"
                  list="existing-skills"
                  value={skill}
                  onChange={(e) => setSkill(e.target.value)}
                  placeholder="kalshi-kyc-visual-testing"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                />
                <datalist id="existing-skills">
                  <option value="kalshi-kyc-visual-testing" />
                  <option value="kalshi-kyc-linking-visual-testing" />
                  <option value="kalshi-kyc-step-up-visual-testing" />
                </datalist>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Title</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Link existing Kalshi account"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                <input
                  type="text"
                  required
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder="Happy paths"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Group Name</label>
                <input
                  type="text"
                  required
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  placeholder="Existing Kalshi user"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Scenario Steps
                </label>
                <textarea
                  required
                  rows={4}
                  value={scenario}
                  onChange={(e) => setScenario(e.target.value)}
                  placeholder={"1. Open Predictions...\n2. Tap Continue..."}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Expected Result
                </label>
                <textarea
                  required
                  rows={3}
                  value={expected}
                  onChange={(e) => setExpected(e.target.value)}
                  placeholder="Account links cleanly and Predictions card shows ready state."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Agent Prompt Template (optional — auto-generated if blank)
                </label>
                <textarea
                  rows={2}
                  value={promptTemplate}
                  onChange={(e) => setPromptTemplate(e.target.value)}
                  placeholder="Run visual test journey UKYC-LNK-1 on iOS light mode and report the run JSON..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                />
              </div>
            </div>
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
              {submitting ? "Creating…" : "Create Journey"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
