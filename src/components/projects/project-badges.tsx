import type { ProjectStatus } from "@prisma/client";
import { AlertTriangle, CheckCircle2, TrendingDown } from "lucide-react";
import { Pill } from "@/components/shared/primitives";
import type { ProjectHealth } from "@/lib/engines/finance-engine";
import { HEALTH_LABELS, PROJECT_STATUS_LABELS } from "@/lib/labels";

/** Status colours always ship with an icon + label, never colour alone. */
export function HealthPill({ health }: { health: ProjectHealth }) {
  if (health === "LOSS")
    return (
      <Pill tone="danger">
        <TrendingDown className="size-3" /> {HEALTH_LABELS.LOSS}
      </Pill>
    );
  if (health === "AT_RISK")
    return (
      <Pill tone="warning">
        <AlertTriangle className="size-3" /> {HEALTH_LABELS.AT_RISK}
      </Pill>
    );
  return (
    <Pill tone="success">
      <CheckCircle2 className="size-3" /> {HEALTH_LABELS.HEALTHY}
    </Pill>
  );
}

const STATUS_TONE: Record<ProjectStatus, "info" | "neutral" | "success" | "warning" | "danger"> = {
  DRAFT: "neutral",
  ACTIVE: "info",
  PAUSED: "warning",
  COMPLETED: "success",
  CANCELLED: "danger",
};

export function ProjectStatusPill({ status }: { status: ProjectStatus }) {
  return <Pill tone={STATUS_TONE[status]}>{PROJECT_STATUS_LABELS[status]}</Pill>;
}
