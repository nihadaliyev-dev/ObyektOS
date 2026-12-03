/**
 * Pure model for the client-facing commercial proposal. The input type has no cost fields at all:
 * whatever the caller passes, only client prices can reach the document.
 */
import type { PackageType } from "@prisma/client";
import { PACKAGE_LABELS, formatDateAz } from "@/lib/labels";
import { add, formatAzn, formatNumber, formatQty, lineTotal, toDecimal, type Decimal, type DecimalLike } from "@/lib/money";
import { amountInWordsAz } from "./amount-in-words";

export interface ProposalInput {
  project: {
    code: string;
    name: string;
    address: string;
    clientName: string;
    clientPhone: string;
    areaSqm: DecimalLike;
    packageType: PackageType;
    startDate: Date | null;
    targetEndDate: Date | null;
  };
  organization: { name: string; voen: string | null; phone: string | null; address: string | null; bankDetails: string | null; proposalTerms: string | null };
  items: { name: string; unit: string; plannedQty: DecimalLike; unitClientPrice: DecimalLike; stage: { name: string; orderIndex: number } | null }[];
  preparedBy: string;
}

export interface ProposalLine {
  no: number;
  name: string;
  unit: string;
  qty: string;
  price: string;
  total: string;
}

export interface ProposalGroup {
  title: string;
  lines: ProposalLine[];
  subtotal: string;
}

export interface ProposalModel {
  number: string;
  date: string;
  validUntil: string;
  company: ProposalInput["organization"];
  client: { name: string; phone: string };
  object: { name: string; address: string; area: string; packageLabel: string; period: string | null };
  groups: ProposalGroup[];
  total: string;
  totalWords: string;
  lineCount: number;
  preparedBy: string;
  /** Notes / terms printed under the total: the organization's own text, or the defaults. */
  terms: string[];
}

export const PROPOSAL_VALIDITY_DAYS = 15;
export const MAX_PROPOSAL_TERMS = 12;

/** One term per non-empty line (leading bullets/dashes stripped); falls back to the standard terms. */
export function proposalTerms(custom: string | null, validUntil: string): string[] {
  const own = (custom ?? "")
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*[•\-*–]\s*/, "").trim())
    .filter(Boolean)
    .slice(0, MAX_PROPOSAL_TERMS);
  const validity = `Təklif ${validUntil} tarixinədək qüvvədədir.`;
  if (own.length > 0) return [...own, validity];
  return ["Qiymətlər Azərbaycan manatı (AZN) ilə göstərilib.", "İşlərin həcmi və ya materiallar dəyişdikdə smeta yenidən hesablanır.", validity];
}

const pad = (n: number) => String(n).padStart(2, "0");

export function buildProposal(input: ProposalInput, now: Date = new Date()): ProposalModel {
  // Stage order follows the project's stage list; lines without a stage go last.
  const byStage = new Map<string, { title: string; order: number; items: ProposalInput["items"] }>();
  for (const item of input.items) {
    const key = item.stage?.name ?? "";
    const entry = byStage.get(key) ?? { title: item.stage?.name ?? "Digər işlər", order: item.stage?.orderIndex ?? Number.MAX_SAFE_INTEGER, items: [] };
    entry.items.push(item);
    byStage.set(key, entry);
  }

  let no = 0;
  let grand: Decimal = toDecimal(0);
  const groups: ProposalGroup[] = [...byStage.values()]
    .sort((a, b) => a.order - b.order)
    .map((g) => {
      let subtotal: Decimal = toDecimal(0);
      const lines = g.items.map((item) => {
        const total = lineTotal(item.plannedQty, item.unitClientPrice);
        subtotal = add(subtotal, total);
        no += 1;
        return {
          no,
          name: item.name,
          unit: item.unit,
          qty: formatQty(item.plannedQty),
          price: formatNumber(item.unitClientPrice),
          total: formatNumber(total),
        };
      });
      grand = add(grand, subtotal);
      return { title: g.title, lines, subtotal: formatAzn(subtotal) };
    });

  const validUntil = new Date(now.getTime() + PROPOSAL_VALIDITY_DAYS * 24 * 60 * 60 * 1000);
  const { project } = input;
  const period = project.startDate || project.targetEndDate ? `${formatDateAz(project.startDate)} — ${formatDateAz(project.targetEndDate)}` : null;

  return {
    number: `${project.code}/${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`,
    date: formatDateAz(now),
    validUntil: formatDateAz(validUntil),
    company: input.organization,
    client: { name: project.clientName, phone: project.clientPhone },
    object: {
      name: project.name,
      address: project.address,
      area: `${formatQty(project.areaSqm)} m²`,
      packageLabel: PACKAGE_LABELS[project.packageType],
      period,
    },
    groups,
    total: formatAzn(grand),
    totalWords: amountInWordsAz(grand),
    lineCount: no,
    preparedBy: input.preparedBy,
    terms: proposalTerms(input.organization.proposalTerms, formatDateAz(validUntil)),
  };
}

/** "Ağ Şəhər — 128 m²" → "Teklif-OBY-2026-01.pdf"-style ASCII file name (safe for Content-Disposition). */
export function exportFileName(prefix: string, code: string, ext: string): string {
  const safe = code.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "obyekt";
  return `${prefix}-${safe}.${ext}`;
}
