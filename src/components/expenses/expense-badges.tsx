import { AlertTriangle, Mic, MessageSquareText, MonitorSmartphone, Camera, OctagonAlert } from "lucide-react";
import type { ExpenseSource, ExpenseStatus } from "@prisma/client";
import { Pill } from "@/components/shared/primitives";
import type { AnomalyReason } from "@/lib/engines/anomaly-engine";
import { ANOMALY_CODE_LABELS, EXPENSE_SOURCE_LABELS, EXPENSE_STATUS_LABELS } from "@/lib/labels";

export function ExpenseStatusPill({ status }: { status: ExpenseStatus }) {
  const tone = status === "APPROVED" ? "success" : status === "REJECTED" ? "neutral" : "warning";
  return <Pill tone={tone}>{EXPENSE_STATUS_LABELS[status]}</Pill>;
}

const SOURCE_ICONS = { WEB: MonitorSmartphone, TELEGRAM_PHOTO: Camera, TELEGRAM_VOICE: Mic, TELEGRAM_TEXT: MessageSquareText } as const;

export function SourceLabel({ source }: { source: ExpenseSource }) {
  const Icon = SOURCE_ICONS[source];
  return (
    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
      <Icon className="size-3.5" /> {EXPENSE_SOURCE_LABELS[source]}
    </span>
  );
}

export function AnomalyPills({ reasons, max = 3 }: { reasons: Pick<AnomalyReason, "code" | "severity">[]; max?: number }) {
  if (reasons.length === 0) return null;
  return (
    <span className="inline-flex flex-wrap gap-1">
      {reasons.slice(0, max).map((r) => (
        <Pill key={r.code} tone={r.severity === "CRITICAL" ? "danger" : "warning"}>
          {r.severity === "CRITICAL" ? <OctagonAlert className="size-3" /> : <AlertTriangle className="size-3" />}
          {ANOMALY_CODE_LABELS[r.code] ?? r.code}
        </Pill>
      ))}
    </span>
  );
}
