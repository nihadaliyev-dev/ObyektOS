"use client";

import type { StageStatus } from "@prisma/client";
import { Check } from "lucide-react";
import { useState } from "react";
import { updateStageProgressAction } from "@/actions/projects";
import { useAction } from "@/components/shared/form-dialog";
import { Bar, Pill } from "@/components/shared/primitives";
import { Button } from "@/components/ui/button";
import { STAGE_STATUS_LABELS } from "@/lib/labels";

export interface StageRow {
  id: string;
  name: string;
  progressPct: number;
  status: StageStatus;
}

const STATUS_TONE: Record<StageStatus, "neutral" | "info" | "success"> = {
  NOT_STARTED: "neutral",
  IN_PROGRESS: "info",
  COMPLETED: "success",
};

export function StageProgressList({ stages, editable }: { stages: StageRow[]; editable: boolean }) {
  return (
    <ol className="divide-y">
      {stages.map((s, i) => (
        <StageItem key={`${s.id}:${s.progressPct}`} stage={s} index={i + 1} editable={editable} />
      ))}
    </ol>
  );
}

function StageItem({ stage, index, editable }: { stage: StageRow; index: number; editable: boolean }) {
  const [value, setValue] = useState(stage.progressPct);
  const save = useAction(updateStageProgressAction);
  const changed = value !== stage.progressPct;

  return (
    <li className="grid gap-2 py-3 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_auto] sm:items-center sm:gap-4">
      <div className="flex items-center gap-2">
        <span className="tabular grid size-6 shrink-0 place-items-center rounded-full bg-muted text-xs font-medium text-muted-foreground">{index}</span>
        <span className="truncate text-sm font-medium">{stage.name}</span>
      </div>
      {editable ? (
        <div className="flex items-center gap-3">
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={value}
            onChange={(e) => setValue(Number(e.target.value))}
            aria-label={`${stage.name} — irəliləyiş`}
            className="h-1.5 w-full cursor-pointer accent-[var(--primary)]"
          />
          <span className="tabular w-10 text-right text-sm font-medium">{value}%</span>
        </div>
      ) : (
        <div className="flex items-center gap-3">
          <Bar value={stage.progressPct} />
          <span className="tabular w-10 text-right text-sm font-medium">{stage.progressPct}%</span>
        </div>
      )}
      <div className="flex items-center justify-end gap-2">
        {editable && changed ? (
          <>
            <Button size="sm" variant="ghost" onClick={() => setValue(stage.progressPct)} disabled={save.pending}>
              Ləğv
            </Button>
            <Button size="sm" onClick={() => save.run(stage.id, value)} disabled={save.pending}>
              <Check /> {save.pending ? "..." : "Saxla"}
            </Button>
          </>
        ) : (
          <Pill tone={STATUS_TONE[stage.status]}>{STAGE_STATUS_LABELS[stage.status]}</Pill>
        )}
      </div>
    </li>
  );
}
