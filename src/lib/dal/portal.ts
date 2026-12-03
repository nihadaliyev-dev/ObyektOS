import "server-only";
import type { PaymentMethod, ProjectStatus, StageStatus } from "@prisma/client";
import { projectProgressPct } from "@/lib/engines/finance-engine";
import { lineTotal, sub, sum, toMoneyString } from "@/lib/money";
import { prisma } from "@/lib/prisma";
import { keyFromFileUrl, parseStorageKey } from "@/lib/storage";

/**
 * Public, zero-login client portal (spec §8.3). There is no session here: the bearer token in the
 * URL is the only credential, so this module is deliberately narrow:
 *
 * - every query selects an explicit allow-list of client-safe columns (never `include`, never a
 *   whole row): no cost prices, expenses, worker ledger, margins, anomalies, notes or internal ids
 *   beyond what the page needs;
 * - money is aggregated here and returned as formatted strings, so no Decimal/estimate rows reach
 *   React props or the RSC payload;
 * - a disabled portal, an unknown token and a malformed token are indistinguishable (null → 404).
 */

/** Tokens are base64url (24 random bytes) or legacy cuids; anything else is rejected without a query. */
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{20,64}$/;

export interface PortalPhoto {
  /** Same-origin token-scoped URL for stored files, or the original external URL. */
  src: string;
}

export interface PortalLog {
  id: string;
  date: string; // ISO
  stageName: string | null;
  summary: string;
  photos: PortalPhoto[];
}

export interface PortalView {
  organization: { name: string; phone: string | null; address: string | null; logoSrc: string | null };
  project: { name: string; address: string; status: ProjectStatus; areaSqm: string; startDate: string | null; targetEndDate: string | null; clientName: string };
  progressPct: number;
  stages: { name: string; progressPct: number; status: StageStatus }[];
  logs: PortalLog[];
  finance: {
    contractValue: string;
    paidTotal: string;
    remaining: string;
    payments: { date: string; amount: string; method: PaymentMethod }[];
  };
}

interface PortalProject {
  id: string;
  organizationId: string;
}

async function findPortalProject(token: string): Promise<PortalProject | null> {
  if (!TOKEN_PATTERN.test(token)) return null;
  return prisma.project.findFirst({
    where: { clientPortalToken: token, clientPortalEnabled: true },
    select: { id: true, organizationId: true },
  });
}

/**
 * Stored files are exposed under opaque, token-scoped URLs (log id + photo index, or "logo") so the
 * page never reveals storage keys (which embed internal organization / project ids). External
 * https URLs (e.g. demo images) are passed through; anything else is dropped.
 */
function portalSrc(token: string, storedUrl: string, storedPath: string): string | null {
  if (keyFromFileUrl(storedUrl)) return `/api/portal/${encodeURIComponent(token)}/${storedPath}`;
  return /^https:\/\//.test(storedUrl) ? storedUrl : null;
}

const photoList = (value: unknown): string[] => (Array.isArray(value) ? value.filter((u): u is string => typeof u === "string") : []);

export async function getPortalView(token: string): Promise<PortalView | null> {
  const found = await findPortalProject(token);
  if (!found) return null;

  const [project, stages, estimate, payments, logs] = await Promise.all([
    prisma.project.findUniqueOrThrow({
      where: { id: found.id },
      select: {
        name: true,
        address: true,
        status: true,
        areaSqm: true,
        startDate: true,
        targetEndDate: true,
        clientName: true,
        organization: { select: { name: true, phone: true, address: true, logoUrl: true } },
      },
    }),
    prisma.projectStage.findMany({ where: { projectId: found.id }, orderBy: { orderIndex: "asc" }, select: { name: true, progressPct: true, status: true } }),
    // Client prices only — the contract value is what the client signed (no cost columns selected).
    prisma.estimateItem.findMany({ where: { projectId: found.id }, select: { plannedQty: true, unitClientPrice: true } }),
    prisma.clientPayment.findMany({ where: { projectId: found.id }, orderBy: { paidAt: "desc" }, select: { amount: true, paidAt: true, paymentMethod: true } }),
    prisma.dailySiteLog.findMany({
      where: { projectId: found.id, visibleToClient: true },
      orderBy: [{ logDate: "desc" }, { createdAt: "desc" }],
      take: 200,
      select: { id: true, logDate: true, summary: true, photoUrls: true, stage: { select: { name: true } } },
    }),
  ]);

  const contractValue = sum(estimate, (l) => lineTotal(l.plannedQty, l.unitClientPrice));
  const paidTotal = sum(payments, (p) => p.amount);
  const remaining = sub(contractValue, paidTotal);
  const logo = project.organization.logoUrl;

  return {
    organization: {
      name: project.organization.name,
      phone: project.organization.phone,
      address: project.organization.address,
      logoSrc: logo ? portalSrc(token, logo, "logo") : null,
    },
    project: {
      name: project.name,
      address: project.address,
      status: project.status,
      areaSqm: project.areaSqm.toString(),
      startDate: project.startDate?.toISOString() ?? null,
      targetEndDate: project.targetEndDate?.toISOString() ?? null,
      clientName: project.clientName,
    },
    progressPct: projectProgressPct(stages),
    stages,
    logs: logs.map((l) => ({
      id: l.id,
      date: l.logDate.toISOString(),
      stageName: l.stage?.name ?? null,
      summary: l.summary,
      photos: photoList(l.photoUrls)
        .map((u, i) => portalSrc(token, u, `photos/${l.id}/${i}`))
        .filter((src): src is string => src !== null)
        .map((src) => ({ src })),
    })),
    finance: {
      contractValue: toMoneyString(contractValue),
      paidTotal: toMoneyString(paidTotal),
      remaining: toMoneyString(remaining.isNegative() ? 0 : remaining),
      payments: payments.map((p) => ({ date: p.paidAt.toISOString(), amount: toMoneyString(p.amount), method: p.paymentMethod })),
    },
  };
}

/** Storage key of photo #index of a PUBLISHED site log of the token's project, or null. */
export async function resolvePortalPhoto(token: string, logId: string, index: number): Promise<string | null> {
  if (!/^[a-z0-9]{20,40}$/.test(logId) || !Number.isInteger(index) || index < 0 || index > 50) return null;
  const found = await findPortalProject(token);
  if (!found) return null;
  const log = await prisma.dailySiteLog.findFirst({ where: { id: logId, projectId: found.id, visibleToClient: true }, select: { photoUrls: true } });
  const url = log ? photoList(log.photoUrls)[index] : undefined;
  const key = url ? keyFromFileUrl(url) : null;
  const parsed = key ? parseStorageKey(key) : null;
  // Defence in depth: only this project's site-log folder, never receipts or another tenant's key.
  return parsed && parsed.organizationId === found.organizationId && parsed.projectId === found.id && parsed.folder === "site-logs" ? key : null;
}

/** Storage key of the organization's current logo, or null. */
export async function resolvePortalLogo(token: string): Promise<string | null> {
  const found = await findPortalProject(token);
  if (!found) return null;
  const org = await prisma.organization.findUnique({ where: { id: found.organizationId }, select: { logoUrl: true } });
  const key = org?.logoUrl ? keyFromFileUrl(org.logoUrl) : null;
  const parsed = key ? parseStorageKey(key) : null;
  return parsed && parsed.organizationId === found.organizationId && parsed.folder === "branding" ? key : null;
}
