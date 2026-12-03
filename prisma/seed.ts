/**
 * Idempotent demo seed: `npx prisma db seed`
 *
 * Re-running wipes and recreates ONLY the demo organization (identified by the owner e-mail),
 * leaving any other tenants untouched. Randomness is deterministic (fixed PRNG seed), so every run
 * produces the same numbers; only dates are relative to "now" so the demo always looks fresh.
 */
import { randomBytes } from "node:crypto";
import { PrismaClient, type Prisma, type StageStatus } from "@prisma/client";
import bcrypt from "bcryptjs";
import { Decimal, formatQty, lineTotal, mul, roundMoney, toDecimal, toMoneyString, toQtyString } from "../src/lib/money";
import { CATALOG, PROJECTS, SITE_PHOTOS, STAGE_NAMES, WORKERS, type StageName } from "./seed-data";
import { buildEstimateLines } from "./seed-estimates";
import { buildProjectExpenses, createSeedRandom, type EstimateRow } from "./seed-expenses";

const prisma = new PrismaClient();

const OWNER_EMAIL = "owner@obyektos.az";
const DEMO_PASSWORD = "Demo1234!";

const DAY_MS = 24 * 60 * 60 * 1000;
const now = new Date();
const daysAgo = (d: number) => new Date(now.getTime() - d * DAY_MS);

const random = createSeedRandom(20260601);

const LABOR_WORKER_BY_CATALOG: Record<string, string> = {
  painting: "painter",
  tiling: "tiler",
  electricWork: "electrician",
  plumbingWork: "plumber",
  demolition: "crew",
  plastering: "crew",
};

function stageStatus(progress: number): StageStatus {
  if (progress >= 100) return "COMPLETED";
  if (progress > 0) return "IN_PROGRESS";
  return "NOT_STARTED";
}

async function wipeDemoOrganization(): Promise<void> {
  const owner = await prisma.user.findUnique({ where: { email: OWNER_EMAIL }, select: { organizationId: true } });
  if (!owner) return;
  const organizationId = owner.organizationId;
  // Expense and DailySiteLog reference User without cascade — remove them before the org cascade.
  await prisma.$transaction([
    prisma.expense.deleteMany({ where: { organizationId } }),
    prisma.dailySiteLog.deleteMany({ where: { project: { organizationId } } }),
    prisma.auditLog.deleteMany({ where: { organizationId } }),
    prisma.organization.delete({ where: { id: organizationId } }),
  ]);
  console.log("  ↺ Mövcud demo təşkilatı silindi.");
}

async function main(): Promise<void> {
  console.log("ObyektOS demo seed başlayır...");
  await wipeDemoOrganization();

  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 12);

  const org = await prisma.organization.create({
    data: {
      name: "Bakı Təmir & Dizayn MMC",
      voen: "1405829101",
      phone: "+994 12 555 41 20",
      address: "Bakı ş., Xətai r., Ağ Şəhər bulvarı 12",
      bankDetails: "Kapital Bank ASC · H/h: AZ21AIIB38060019441234567890 · Bank kodu: 200004 · SWIFT: AIIBAZ2X",
      priceAnomalyPct: "10.00",
      qtyAnomalyPct: "10.00",
      unbudgetedLimitAzn: "200.00",
      plan: "BUSINESS",
    },
  });
  const organizationId = org.id;

  const [owner, foreman] = await Promise.all([
    prisma.user.create({
      data: { organizationId, email: OWNER_EMAIL, passwordHash, fullName: "Rəşad Məmmədov", phone: "+994 50 200 11 22", role: "OWNER" },
    }),
    prisma.user.create({
      data: { organizationId, email: "prorab@obyektos.az", passwordHash, fullName: "Elçin Həsənov", phone: "+994 55 300 44 55", role: "FOREMAN" },
    }),
    prisma.user.create({
      data: { organizationId, email: "muhasib@obyektos.az", passwordHash, fullName: "Aygün Əliyeva", phone: "+994 70 400 66 77", role: "ACCOUNTANT" },
    }),
  ]);

  // Catalog
  const catalogIdByKey = new Map<string, string>();
  for (const c of CATALOG) {
    const created = await prisma.catalogItem.create({
      data: {
        organizationId,
        name: c.name,
        category: c.category,
        unit: c.unit,
        defaultCostPrice: c.cost,
        defaultClientPrice: c.client,
        defaultStageName: c.stage,
        qtyPerSqmEconomy: c.perSqm[0],
        qtyPerSqmStandard: c.perSqm[1],
        qtyPerSqmPremium: c.perSqm[2],
      },
    });
    catalogIdByKey.set(c.key, created.id);
  }

  // Workers
  const workerIdByKey = new Map<string, string>();
  for (const w of WORKERS) {
    const created = await prisma.worker.create({
      data: { organizationId, fullName: w.fullName, specialty: w.specialty, phone: w.phone, dailyRate: w.dailyRate },
    });
    workerIdByKey.set(w.key, created.id);
  }

  let photoCursor = 0;
  const nextPhotos = (n: number) => Array.from({ length: n }, () => SITE_PHOTOS[photoCursor++ % SITE_PHOTOS.length] as string);

  for (const [projectIndex, p] of PROJECTS.entries()) {
    const project = await prisma.project.create({
      data: {
        organizationId,
        name: p.name,
        code: p.code,
        // Portal links are bearer secrets: 24 random bytes, like regeneratePortalToken (not the guessable cuid default).
        clientPortalToken: randomBytes(24).toString("base64url"),
        address: p.address,
        clientName: p.clientName,
        clientPhone: p.clientPhone,
        areaSqm: p.areaSqm,
        packageType: p.packageType,
        status: "ACTIVE",
        startDate: daysAgo(p.startDaysAgo),
        targetEndDate: daysAgo(p.startDaysAgo - p.durationDays),
        assignedForemanId: foreman.id,
        notes: p.notes,
      },
    });

    // Stages
    const stageIdByName = new Map<StageName, string>();
    for (const [orderIndex, name] of STAGE_NAMES.entries()) {
      const progressPct = p.stageProgress[orderIndex] ?? 0;
      const stage = await prisma.projectStage.create({
        data: { projectId: project.id, name, orderIndex, progressPct, status: stageStatus(progressPct) },
      });
      stageIdByName.set(name, stage.id);
    }

    // Estimate
    const lines = buildEstimateLines(p);
    const estimateRows: EstimateRow[] = [];
    for (const line of lines) {
      const created = await prisma.estimateItem.create({
        data: {
          projectId: project.id,
          stageId: stageIdByName.get(line.stage) ?? null,
          catalogItemId: line.catalogKey ? (catalogIdByKey.get(line.catalogKey) ?? null) : null,
          name: line.name,
          category: line.category,
          unit: line.unit,
          plannedQty: toQtyString(line.plannedQty),
          unitCostPrice: toMoneyString(line.unitCostPrice),
          unitClientPrice: toMoneyString(line.unitClientPrice),
        },
      });
      estimateRows.push({ id: created.id, line });
    }

    // Approved history + demo anomalies (project 1) + clean pending batch (project 2)
    const expenses = buildProjectExpenses({
      project: p,
      projectIndex,
      organizationId,
      projectId: project.id,
      ownerId: owner.id,
      foremanId: foreman.id,
      estimateRows,
      now,
      random,
    });

    await prisma.expense.createMany({ data: expenses });

    // Worker ledger, derived from labor lines and stage progress
    const ledger: Prisma.WorkerLedgerEntryCreateManyInput[] = [];
    for (const { line } of estimateRows) {
      if (line.category !== "LABOR" || !line.catalogKey) continue;
      const workerKey = LABOR_WORKER_BY_CATALOG[line.catalogKey];
      const workerId = workerKey ? workerIdByKey.get(workerKey) : undefined;
      if (!workerId) continue;
      const share = toDecimal(p.spentShareByStage[line.stage].toString());
      if (share.lte(0)) continue;

      const stageIdx = STAGE_NAMES.indexOf(line.stage);
      const baseAge = Math.max(3, Math.round(p.startDaysAgo * (1 - stageIdx / STAGE_NAMES.length)));
      const lineCost = lineTotal(line.plannedQty, line.unitCostPrice);
      const advance = mul(lineCost, "0.30").dividedBy(10).floor().times(10); // round down to 10 ₼
      const earned = roundMoney(mul(lineCost, share));
      const fullySettled = share.gte(0.99);
      const payout = fullySettled ? earned.minus(advance) : Decimal.max(0, roundMoney(mul(earned, "0.8")).minus(advance));

      ledger.push({
        organizationId, projectId: project.id, workerId, type: "ADVANCE", amount: toMoneyString(advance),
        description: `${line.name} üçün avans`, entryDate: daysAgo(baseAge),
      });
      ledger.push({
        organizationId, projectId: project.id, workerId, type: "WORK_COMPLETED", amount: toMoneyString(earned),
        description: `${line.name} — ${formatQty(mul(line.plannedQty, share))} ${line.unit} görülən iş`,
        entryDate: daysAgo(Math.max(1, baseAge - 8)),
      });
      if (payout.gt(0)) {
        ledger.push({
          organizationId, projectId: project.id, workerId, type: "PAYOUT", amount: toMoneyString(payout),
          description: fullySettled ? `${line.name} — yekun hesablaşma` : `${line.name} — aralıq ödəniş`,
          entryDate: daysAgo(Math.max(1, baseAge - 10)),
        });
      }
    }
    if (projectIndex === 2) {
      const crewId = workerIdByKey.get("crew");
      if (crewId) {
        ledger.push({
          organizationId, projectId: project.id, workerId: crewId, type: "DEDUCTION", amount: "120.00",
          description: "Zədələnmiş alçıpan lövhələrinə görə tutulma", entryDate: daysAgo(60),
        });
      }
    }
    await prisma.workerLedgerEntry.createMany({ data: ledger });

    // Client payments
    await prisma.clientPayment.createMany({
      data: p.payments.map((pay, i) => ({
        organizationId,
        projectId: project.id,
        amount: pay.amount,
        paymentMethod: pay.method,
        paidAt: daysAgo(pay.daysAgo),
        referenceNo: pay.method === "BANK_TRANSFER" ? `${p.code}-P${i + 1}` : null,
        note: pay.note,
      })),
    });

    // Daily site logs (6 approved in total + 1 awaiting owner approval)
    const logs = SITE_LOGS[projectIndex] ?? [];
    for (const log of logs) {
      await prisma.dailySiteLog.create({
        data: {
          projectId: project.id,
          stageId: stageIdByName.get(log.stage) ?? null,
          authorId: foreman.id,
          summary: log.summary,
          photoUrls: nextPhotos(log.photos),
          visibleToClient: log.visibleToClient,
          logDate: daysAgo(log.daysAgo),
          createdAt: daysAgo(log.daysAgo),
        },
      });
    }

    console.log(`  ✓ ${p.name}: ${lines.length} smeta sətri, ${expenses.length} xərc, ${ledger.length} usta əməliyyatı`);
  }

  await prisma.auditLog.create({
    data: {
      organizationId,
      actorId: owner.id,
      action: "DEMO_SEEDED",
      entityType: "Organization",
      entityId: organizationId,
      metadata: { projects: PROJECTS.length, catalogItems: CATALOG.length, workers: WORKERS.length },
    },
  });

  console.log("\nHazırdır. Giriş məlumatları (şifrə hamısı üçün: Demo1234!):");
  console.log("  Direktor: owner@obyektos.az");
  console.log("  Prorab:   prorab@obyektos.az");
  console.log("  Mühasib:  muhasib@obyektos.az");
}

const SITE_LOGS: { stage: StageName; summary: string; photos: number; daysAgo: number; visibleToClient: boolean }[][] = [
  [
    { stage: "Elektrik", summary: "Elektrik naqilləri bütün otaqlarda çəkilib, paylayıcı qalxan quraşdırıldı.", photos: 2, daysAgo: 21, visibleToClient: true },
    { stage: "Santexnika", summary: "Vanna otaqlarında su və kanalizasiya xətləri çəkildi, təzyiq testi uğurla keçdi.", photos: 1, daysAgo: 9, visibleToClient: true },
    { stage: "Alçıpan/Malyar", summary: "Qonaq otağında alçıpan tavan karkası quruldu, şpaklyovkaya başlanıldı.", photos: 2, daysAgo: 3, visibleToClient: true },
    { stage: "Alçıpan/Malyar", summary: "Yataq otağında dartma tavan üçün profil vuruldu.", photos: 1, daysAgo: 0, visibleToClient: false },
  ],
  [
    { stage: "Hörgü/Suvaq", summary: "Arakəsmə divarları hörüldü, mayaklarla suvaq işləri davam edir.", photos: 2, daysAgo: 6, visibleToClient: true },
  ],
  [
    { stage: "Döşəmə/Kafel", summary: "Birinci mərtəbədə keramoqranit döşəndi, terras döşəməsi tamamlandı.", photos: 2, daysAgo: 8, visibleToClient: true },
    { stage: "Döşəmə/Kafel", summary: "Mətbəx mebeli quraşdırıldı, pilləkən montajı başa çatdı. Təhvilə hazırlıq gedir.", photos: 2, daysAgo: 2, visibleToClient: true },
  ],
];

main()
  .catch((error: unknown) => {
    console.error("Seed xətası:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
