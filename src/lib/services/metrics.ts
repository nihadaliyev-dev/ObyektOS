import "server-only";
import type { ProjectStatus } from "@prisma/client";
import { getPortfolioFinanceInputs, getProjectFinanceInputs } from "@/lib/dal/analytics";
import { listProjects } from "@/lib/dal/projects";
import {
  aggregateFinancials,
  assessProjectHealth,
  computeProjectFinancials,
  projectProgressPct,
  serializeDecimals,
  type ProjectFinancials,
  type ProjectHealth,
  type Serialized,
} from "@/lib/engines/finance-engine";

export type FinancialsDTO = Serialized<ProjectFinancials>;

export interface ProjectSummaryDTO {
  id: string;
  name: string;
  code: string;
  clientName: string;
  address: string;
  status: ProjectStatus;
  foremanName: string | null;
  progressPct: number;
  health: ProjectHealth;
  financials: FinancialsDTO;
}

/** Projects in scope with live financials (finance roles only — the DAL enforces `finance:view`). */
export async function getPortfolio(params: { status?: ProjectStatus[]; search?: string } = {}) {
  const status = params.status ?? ["ACTIVE"];
  const [projects, inputs] = await Promise.all([listProjects({ status, search: params.search }), getPortfolioFinanceInputs({ status })]);
  const raw: ProjectFinancials[] = [];
  const summaries: ProjectSummaryDTO[] = projects.map((p) => {
    const input = inputs.get(p.id);
    const f = computeProjectFinancials(input ?? { estimateLines: [], expenseTotals: {}, ledgerTotals: {}, clientPaidTotal: null });
    raw.push(f);
    const progressPct = projectProgressPct(p.stages);
    return {
      id: p.id,
      name: p.name,
      code: p.code,
      clientName: p.clientName,
      address: p.address,
      status: p.status,
      foremanName: p.assignedForeman?.fullName ?? null,
      progressPct,
      health: assessProjectHealth(f, progressPct),
      financials: serializeDecimals(f),
    };
  });
  return { projects: summaries, totals: serializeDecimals(aggregateFinancials(raw)) };
}

export async function getProjectFinancials(projectId: string, progressPct: number) {
  const f = computeProjectFinancials(await getProjectFinanceInputs(projectId));
  return { financials: serializeDecimals(f), health: assessProjectHealth(f, progressPct) };
}
