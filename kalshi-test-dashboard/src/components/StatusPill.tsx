"use client";

import { AlertTriangle, CheckCircle2, CircleDashed, MinusCircle, XCircle } from "lucide-react";
import { formatShortDateTime } from "@/lib/format";
import type { DisplayStatus, StepStatus, TestRunBrief } from "@/lib/types";

const STATUS_CONFIG: Record<
  DisplayStatus | StepStatus,
  { label: string; bg: string; text: string; ring: string; dot: string }
> = {
  passed: {
    label: "Passed",
    bg: "bg-emerald-50",
    text: "text-emerald-700",
    ring: "ring-emerald-600/20",
    dot: "bg-emerald-500",
  },
  failed: {
    label: "Failed",
    bg: "bg-rose-50",
    text: "text-rose-700",
    ring: "ring-rose-600/20",
    dot: "bg-rose-500",
  },
  blocked: {
    label: "Blocked",
    bg: "bg-amber-50",
    text: "text-amber-800",
    ring: "ring-amber-600/25",
    dot: "bg-amber-500",
  },
  not_run: {
    label: "Not Run",
    bg: "bg-slate-100",
    text: "text-slate-600",
    ring: "ring-slate-500/20",
    dot: "bg-slate-300",
  },
  skipped: {
    label: "Skipped",
    bg: "bg-slate-100",
    text: "text-slate-600",
    ring: "ring-slate-500/20",
    dot: "bg-slate-400",
  },
};

export function StatusPill({
  status,
  size = "sm",
}: {
  status: DisplayStatus | StepStatus;
  size?: "xs" | "sm";
}) {
  const cfg = STATUS_CONFIG[status] ?? STATUS_CONFIG.not_run;
  const Icon =
    status === "passed"
      ? CheckCircle2
      : status === "failed"
        ? XCircle
        : status === "blocked"
          ? AlertTriangle
          : status === "skipped"
            ? MinusCircle
            : CircleDashed;

  const sizing =
    size === "xs"
      ? "px-2 py-0.5 text-[11px] gap-1"
      : "px-2.5 py-1 text-xs gap-1.5";

  return (
    <span
      className={`inline-flex items-center font-medium rounded-full ring-1 ring-inset whitespace-nowrap ${cfg.bg} ${cfg.text} ${cfg.ring} ${sizing}`}
    >
      <Icon className={size === "xs" ? "h-3 w-3" : "h-3.5 w-3.5"} />
      {cfg.label}
    </span>
  );
}

export function HistoryDots({ runs }: { runs: TestRunBrief[] }) {
  const ordered = [...runs].slice(0, 5).reverse();
  const placeholders = Math.max(0, 5 - ordered.length);

  return (
    <div className="inline-flex items-center gap-1.5" aria-label="Last 5 runs">
      {Array.from({ length: placeholders }).map((_, idx) => (
        <span
          key={`empty-${idx}`}
          title="No run"
          className="h-2.5 w-2.5 rounded-full bg-slate-200 ring-1 ring-slate-300/60"
        />
      ))}
      {ordered.map((run) => {
        const cfg = STATUS_CONFIG[run.status];
        return (
          <span
            key={run.id}
            title={`${cfg.label} · ${run.platform}/${run.theme} · ${formatShortDateTime(run.ranAt)}`}
            className={`h-2.5 w-2.5 rounded-full ${cfg.dot} ring-1 ring-black/10`}
          />
        );
      })}
    </div>
  );
}
