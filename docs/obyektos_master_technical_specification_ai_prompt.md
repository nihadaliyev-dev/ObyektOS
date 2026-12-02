# ObyektOS — Construction & Renovation Financial Control SaaS (Master Engineering Spec)

> **Role:** You are a Principal Full-Stack Engineer and SaaS Architect building **ObyektOS**, a commercial, multi-tenant B2B SaaS platform tailored for renovation companies, construction contractors, interior design studios, and custom furniture workshops in Azerbaijan.
> **Core Commercial Objective:** Stop hidden financial leakage on construction sites. Replace chaotic WhatsApp groups and broken Excel sheets with an automated Telegram receipt/voice capture bot, a deterministic Plan-vs-Fact profit & anomaly engine, branded PDF estimate generation, worker advance accounting, and a zero-login Client Portal.

---

## 1. Non-Negotiable Engineering Rules (Anti-Slop Policy)

1. **Zero Stubs / Zero Fake Persistence:** Every feature, calculation, button, filter, and form must persist to PostgreSQL via Prisma and reflect live database state. Never hardcode mock arrays inside UI components.
2. **Strict Multi-Tenant Isolation (Zero-Trust DAL):** Every business entity belongs to an `organizationId`. All database reads, updates, and deletes MUST pass through a centralized Data Access Layer (`src/lib/dal/`) that extracts `organizationId` and `userId` from the verified server session—never trust `organizationId` sent from the client payload.
3. **Decimal-Safe Financial Arithmetic:** Never use native JavaScript floating-point math for money. Store monetary amounts as `Decimal(14, 2)` in PostgreSQL (`Prisma.Decimal`) and perform all calculations using `decimal.js` or integer `qəpik` helpers in `src/lib/money.ts`.
4. **Strict Validation & Type Safety:** TypeScript `strict: true` everywhere. Zero `any`. Validate every Server Action, Route Handler, and AI JSON output with `zod`.
5. **Azerbaijani Localization & Commercial Polish:**
   - **Code, variable names, DB schema, and comments:** Clean English.
   - **All UI labels, navigation, validation errors, PDF exports, Telegram bot messages, and seed data:** Natural, idiomatic **Azerbaijani (`az-AZ`)**.
   - **Currency:** `AZN` (`₼`), formatted cleanly (e.g., `14 520.00 ₼`).
   - **PDF Font Compliance:** Embed `Noto Sans` (Regular & Bold) so Azerbaijani diacritics (`ə, ğ, ı, ö, ş, ü, ç, Ə, Ğ, İ, Ö, Ş, Ü, Ç`) render cleanly with zero broken glyphs.
6. **Executive Visual Design System:**
   - Clean, high-contrast executive dashboard inspired by Linear & Stripe (crisp light mode default with optional dark mode).
   - Palette: Deep Slate (`#0F172A`), Crisp Canvas (`#F8FAFC`), Surface White (`#FFFFFF`), Primary Brand Accent (`#1D4ED8` Cobalt / `#0F172A` Obsidian), Semantic Status Colors: Emerald (`#10B981` Profit/Approved), Amber (`#F59E0B` Pending/Warning), Crimson (`#EF4444` Overrun/Critical Anomaly).
   - Avoid generic AI gradients, bloated hero cards, or cramped tables. Tabular numerals (`font-variant-numeric: tabular-nums`) on every financial column.

---

## 2. Target Tech Stack

- **Framework:** Next.js 15+ (App Router, Server Actions, Route Handlers) + React 19 + TypeScript (strict)
- **Styling & UI:** Tailwind CSS v4 + `shadcn/ui` + `lucide-react` + `recharts` + `sonner` (toasts)
- **Database & ORM:** PostgreSQL (Neon / Supabase / Docker local) + Prisma ORM
- **Auth & RBAC:** Custom hardened HTTP-only JWT session cookies (`jose` + `bcryptjs`) or Auth.js v5 with Roles: `OWNER`, `ACCOUNTANT`, `FOREMAN`
- **File Storage:** Pluggable Storage Adapter (`src/lib/storage.ts`) supporting S3/Cloudflare R2 via `@aws-sdk/client-s3` with automatic local filesystem fallback (`public/uploads/`) during local development
- **AI Extraction Engine:** Pluggable Multimodal Adapter (`src/lib/ai/extractor.ts`) supporting OpenAI (`gpt-4o` / `gpt-4o-mini` + `whisper-1`) or Google Gemini (`gemini-2.5-flash`) configured via `AI_PROVIDER` env var, strictly validated via Zod structured outputs
- **Messaging Integration:** Telegram Bot API via Webhook (`/api/webhooks/telegram`) using `grammy` or native fetch with `X-Telegram-Bot-Api-Secret-Token` verification
- **PDF & Excel Export:** `@react-pdf/renderer` (Branded Estimate & Financial Report PDF) + `xlsx` (Excel export for local accountants / 1C import)
- **Testing:** `vitest` for financial engine, anomaly detection rules, and DAL isolation tests

---

## 3. Target Folder Structure

~~~text
src/
├── app/
│   ├── (auth)/
│   │   ├── login/page.tsx
│   │   ├── register/page.tsx
│   │   └── onboarding/page.tsx
│   ├── (dashboard)/
│   │   ├── layout.tsx                  # Sidebar + Topbar + Org Switcher + Pending Badge
│   │   ├── dashboard/page.tsx          # Executive KPIs, Cashflow Chart, Quick Approvals
│   │   ├── approvals/page.tsx          # Dedicated Expense & Anomaly Triage Queue
│   │   ├── projects/
│   │   │   ├── page.tsx                # Projects grid/table with live margin badges
│   │   │   └── [id]/
│   │   │       ├── page.tsx            # Tabbed Project Command Center
│   │   │       └── estimate/pdf/route.ts
│   │   ├── catalog/page.tsx            # Master Material & Labor Price Book
│   │   ├── workers/page.tsx            # Master Worker Directory & Global Advances
│   │   └── settings/page.tsx           # Company Profile (VÖEN, Logo), Thresholds, Team, Telegram Setup
│   ├── portal/
│   │   └── [token]/page.tsx            # Public, Zero-Login Mobile-First Client Portal
│   └── api/
│       ├── webhooks/telegram/route.ts  # Foreman Telegram Bot Webhook
│       ├── exports/project/[id]/excel/route.ts
│       ├── uploads/route.ts
│       └── health/route.ts
├── components/
│   ├── ui/                             # shadcn/ui primitives
│   ├── dashboard/                      # KPI cards, charts, approval drawer
│   ├── projects/                       # Smeta editor, expense modal, receipt lightbox, stage tracker
│   ├── portal/                         # Client-facing progress timeline & photo gallery
│   └── pdf/                            # React-PDF templates (EstimatePDF, ProjectSummaryPDF)
├── lib/
│   ├── prisma.ts
│   ├── auth.ts                         # Session verification, password hashing, RBAC guards
│   ├── money.ts                        # Decimal-safe formatting & math helpers
│   ├── storage.ts                      # R2/S3 + local dev storage adapter
│   ├── dal/                            # Zero-trust org-scoped repositories
│   │   ├── projects.ts
│   │   ├── estimates.ts
│   │   ├── expenses.ts
│   │   ├── workers.ts
│   │   └── analytics.ts
│   ├── engines/
│   │   ├── finance-engine.ts           # Plan vs Fact, Margin, Receivable, Cashflow calculators
│   │   ├── anomaly-engine.ts           # Deterministic fraud/overrun/duplicate rules
│   │   └── estimate-generator.ts       # Area-based (m²) package auto-estimator
│   ├── ai/
│   │   ├── schemas.ts                  # Zod schemas for receipt & voice extraction
│   │   └── extractor.ts                # Vision OCR + Voice transcription + Estimate auto-matching
│   └── telegram/
│       ├── bot-client.ts               # Telegram API helpers & inline keyboard builders
│       └── handlers.ts                 # Photo, Voice, Text, CallbackQuery processors
├── actions/                            # Next.js Server Actions (grouped by domain)
└── prisma/
    ├── schema.prisma
    └── seed.ts                         # Realistic Baku demo company + anomalies
~~~

---

## 4. Complete PostgreSQL Database Schema (`prisma/schema.prisma`)

Implement this exact schema (add indexes for all foreign keys and hot query paths):

~~~prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

enum UserRole {
  OWNER
  ACCOUNTANT
  FOREMAN
}

enum SubscriptionPlan {
  START
  BUSINESS
  ENTERPRISE
}

enum CostCategory {
  MATERIAL
  LABOR
  LOGISTICS
  SUBCONTRACTOR
  OTHER
}

enum ProjectStatus {
  DRAFT
  ACTIVE
  PAUSED
  COMPLETED
  CANCELLED
}

enum PackageType {
  ECONOMY
  STANDARD
  PREMIUM
  CUSTOM
}

enum StageStatus {
  NOT_STARTED
  IN_PROGRESS
  COMPLETED
}

enum ExpenseStatus {
  PENDING_APPROVAL
  APPROVED
  REJECTED
}

enum ExpenseSource {
  WEB
  TELEGRAM_PHOTO
  TELEGRAM_VOICE
  TELEGRAM_TEXT
}

enum PaymentMethod {
  CASH
  BANK_TRANSFER
  CARD
}

enum WorkerLedgerType {
  ADVANCE
  WORK_COMPLETED
  PAYOUT
  DEDUCTION
}

model Organization {
  id                  String           @id @default(cuid())
  name                String
  voen                String?          // Azerbaijan Tax ID (VÖEN)
  phone               String?
  address             String?
  logoUrl             String?
  bankDetails         String?
  priceAnomalyPct     Decimal          @default(10.00) @db.Decimal(5, 2) // Alert if unit price > +10%
  qtyAnomalyPct       Decimal          @default(10.00) @db.Decimal(5, 2) // Alert if total qty > +10%
  unbudgetedLimitAzn  Decimal          @default(200.00) @db.Decimal(14, 2)
  telegramBotToken    String?
  telegramWebhookKey  String?
  plan                SubscriptionPlan @default(BUSINESS)
  createdAt           DateTime         @default(now())
  updatedAt           DateTime         @updatedAt

  users         User[]
  catalogItems  CatalogItem[]
  projects      Project[]
  workers       Worker[]
  auditLogs     AuditLog[]
}

model User {
  id               String       @id @default(cuid())
  organizationId   String
  organization     Organization @relation(fields: [organizationId], references: [id], onDelete: Cascade)
  email            String       @unique
  passwordHash     String
  fullName         String
  phone            String?
  role             UserRole     @default(OWNER)
  telegramUserId   String?      @unique
  telegramUsername String?
  telegramLinkCode String?      @unique // 6-char code for /start LINK_CODE
  activeProjectId  String?      // Current selected site for Foreman in Telegram
  isActive         Boolean      @default(true)
  createdAt        DateTime     @default(now())
  updatedAt        DateTime     @updatedAt

  assignedProjects  Project[]      @relation("ProjectForeman")
  submittedExpenses Expense[]      @relation("ExpenseSubmitter")
  approvedExpenses  Expense[]      @relation("ExpenseApprover")
  siteLogs          DailySiteLog[]
  auditLogs         AuditLog[]

  @@index([organizationId])
}

model CatalogItem {
  id                 String       @id @default(cuid())
  organizationId     String
  organization       Organization @relation(fields: [organizationId], references: [id], onDelete: Cascade)
  name               String
  category           CostCategory
  unit               String       // m², ədəd, kisə, metr, gün, komplekt, ton
  defaultCostPrice   Decimal      @db.Decimal(14, 2) // Internal company cost
  defaultClientPrice Decimal      @db.Decimal(14, 2) // Price quoted to client
  defaultStageName   String?      // e.g. "Elektrik", "Santexnika", "Malyar"
  qtyPerSqmEconomy   Decimal?     @db.Decimal(10, 4) // Optional multiplier for auto-estimate
  qtyPerSqmStandard  Decimal?     @db.Decimal(10, 4)
  qtyPerSqmPremium   Decimal?     @db.Decimal(10, 4)
  createdAt          DateTime     @default(now())
  updatedAt          DateTime     @updatedAt

  estimateItems EstimateItem[]

  @@index([organizationId, category])
}

model Project {
  id                  String        @id @default(cuid())
  organizationId      String
  organization        Organization  @relation(fields: [organizationId], references: [id], onDelete: Cascade)
  name                String        // e.g. "Ağ Şəhər — 128 m² Mənzil"
  code                String        // e.g. "OBY-2026-01"
  address             String
  clientName          String
  clientPhone         String
  areaSqm             Decimal       @db.Decimal(10, 2)
  packageType         PackageType   @default(STANDARD)
  status              ProjectStatus @default(ACTIVE)
  startDate           DateTime?
  targetEndDate       DateTime?
  assignedForemanId   String?
  assignedForeman     User?         @relation("ProjectForeman", fields: [assignedForemanId], references: [id], onDelete: SetNull)
  clientPortalToken   String        @unique @default(cuid())
  clientPortalEnabled Boolean       @default(true)
  notes               String?
  createdAt           DateTime      @default(now())
  updatedAt           DateTime      @updatedAt

  stages            ProjectStage[]
  estimateItems     EstimateItem[]
  expenses          Expense[]
  clientPayments    ClientPayment[]
  workerLedger      WorkerLedgerEntry[]
  dailySiteLogs     DailySiteLog[]

  @@index([organizationId, status])
  @@index([assignedForemanId])
}

model ProjectStage {
  id          String      @id @default(cuid())
  projectId   String
  project     Project     @relation(fields: [projectId], references: [id], onDelete: Cascade)
  name        String      // Söküntü, Hörgü/Suvaq, Elektrik, Santexnika, Alçıpan/Malyar, Döşəmə/Kafel, Təhvil
  orderIndex  Int
  progressPct Int         @default(0) // 0 to 100
  status      StageStatus @default(NOT_STARTED)
  updatedAt   DateTime    @updatedAt

  estimateItems EstimateItem[]
  siteLogs      DailySiteLog[]

  @@index([projectId, orderIndex])
}

model EstimateItem {
  id               String        @id @default(cuid())
  projectId        String
  project          Project       @relation(fields: [projectId], references: [id], onDelete: Cascade)
  stageId          String?
  stage            ProjectStage? @relation(fields: [stageId], references: [id], onDelete: SetNull)
  catalogItemId    String?
  catalogItem      CatalogItem?  @relation(fields: [catalogItemId], references: [id], onDelete: SetNull)
  name             String
  category         CostCategory
  unit             String
  plannedQty       Decimal       @db.Decimal(12, 3)
  unitCostPrice    Decimal       @db.Decimal(14, 2) // Hidden from client portal & PDF
  unitClientPrice  Decimal       @db.Decimal(14, 2) // Shown to client in PDF
  createdAt        DateTime      @default(now())
  updatedAt        DateTime      @updatedAt

  expenses Expense[]

  @@index([projectId])
}

model Expense {
  id              String        @id @default(cuid())
  organizationId  String
  projectId       String
  project         Project       @relation(fields: [projectId], references: [id], onDelete: Cascade)
  estimateItemId  String?
  estimateItem    EstimateItem? @relation(fields: [estimateItemId], references: [id], onDelete: SetNull)
  batchId         String?       // Groups multiple line items extracted from a single receipt photo
  submittedById   String
  submittedBy     User          @relation("ExpenseSubmitter", fields: [submittedById], references: [id])
  approvedById    String?
  approvedBy      User?         @relation("ExpenseApprover", fields: [approvedById], references: [id])
  status          ExpenseStatus @default(PENDING_APPROVAL)
  source          ExpenseSource @default(WEB)
  category        CostCategory
  itemName        String
  quantity        Decimal       @db.Decimal(12, 3)
  unit            String
  unitPrice       Decimal       @db.Decimal(14, 2)
  totalAmount     Decimal       @db.Decimal(14, 2)
  vendorName      String?       // e.g. "Dərnəgül Tikinti Bazarı, Mağaza 14"
  receiptImageUrl String?
  rawTranscript   String?       // Original voice note or OCR raw text
  aiConfidence    Decimal?      @db.Decimal(4, 3) // 0.000 - 1.000
  isAnomaly       Boolean       @default(false)
  anomalySeverity String?       // "WARNING" | "CRITICAL"
  anomalyReasons  Json?         // Array of { code, severity, messageAz, expectedValue, actualValue }
  rejectionReason String?
  expenseDate     DateTime      @default(now())
  approvedAt      DateTime?
  createdAt       DateTime      @default(now())
  updatedAt       DateTime      @updatedAt

  @@index([organizationId, status])
  @@index([projectId, status])
  @@index([projectId, estimateItemId])
  @@index([batchId])
}

model ClientPayment {
  id            String        @id @default(cuid())
  organizationId String
  projectId     String
  project       Project       @relation(fields: [projectId], references: [id], onDelete: Cascade)
  amount        Decimal       @db.Decimal(14, 2)
  paymentMethod PaymentMethod @default(CASH)
  paidAt        DateTime      @default(now())
  referenceNo   String?
  note          String?
  createdAt     DateTime      @default(now())

  @@index([projectId])
  @@index([organizationId])
}

model Worker {
  id             String       @id @default(cuid())
  organizationId String
  organization   Organization @relation(fields: [organizationId], references: [id], onDelete: Cascade)
  fullName       String
  specialty      String       // e.g. "Malyar", "Elektrik", "Santexnik", "Kafelçi", "Fəhlə"
  phone          String?
  dailyRate      Decimal?     @db.Decimal(14, 2)
  isActive       Boolean      @default(true)
  createdAt      DateTime     @default(now())
  updatedAt      DateTime     @updatedAt

  ledgerEntries WorkerLedgerEntry[]

  @@index([organizationId])
}

model WorkerLedgerEntry {
  id             String           @id @default(cuid())
  organizationId String
  projectId      String
  project        Project          @relation(fields: [projectId], references: [id], onDelete: Cascade)
  workerId       String
  worker         Worker           @relation(fields: [workerId], references: [id], onDelete: Cascade)
  type           WorkerLedgerType
  amount         Decimal          @db.Decimal(14, 2)
  description    String
  entryDate      DateTime         @default(now())
  createdAt      DateTime         @default(now())

  @@index([organizationId, workerId])
  @@index([projectId])
}

model DailySiteLog {
  id              String        @id @default(cuid())
  projectId       String
  project         Project       @relation(fields: [projectId], references: [id], onDelete: Cascade)
  stageId         String?
  stage           ProjectStage? @relation(fields: [stageId], references: [id], onDelete: SetNull)
  authorId        String
  author          User          @relation(fields: [authorId], references: [id])
  summary         String
  photoUrls       Json          // String[]
  visibleToClient Boolean       @default(false) // Owner approves before client sees it
  logDate         DateTime      @default(now())
  createdAt       DateTime      @default(now())

  @@index([projectId, visibleToClient])
}

model AuditLog {
  id             String       @id @default(cuid())
  organizationId String
  organization   Organization @relation(fields: [organizationId], references: [id], onDelete: Cascade)
  actorId        String?
  actor          User?        @relation(fields: [actorId], references: [id], onDelete: SetNull)
  action         String       // e.g. "EXPENSE_APPROVED", "ESTIMATE_UPDATED", "ANOMALY_OVERRIDDEN"
  entityType     String
  entityId       String
  metadata       Json?
  createdAt      DateTime     @default(now())

  @@index([organizationId, createdAt])
}
~~~

---

## 5. Core Domain Engines (Deterministic Business Logic)

### 5.1 Financial Control Engine (`src/lib/engines/finance-engine.ts`)
For every project, compute live metrics strictly from `EstimateItem`, `Expense`, `ClientPayment`, and `WorkerLedgerEntry`:

~~~text
ContractValue         = SUM(EstimateItem.plannedQty * EstimateItem.unitClientPrice)
PlannedInternalCost   = SUM(EstimateItem.plannedQty * EstimateItem.unitCostPrice)
ProjectedGrossProfit  = ContractValue - PlannedInternalCost
ProjectedMarginPct    = (ProjectedGrossProfit / ContractValue) * 100

ActualApprovedCost    = SUM(Expense.totalAmount WHERE status = APPROVED)
                        + SUM(WorkerLedgerEntry.amount WHERE type IN [ADVANCE, PAYOUT])
PendingCost           = SUM(Expense.totalAmount WHERE status = PENDING_APPROVAL)
BudgetRemaining       = PlannedInternalCost - ActualApprovedCost
BudgetUsedPct         = (ActualApprovedCost / PlannedInternalCost) * 100

LiveEstimatedProfit   = ContractValue - MAX(PlannedInternalCost, ActualApprovedCost)
ClientPaidTotal       = SUM(ClientPayment.amount)
ClientReceivable      = ContractValue - ClientPaidTotal
ProjectCashflow       = ClientPaidTotal - ActualApprovedCost
~~~

Also compute **Worker Balance**:
~~~text
WorkerEarned   = SUM(WORK_COMPLETED)
WorkerPaidOut  = SUM(ADVANCE) + SUM(PAYOUT) + SUM(DEDUCTION)
WorkerBalance  = WorkerEarned - WorkerPaidOut
// Positive = company owes worker; Negative = worker holds unworked advance ("avans borcu")
~~~

### 5.2 Deterministic Anomaly Detection Engine (`src/lib/engines/anomaly-engine.ts`)
Run this engine **automatically** on every created or updated `Expense` (both from Web and Telegram) BEFORE saving to DB:

1. **`PRICE_SPIKE` (WARNING / CRITICAL):**
   - If linked to an `EstimateItem` and `expense.unitPrice > estimateItem.unitCostPrice * (1 + org.priceAnomalyPct / 100)`:
   - Severity: `CRITICAL` if deviation `>= 25%`, else `WARNING`.
   - Azerbaijani message: `"Vahid qiymət smetadan {pct}% bahadır (Plan: {expected} ₼, Fakt: {actual} ₼)."`
2. **`QTY_OVERRUN` (WARNING / CRITICAL):**
   - Sum all `APPROVED` + `PENDING_APPROVAL` quantities for that `estimateItemId` including current expense.
   - If `cumulativeQty > estimateItem.plannedQty * (1 + org.qtyAnomalyPct / 100)`:
   - Severity: `CRITICAL` if overrun `>= 20%`, else `WARNING`.
   - Azerbaijani message: `"Ümumi miqdar smeta limitini {pct}% aşır (Plan: {planned} {unit}, Fakt: {actual} {unit})."`
3. **`DUPLICATE_RECEIPT` (CRITICAL):**
   - Check existing non-rejected expenses on the same `projectId` within `±24 hours` where `ABS(totalAmount - current.totalAmount) <= current.totalAmount * 0.02` AND (`vendorName` matches OR `itemName` similarity > 0.7).
   - Azerbaijani message: `"Son 24 saat ərzində eyni məbləğli oxşar qaimə artıq qeydə alınıb — təkrar qaimə riski."`
4. **`UNBUDGETED_HIGH_EXPENSE` (WARNING):**
   - If `estimateItemId` is `null` AND `totalAmount >= org.unbudgetedLimitAzn`:
   - Azerbaijani message: `"Smetada nəzərdə tutulmayan {amount} ₼ məbləğində plandan kənar xərc."`
5. **`LOW_AI_CONFIDENCE` (WARNING):**
   - If `source` is Telegram AI and `aiConfidence < 0.75`:
   - Azerbaijani message: `"Qaimə/səs keyfiyyəti zəifdir (AI etibarlılığı: {conf}%). Zəhmət olmasa rəqəmləri əllə yoxlayın."`

---

## 6. AI Vision & Voice Extraction Pipeline (`src/lib/ai/`)

Construction foremen in Baku send **handwritten market receipts** (often messy Azerbaijani/Russian mix like *"шпаклевка 12 меш x 13.50"*, *"Norm 400 20 kisə 8.80"*, *"fəhlə pulu 50 man"*) or **fast Azerbaijani voice messages**.

### 6.1 Extraction Flow
1. Receive image buffer (JPEG/PNG/WebP) or voice audio (`.ogg`/`.mp3`/`.m4a`).
2. For voice: transcribe using Whisper / Gemini Audio with language hint `az` and construction domain vocabulary (`şpaklyovka, alçıpan, kafelyapışdırıcı, profil, mayak, norm sement, metlax, kabel, boru, fəhlə, yükdaşıma, Dərnəgül`).
3. Fetch the target project's `EstimateItem[]` list (`id, name, category, unit, unitCostPrice`) and inject it into the extraction system prompt so the AI maps each extracted line item to the exact `matchedEstimateItemId` whenever confident.
4. Enforce strict Zod schema for multi-item extraction (a single photo can contain 1 to 20 line items):

~~~ts
export const ExtractedLineItemSchema = z.object({
  itemName: z.string().min(1),
  category: z.enum(["MATERIAL", "LABOR", "LOGISTICS", "SUBCONTRACTOR", "OTHER"]),
  quantity: z.number().positive(),
  unit: z.string().min(1), // Normalize to: ədəd, kisə, m², metr, gün, komplekt, kq
  unitPrice: z.number().nonnegative(),
  totalAmount: z.number().positive(),
  matchedEstimateItemId: z.string().nullable(),
  confidence: z.number().min(0).max(1),
});

export const ReceiptExtractionSchema = z.object({
  vendorName: z.string().nullable(),
  receiptDate: z.string().nullable(), // YYYY-MM-DD
  rawSummaryAz: z.string(),
  overallConfidence: z.number().min(0).max(1),
  items: z.array(ExtractedLineItemSchema).min(1),
});
~~~

5. **Math Consistency Guard:** After AI returns JSON, programmatically verify `Math.abs(quantity * unitPrice - totalAmount) <= 0.05`. If mismatched, trust `totalAmount` (if clearly legible) and recalculate `unitPrice = totalAmount / quantity`, lowering `aiConfidence` by `0.15` so the Owner sees a review flag.
6. **Web Fallback / Demo Mode:** Also provide a **"Qaimə Yüklə / Səs Yaz (AI Analiz)"** button directly inside the Web Dashboard so the product can be live-demoed in sales meetings without even switching to Telegram!

---

## 7. Telegram "Prorab Bot" Specification (`/api/webhooks/telegram`)

Design the bot to be dead-simple for non-technical foremen:

1. **Account Linking:**
   - Owner clicks "Telegram Kodu Yarat" next to a Foreman or themselves in `/settings`. Generates 6-char code (e.g. `OBY742`).
   - User opens Telegram bot and sends `/start OBY742`. Bot binds `telegramUserId` and replies in Azerbaijani with their assigned projects.
2. **Project Switching (`/obyekt`):**
   - Shows inline keyboard of active projects assigned to that foreman (or all org projects if `OWNER`). Tapping sets `User.activeProjectId`.
3. **Expense Submission (Photo / Voice / Text):**
   - Foreman sends a receipt photo, voice message, or text like *"10 kisə sement 9 manatdan, 30 manat fəhlə"*.
   - Bot replies immediately: `"⏳ Qaimə analiz edilir..."`
   - Uploads receipt photo to storage, runs AI extraction + Anomaly Engine, creates `Expense` records with `status: PENDING_APPROVAL` and a shared `batchId`.
   - Replies to Foreman with a clean itemized summary in Azerbaijani.
   - **Owner Instant Alert:** If the Organization Owner has linked their Telegram account, immediately sends the Owner a message with the receipt photo, itemized breakdown, any 🚨 **ANOMALİYA** warnings, and inline buttons:
     - `[✅ Təsdiqlə]` (`callback_data: approve_batch:<batchId>`)
     - `[❌ Rədd et]` (`callback_data: reject_batch:<batchId>`)
     - `[🌐 Paneldə Aç]` (URL link to `/approvals`)
4. **Daily Site Photo Report (`/hesabat`):**
   - Foreman sends `/hesabat` followed by a photo with caption (e.g., *"Elektrik naqilləri çəkilib bitdi"*).
   - Creates `DailySiteLog` (`visibleToClient: false`) and alerts the Owner to approve it for the Client Portal with 1 click.

---

## 8. Detailed Page & Feature Requirements

### 8.1 Executive Dashboard (`/dashboard`)
- **Top KPI Row (4 Cards):**
  1. Ümumi Müqavilə Portfeli (AZN + aktiv obyekt sayı)
  2. Plan vs Fakt Xərc (AZN + % progress bar)
  3. Proqnozlaşdırılan Xalis Mənfəət (AZN + Marja %)
  4. Təsdiq Gözləyən Xərclər & Aktiv Anomaliyalar (qırmızı badge + birbaşa keçid)
- **Visual Analytics:**
  - Clustered Bar Chart (`Recharts`): Top active projects comparing *Müqavilə*, *Plan Maya*, and *Faktiki Xərc*.
  - Donut Chart: Expense distribution by `CostCategory` (Material, Usta, Logistika, Subpodrat).
- **Live Triage Widget:** Last 5 `PENDING_APPROVAL` expenses with anomaly tags, receipt thumbnail preview, and instant Approve/Reject buttons.

### 8.2 Project Command Center (`/projects/[id]`)
Header shows Project Name, Address, Area (`m²`), Status badge, Assigned Foreman, **Live Profit Thermometer**, and quick actions: `[+ Xərc Əlavə Et]`, `[📄 PDF Təklif]`, `[🔗 Müştəri Portalı]`.

**6 Structured Tabs:**
1. **İcmal & Mərhələlər:** Interactive stage progress sliders/buttons (0–100% for Söküntü, Elektrik, Santexnika, etc.), financial summary cards (Contract, Planned Cost, Actual Cost, Profit, Cashflow), active anomaly alert banner.
2. **Smeta (Plan):**
   - Full editable budget table showing: *İş/Material adı, Mərhələ, Kateqoriya, Ölçü vahidi, Plan Miqdar, Maya Qiyməti (Gizli), Müştəri Qiyməti, Cəmi Maya, Cəmi Müştəri, Marja (₼ & %)*.
   - **5-Minute Auto-Estimate Generator:** Modal where user enters `areaSqm` + selects `ECONOMY / STANDARD / PREMIUM` -> auto-populates `EstimateItem` rows from `CatalogItem` multipliers.
   - **Branded PDF Export:** Clean A4 Azerbaijani commercial proposal showing Company Logo, VÖEN, Bank Details, Client Info, Stage-grouped Estimate Table (**ONLY client prices, NEVER internal cost/margin**), Total in AZN, Signature block.
   - **Excel Export:** Multi-sheet `.xlsx` (Smeta + Faktiki Xərclər + Plan-Fakt Müqayisəsi).
3. **Xərclər & Qaimələr:**
   - Filter by Status (`Hamısı`, `Gözləyir`, `Təsdiqlənib`, `Rədd edilib`), Source (`Telegram`, `Web`), and `Yalnız Anomaliyalar`.
   - Clicking any row opens a **Side-by-Side Receipt Inspector Drawer**: zoomable receipt photo + raw voice transcript on the left; structured editable fields + anomaly breakdown + Approve/Reject/Link-to-Estimate controls on the right.
   - Includes **"AI Qaimə / Səs Yüklə"** modal for direct web upload & live sales demos.
4. **Usta & Avans Kassası:**
   - Table of workers assigned to the project with Earned, Advances Given, Payouts, and Net Balance.
   - Quick modal to log `Avans ver`, `Görülən iş yaz`, or `Ödəniş bağla`.
5. **Gündəlik Hesabat & Müştəri Portalı:**
   - Upload site progress photos or review photos submitted by Foreman via Telegram.
   - Toggle switch `"Müştəriyə göstər"` per log.
   - Portal link manager: Enable/Disable link, Copy URL, Regenerate Token, and **"WhatsApp-da Göndər"** (`https://wa.me/...` pre-filled Azerbaijani message).
6. **Müştəri Ödənişləri:**
   - Progress bar of Client Paid vs Contract Value, payment history table, and `[+ Ödəniş Qeyd Et]` modal.

### 8.3 Public Client Portal (`/portal/[token]`)
- **Security Rule:** Strictly public read-only view resolved ONLY by `clientPortalToken` (must return 404 if disabled or invalid). **NEVER expose `unitCostPrice`, `Expense`, `WorkerLedgerEntry`, internal margins, or anomaly alerts in the page payload or RSC serialization!**
- **Mobile-First Premium Experience:**
  - Company Header (Logo, Name, Phone) + Project Name & Overall Completion % ring.
  - Visual Stage Timeline (completed stages checked in green, active stage highlighted with progress bar).
  - Curated Photo Feed of approved `DailySiteLog` updates grouped by date with fullscreen lightbox.
  - Financial Transparency Card (Client View Only): Müqavilə Məbləği, Ödənilmiş Məbləğ, Qalıq Borc + Ödəniş Tarixçəsi.

---

## 9. Realistic Baku Demo Seed Data (`prisma/seed.ts`)

Create an idempotent seed script (`npx prisma db seed`) that creates:
- **Organization:** `Bakı Təmir & Dizayn MMC` (VÖEN: `1405829101`, Address: `Bakı ş., Xətai r., Ağ Şəhər bulvarı 12`).
- **Users:**
  - Owner: `owner@obyektos.az` / `Demo1234!` (Rəşad Məmmədov — Direktor)
  - Foreman: `prorab@obyektos.az` / `Demo1234!` (Elçin Həsənov — Baş Prorab)
  - Accountant: `muhasib@obyektos.az` / `Demo1234!` (Aygün Əliyeva — Mühasib)
- **Catalog:** 20 realistic Azerbaijan construction items with `qtyPerSqm` multipliers (Norm Sement 400 — 8.50 ₼ maya / 10.50 ₼ müştəri; Knauf Rotband — 12.80 ₼ / 15.50 ₼; Alçıpan 12.5mm — 14.00 ₼ / 18.00 ₼; Elektrik naqili 3x2.5 — 1.85 ₼ / 2.60 ₼; Malyar işi — 12.00 ₼ / 18.00 ₼ per m²; Kafel-metlax işi — 18.00 ₼ / 26.00 ₼ per m², etc.).
- **3 Active Baku Projects:**
  1. `Ağ Şəhər — 128 m² Mənzil` (Müqavilə ~74,000 ₼, 62% hazır, **with 3 intentional anomalies ready for live demo**: a `PRICE_SPIKE` on Norm Sement at 11.20 ₼ vs 8.50 ₼ planned; a `QTY_OVERRUN` on Alçıpan; a `DUPLICATE_RECEIPT` for 480 ₼).
  2. `Port Baku Residence — 95 m² Premium` (Müqavilə ~82,000 ₼, 35% hazır, healthy margin).
  3. `Mərdəkan Bağ Evi — 210 m²` (Müqavilə ~115,000 ₼, 85% hazır, pending client final installment).
- **Workers & Ledger:** 5 specialists (Malyar, Elektrik, Santexnik, Kafelçi, Fəhlə briqadası) with realistic advances and completed work entries.
- **Daily Site Logs:** 6 approved progress logs with clean placeholder architectural/renovation images so the Client Portal looks impressive immediately.

---

## 10. Environment Variables (`.env.example`)

~~~env
DATABASE_URL="postgresql://user:password@localhost:5432/obyektos?schema=public"
JWT_SECRET="replace-with-64-char-random-secret"
NEXT_PUBLIC_APP_URL="http://localhost:3000"

# AI Extraction Provider ("openai" | "gemini")
AI_PROVIDER="openai"
OPENAI_API_KEY=""
GEMINI_API_KEY=""

# Storage ("local" | "s3")
STORAGE_PROVIDER="local"
S3_BUCKET=""
S3_REGION="auto"
S3_ENDPOINT=""
S3_ACCESS_KEY_ID=""
S3_SECRET_ACCESS_KEY=""
S3_PUBLIC_URL=""

# Optional Global Telegram Bot Fallback
TELEGRAM_BOT_TOKEN=""
TELEGRAM_WEBHOOK_SECRET=""
~~~

---

## 11. Phased Execution Plan (Autonomous Build Instructions)

Execute this project **strictly phase by phase**. Do NOT skip tests, do NOT leave `TODO` placeholders, and run `npm run typecheck` at the end of every phase before advancing.

- **Phase 1 — Foundation & Database:**
  Initialize Next.js + TypeScript + Tailwind + shadcn/ui + Prisma. Write `schema.prisma`, `src/lib/money.ts`, `src/lib/prisma.ts`, and `prisma/seed.ts`. Generate Prisma Client and verify schema validity.
- **Phase 2 — Auth, RBAC & Zero-Trust DAL:**
  Build `src/lib/auth.ts` (cookie JWT sessions, bcryptjs, role guards), login/register/onboarding pages, and all org-scoped repository functions in `src/lib/dal/`.
- **Phase 3 — Financial Engine, Anomaly Engine & Unit Tests:**
  Implement `finance-engine.ts`, `anomaly-engine.ts`, and `estimate-generator.ts`. Write comprehensive `vitest` unit tests covering all 5 anomaly rules, margin/cashflow math, and negative worker advance balances. All tests must pass.
- **Phase 4 — Core Dashboard, Projects, Catalog & Smeta Builder:**
  Build `/dashboard`, `/projects`, `/projects/[id]` (all 6 tabs), `/catalog`, and `/workers` with full CRUD Server Actions, Recharts visualizations, and live Plan-vs-Fact recomputation.
- **Phase 5 — Branded PDF & Excel Exports:**
  Implement `@react-pdf/renderer` commercial estimate PDF with embedded `Noto Sans` font (verifying Azerbaijani glyphs `ə, ğ, ı, ş, ç, ö, ü`) and multi-sheet `.xlsx` financial export.
- **Phase 6 — AI Vision/Voice Receipt Engine & Web Demo Uploader:**
  Build `src/lib/ai/extractor.ts` with OpenAI + Gemini adapters, Zod validation, math consistency check, automatic `EstimateItem` matching, and the Web UI receipt/voice upload modal + side-by-side Receipt Inspector Drawer + `/approvals` triage center.
- **Phase 7 — Telegram Foreman Bot & Settings:**
  Implement `/api/webhooks/telegram`, account linking (`/start <CODE>`), project selection (`/obyekt`), photo/voice/text receipt capture, owner inline approve/reject callbacks, `/hesabat` photo logging, and the `/settings` configuration page.
- **Phase 8 — Public Client Portal & Final Production Hardening:**
  Build `/portal/[token]` ensuring zero leakage of internal cost/margin fields in RSC props. Run full `npm run typecheck`, `npm test`, and `npm run build`. Fix every single warning or error until the build is completely green.