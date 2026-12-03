/**
 * Internal project workbook (.xlsx) for accountants: summary, estimate, actual expenses,
 * plan-vs-fact, client payments and worker ledger. All arithmetic is done with Decimal; cells get
 * numbers (rounded to 2 dp, exact in IEEE doubles at these magnitudes) so Excel can keep calculating.
 * Totals rows are real SUM formulas with their computed result cached for viewers that don't recalc.
 */
import type { CostCategory, ExpenseSource, ExpenseStatus, PaymentMethod, WorkerLedgerType } from "@prisma/client";
import ExcelJS from "exceljs";
import { computeProjectFinancials } from "@/lib/engines/finance-engine";
import { CATEGORY_LABELS, EXPENSE_SOURCE_LABELS, EXPENSE_STATUS_LABELS, LEDGER_TYPE_LABELS, PAYMENT_METHOD_LABELS } from "@/lib/labels";
import { add, lineTotal, percentOf, sub, sum, toDecimal, type Decimal, type DecimalLike } from "@/lib/money";

export interface WorkbookInput {
  project: { code: string; name: string; address: string; clientName: string; areaSqm: DecimalLike; organization: { name: string } };
  estimate: {
    id: string;
    name: string;
    category: CostCategory;
    unit: string;
    plannedQty: DecimalLike;
    unitCostPrice: DecimalLike;
    unitClientPrice: DecimalLike;
    stage: { name: string } | null;
  }[];
  expenses: {
    expenseDate: Date;
    itemName: string;
    category: CostCategory;
    quantity: DecimalLike;
    unit: string;
    unitPrice: DecimalLike;
    totalAmount: DecimalLike;
    vendorName: string | null;
    source: ExpenseSource;
    status: ExpenseStatus;
    isAnomaly: boolean;
    anomalySeverity: string | null;
    rejectionReason: string | null;
    estimateItemId: string | null;
    submittedBy: { fullName: string };
    approvedBy: { fullName: string } | null;
  }[];
  payments: { paidAt: Date; amount: DecimalLike; paymentMethod: PaymentMethod; referenceNo: string | null; note: string | null }[];
  ledger: { entryDate: Date; type: WorkerLedgerType; amount: DecimalLike; description: string; worker: { fullName: string; specialty: string } }[];
  exportedBy: string;
}

const MONEY = '#,##0.00 "₼"';
const QTY = "#,##0.###";
const PCT = "0.0%";
const DATE = "dd.mm.yyyy";
const BRAND = "FF1D4ED8";

const num = (v: DecimalLike) => toDecimal(v).toDecimalPlaces(3).toNumber();
const money = (v: DecimalLike) => toDecimal(v).toDecimalPlaces(2).toNumber();
/** Percent as an Excel fraction (0.273 → "27.3%"); null when the base is zero. */
const frac = (p: Decimal | null) => (p ? p.dividedBy(100).toDecimalPlaces(4).toNumber() : null);

interface Column {
  header: string;
  key: string;
  width: number;
  numFmt?: string;
}

function addTable(wb: ExcelJS.Workbook, name: string, columns: Column[], rows: Record<string, unknown>[]) {
  const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = columns.map((c) => ({ header: c.header, key: c.key, width: c.width, style: c.numFmt ? { numFmt: c.numFmt } : {} }));
  const head = ws.getRow(1);
  head.font = { bold: true, color: { argb: "FFFFFFFF" } };
  head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: BRAND } };
  head.alignment = { vertical: "middle", wrapText: true };
  head.height = 30;
  for (const r of rows) ws.addRow(r);
  if (rows.length > 0) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: rows.length + 1, column: columns.length } };
  return ws;
}

/** Appends a bold totals row with SUM formulas (and cached results) for the given column keys. */
function addTotals(ws: ExcelJS.Worksheet, label: string, labelKey: string, totals: Record<string, Decimal>) {
  const first = 2;
  const last = ws.rowCount;
  const row = ws.addRow({ [labelKey]: label });
  for (const [key, result] of Object.entries(totals)) {
    const col = ws.getColumn(key);
    const letter = col.letter;
    row.getCell(key).value = last >= first ? { formula: `SUM(${letter}${first}:${letter}${last})`, result: money(result) } : 0;
  }
  row.font = { bold: true };
  row.border = { top: { style: "thin" } };
}

export function buildProjectWorkbook(data: WorkbookInput, now: Date = new Date()): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  wb.creator = "ObyektOS";
  wb.company = data.project.organization.name;
  wb.created = now;
  wb.title = `${data.project.code} — ${data.project.name}`;

  /* ---------- Plan vs fact per estimate line ---------- */
  const approved = data.expenses.filter((e) => e.status === "APPROVED");
  const factByLine = new Map<string, { qty: Decimal; amount: Decimal }>();
  for (const e of approved) {
    if (!e.estimateItemId) continue;
    const cur = factByLine.get(e.estimateItemId) ?? { qty: toDecimal(0), amount: toDecimal(0) };
    factByLine.set(e.estimateItemId, { qty: add(cur.qty, e.quantity), amount: add(cur.amount, e.totalAmount) });
  }
  const unlinked = sum(
    approved.filter((e) => !e.estimateItemId),
    (e) => e.totalAmount,
  );

  /* ---------- Summary (same formulas as the dashboard, via the finance engine) ---------- */
  const byStatus = (s: ExpenseStatus) => sum(data.expenses.filter((e) => e.status === s), (e) => e.totalAmount);
  const byType = (t: WorkerLedgerType) => sum(data.ledger.filter((l) => l.type === t), (l) => l.amount);
  const f = computeProjectFinancials({
    estimateLines: data.estimate,
    expenseTotals: { APPROVED: byStatus("APPROVED"), PENDING_APPROVAL: byStatus("PENDING_APPROVAL"), REJECTED: byStatus("REJECTED") },
    ledgerTotals: { ADVANCE: byType("ADVANCE"), WORK_COMPLETED: byType("WORK_COMPLETED"), PAYOUT: byType("PAYOUT"), DEDUCTION: byType("DEDUCTION") },
    clientPaidTotal: sum(data.payments, (p) => p.amount),
  });

  const summary = wb.addWorksheet("Xülasə");
  summary.columns = [
    { key: "label", width: 34 },
    { key: "value", width: 22 },
  ];
  const title = summary.addRow([`${data.project.name}`]);
  title.font = { bold: true, size: 14, color: { argb: BRAND } };
  summary.addRow([`${data.project.code} · ${data.project.address}`]);
  summary.addRow([`Müştəri: ${data.project.clientName} · Sahə: ${num(data.project.areaSqm)} m²`]);
  summary.addRow([`${data.project.organization.name} · ixrac: ${data.exportedBy}`]);
  summary.addRow([]);
  const lines: [string, number | null, string][] = [
    ["Müqavilə dəyəri (smeta, müştəri qiyməti)", money(f.contractValue), MONEY],
    ["Plan maya dəyəri", money(f.plannedInternalCost), MONEY],
    ["Plan mənfəət", money(f.projectedGrossProfit), MONEY],
    ["Plan marja", frac(f.projectedMarginPct), PCT],
    ["Təsdiqlənmiş xərclər", money(f.approvedExpenses), MONEY],
    ["Usta kassası (avans + ödəniş)", money(f.workerCashOut), MONEY],
    ["Faktiki xərc", money(f.actualApprovedCost), MONEY],
    ["Təsdiq gözləyən xərclər", money(f.pendingCost), MONEY],
    ["Büdcə istifadəsi", frac(f.budgetUsedPct), PCT],
    ["Canlı gözlənilən mənfəət", money(f.liveEstimatedProfit), MONEY],
    ["Canlı marja", frac(f.liveMarginPct), PCT],
    ["Müştəri ödənişləri", money(f.clientPaidTotal), MONEY],
    ["Müştəri borcu", money(f.clientReceivable), MONEY],
    ["Pul axını (ödənişlər − faktiki xərc)", money(f.projectCashflow), MONEY],
  ];
  for (const [label, value, fmt] of lines) {
    const row = summary.addRow([label, value ?? "—"]);
    row.getCell(2).numFmt = fmt;
    row.getCell(2).alignment = { horizontal: "right" };
  }

  /* ---------- Smeta ---------- */
  const est = data.estimate.map((i) => {
    const cost = lineTotal(i.plannedQty, i.unitCostPrice);
    const client = lineTotal(i.plannedQty, i.unitClientPrice);
    const margin = sub(client, cost);
    return { i, cost, client, margin };
  });
  const smeta = addTable(
    wb,
    "Smeta",
    [
      { header: "Mərhələ", key: "stage", width: 18 },
      { header: "İş / material", key: "name", width: 40 },
      { header: "Kateqoriya", key: "category", width: 13 },
      { header: "Vahid", key: "unit", width: 9 },
      { header: "Plan miqdar", key: "qty", width: 12, numFmt: QTY },
      { header: "Maya qiyməti", key: "cost", width: 13, numFmt: MONEY },
      { header: "Müştəri qiyməti", key: "price", width: 14, numFmt: MONEY },
      { header: "Cəmi maya", key: "costTotal", width: 15, numFmt: MONEY },
      { header: "Cəmi müştəri", key: "clientTotal", width: 15, numFmt: MONEY },
      { header: "Marja, ₼", key: "margin", width: 14, numFmt: MONEY },
      { header: "Marja, %", key: "marginPct", width: 10, numFmt: PCT },
    ],
    est.map(({ i, cost, client, margin }) => ({
      stage: i.stage?.name ?? "—",
      name: i.name,
      category: CATEGORY_LABELS[i.category],
      unit: i.unit,
      qty: num(i.plannedQty),
      cost: money(i.unitCostPrice),
      price: money(i.unitClientPrice),
      costTotal: money(cost),
      clientTotal: money(client),
      margin: money(margin),
      marginPct: frac(percentOf(margin, client)),
    })),
  );
  addTotals(smeta, "Cəmi", "name", {
    costTotal: sum(est, (r) => r.cost),
    clientTotal: sum(est, (r) => r.client),
    margin: sum(est, (r) => r.margin),
  });

  /* ---------- Actual expenses ---------- */
  const expenses = addTable(
    wb,
    "Faktiki xərclər",
    [
      { header: "Tarix", key: "date", width: 11, numFmt: DATE },
      { header: "Xərc", key: "name", width: 36 },
      { header: "Kateqoriya", key: "category", width: 13 },
      { header: "Miqdar", key: "qty", width: 10, numFmt: QTY },
      { header: "Vahid", key: "unit", width: 9 },
      { header: "Qiymət", key: "price", width: 12, numFmt: MONEY },
      { header: "Məbləğ", key: "total", width: 13, numFmt: MONEY },
      { header: "Satıcı", key: "vendor", width: 24 },
      { header: "Mənbə", key: "source", width: 16 },
      { header: "Status", key: "status", width: 13 },
      { header: "Anomaliya", key: "anomaly", width: 11 },
      { header: "Göndərən", key: "submittedBy", width: 18 },
      { header: "Təsdiqləyən", key: "approvedBy", width: 18 },
      { header: "Rədd səbəbi", key: "rejection", width: 28 },
    ],
    data.expenses.map((e) => ({
      date: e.expenseDate,
      name: e.itemName,
      category: CATEGORY_LABELS[e.category],
      qty: num(e.quantity),
      unit: e.unit,
      price: money(e.unitPrice),
      total: money(e.totalAmount),
      vendor: e.vendorName ?? "",
      source: EXPENSE_SOURCE_LABELS[e.source],
      status: EXPENSE_STATUS_LABELS[e.status],
      anomaly: e.isAnomaly ? (e.anomalySeverity === "CRITICAL" ? "Kritik" : "Xəbərdarlıq") : "",
      submittedBy: e.submittedBy.fullName,
      approvedBy: e.approvedBy?.fullName ?? "",
      rejection: e.rejectionReason ?? "",
    })),
  );
  if (data.expenses.length > 0) {
    const last = expenses.rowCount;
    const approvedLabel = EXPENSE_STATUS_LABELS.APPROVED;
    const row = expenses.addRow({ name: "Təsdiqlənmiş cəmi" });
    row.getCell("total").value = { formula: `SUMIF(J2:J${last},"${approvedLabel}",G2:G${last})`, result: money(byStatus("APPROVED")) };
    row.font = { bold: true };
    row.border = { top: { style: "thin" } };
  }

  /* ---------- Plan vs fact ---------- */
  const pf = est.map(({ i, cost }) => {
    const fact = factByLine.get(i.id) ?? { qty: toDecimal(0), amount: toDecimal(0) };
    return { i, cost, fact, diff: sub(cost, fact.amount) };
  });
  const planFact = addTable(
    wb,
    "Plan-Fakt",
    [
      { header: "Mərhələ", key: "stage", width: 18 },
      { header: "İş / material", key: "name", width: 40 },
      { header: "Vahid", key: "unit", width: 9 },
      { header: "Plan miqdar", key: "planQty", width: 12, numFmt: QTY },
      { header: "Fakt miqdar", key: "factQty", width: 12, numFmt: QTY },
      { header: "Plan maya", key: "planCost", width: 14, numFmt: MONEY },
      { header: "Fakt xərc", key: "factCost", width: 14, numFmt: MONEY },
      { header: "Qalıq (+) / aşım (−)", key: "diff", width: 17, numFmt: MONEY },
      { header: "İstifadə, %", key: "used", width: 11, numFmt: PCT },
    ],
    [
      ...pf.map(({ i, cost, fact, diff }) => ({
        stage: i.stage?.name ?? "—",
        name: i.name,
        unit: i.unit,
        planQty: num(i.plannedQty),
        factQty: num(fact.qty),
        planCost: money(cost),
        factCost: money(fact.amount),
        diff: money(diff),
        used: frac(percentOf(fact.amount, cost)),
      })),
      { stage: "—", name: "Smetaya bağlanmamış təsdiqlənmiş xərclər", planCost: 0, factCost: money(unlinked), diff: money(unlinked.negated()) },
      { stage: "—", name: "Usta kassası (avans + ödəniş)", planCost: 0, factCost: money(f.workerCashOut), diff: money(f.workerCashOut.negated()) },
    ],
  );
  // Over-budget lines in red.
  planFact.eachRow((row, n) => {
    if (n === 1) return;
    const diff = row.getCell("diff").value;
    if (typeof diff === "number" && diff < 0) row.getCell("diff").font = { color: { argb: "FFDC2626" }, bold: true };
  });
  const planTotal = sum(pf, (r) => r.cost);
  const factTotal = add(sum(pf, (r) => r.fact.amount), unlinked, f.workerCashOut);
  addTotals(planFact, "Cəmi", "name", { planCost: planTotal, factCost: factTotal, diff: sub(planTotal, factTotal) });

  /* ---------- Client payments ---------- */
  const payments = addTable(
    wb,
    "Ödənişlər",
    [
      { header: "Tarix", key: "date", width: 11, numFmt: DATE },
      { header: "Məbləğ", key: "amount", width: 14, numFmt: MONEY },
      { header: "Üsul", key: "method", width: 16 },
      { header: "Sənəd №", key: "ref", width: 18 },
      { header: "Qeyd", key: "note", width: 36 },
    ],
    data.payments.map((p) => ({ date: p.paidAt, amount: money(p.amount), method: PAYMENT_METHOD_LABELS[p.paymentMethod], ref: p.referenceNo ?? "", note: p.note ?? "" })),
  );
  addTotals(payments, "Cəmi", "method", { amount: sum(data.payments, (p) => p.amount) });

  /* ---------- Worker ledger ---------- */
  addTable(
    wb,
    "Usta kassası",
    [
      { header: "Tarix", key: "date", width: 11, numFmt: DATE },
      { header: "Usta", key: "worker", width: 24 },
      { header: "İxtisas", key: "specialty", width: 16 },
      { header: "Növ", key: "type", width: 13 },
      { header: "Məbləğ", key: "amount", width: 13, numFmt: MONEY },
      { header: "Təsvir", key: "description", width: 40 },
    ],
    data.ledger.map((l) => ({
      date: l.entryDate,
      worker: l.worker.fullName,
      specialty: l.worker.specialty,
      type: LEDGER_TYPE_LABELS[l.type],
      amount: money(l.amount),
      description: l.description,
    })),
  );

  return wb;
}
