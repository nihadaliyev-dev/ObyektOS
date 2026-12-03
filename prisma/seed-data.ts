/**
 * Static demo data for the Baku demo company. All prices in AZN.
 * Kept separate from seed.ts so the numbers can be reviewed (and unit-tested) on their own.
 */
import type { CostCategory, PackageType } from "@prisma/client";

export const STAGE_NAMES = [
  "Söküntü",
  "Hörgü/Suvaq",
  "Elektrik",
  "Santexnika",
  "Alçıpan/Malyar",
  "Döşəmə/Kafel",
  "Təhvil",
] as const;
export type StageName = (typeof STAGE_NAMES)[number];

export interface CatalogSeed {
  key: string;
  name: string;
  category: CostCategory;
  unit: string;
  cost: string;
  client: string;
  stage: StageName;
  /** Quantity per m² of floor area: [ECONOMY, STANDARD, PREMIUM] */
  perSqm: [string, string, string];
}

export const CATALOG: CatalogSeed[] = [
  { key: "cement", name: "Norm Sement 400 (50 kq)", category: "MATERIAL", unit: "kisə", cost: "8.50", client: "10.50", stage: "Hörgü/Suvaq", perSqm: ["0.30", "0.35", "0.40"] },
  { key: "rotband", name: "Knauf Rotband suvaq (30 kq)", category: "MATERIAL", unit: "kisə", cost: "12.80", client: "15.50", stage: "Hörgü/Suvaq", perSqm: ["0.45", "0.55", "0.60"] },
  { key: "drywall", name: "Alçıpan 12.5 mm (Knauf)", category: "MATERIAL", unit: "ədəd", cost: "14.00", client: "18.00", stage: "Alçıpan/Malyar", perSqm: ["0.25", "0.35", "0.45"] },
  { key: "cable", name: "Elektrik naqili 3x2.5 (VVQ)", category: "MATERIAL", unit: "metr", cost: "1.85", client: "2.60", stage: "Elektrik", perSqm: ["3.00", "3.50", "4.00"] },
  { key: "painting", name: "Malyar işi", category: "LABOR", unit: "m²", cost: "12.00", client: "18.00", stage: "Alçıpan/Malyar", perSqm: ["2.60", "2.80", "3.00"] },
  { key: "tiling", name: "Kafel-metlax işi", category: "LABOR", unit: "m²", cost: "18.00", client: "26.00", stage: "Döşəmə/Kafel", perSqm: ["0.50", "0.60", "0.70"] },
  { key: "putty", name: "Şpaklyovka Knauf HP Finish (25 kq)", category: "MATERIAL", unit: "kisə", cost: "13.50", client: "17.00", stage: "Alçıpan/Malyar", perSqm: ["0.12", "0.15", "0.18"] },
  { key: "profile", name: "Alçıpan profili CD-60 (3 m)", category: "MATERIAL", unit: "ədəd", cost: "3.20", client: "4.30", stage: "Alçıpan/Malyar", perSqm: ["0.80", "1.00", "1.20"] },
  { key: "tileGlue", name: "Kafelyapışdırıcı Ceresit CM11 (25 kq)", category: "MATERIAL", unit: "kisə", cost: "9.80", client: "12.50", stage: "Döşəmə/Kafel", perSqm: ["0.20", "0.25", "0.30"] },
  { key: "porcelain", name: "Keramoqranit 60x60", category: "MATERIAL", unit: "m²", cost: "26.00", client: "35.00", stage: "Döşəmə/Kafel", perSqm: ["0.55", "0.65", "0.75"] },
  { key: "laminate", name: "Laminat 33-cü sinif", category: "MATERIAL", unit: "m²", cost: "21.00", client: "28.00", stage: "Döşəmə/Kafel", perSqm: ["0.45", "0.35", "0.25"] },
  { key: "paint", name: "Su-emulsiya boyası Dulux (10 L)", category: "MATERIAL", unit: "vedrə", cost: "48.00", client: "62.00", stage: "Alçıpan/Malyar", perSqm: ["0.08", "0.10", "0.12"] },
  { key: "pipes", name: "PPR boru və fitinqlər", category: "MATERIAL", unit: "metr", cost: "4.50", client: "6.50", stage: "Santexnika", perSqm: ["0.80", "1.00", "1.20"] },
  { key: "electricWork", name: "Elektrik montaj işi (nöqtə)", category: "LABOR", unit: "ədəd", cost: "9.00", client: "14.00", stage: "Elektrik", perSqm: ["0.60", "0.80", "1.00"] },
  { key: "plumbingWork", name: "Santexnika montaj işi", category: "LABOR", unit: "m²", cost: "7.00", client: "11.00", stage: "Santexnika", perSqm: ["1.00", "1.00", "1.00"] },
  { key: "demolition", name: "Söküntü işi", category: "LABOR", unit: "m²", cost: "4.50", client: "7.00", stage: "Söküntü", perSqm: ["1.00", "1.00", "1.00"] },
  { key: "plastering", name: "Hörgü-suvaq işi", category: "LABOR", unit: "m²", cost: "7.00", client: "10.50", stage: "Hörgü/Suvaq", perSqm: ["2.00", "2.40", "2.80"] },
  { key: "heating", name: "İstilik sistemi (kombi + radiatorlar)", category: "SUBCONTRACTOR", unit: "m²", cost: "38.00", client: "52.00", stage: "Santexnika", perSqm: ["0.90", "1.00", "1.00"] },
  { key: "ceiling", name: "Dartma tavan quraşdırılması", category: "SUBCONTRACTOR", unit: "m²", cost: "16.00", client: "24.00", stage: "Alçıpan/Malyar", perSqm: ["0.70", "0.85", "1.00"] },
  { key: "haulage", name: "Tullantı və material daşınması", category: "LOGISTICS", unit: "reys", cost: "55.00", client: "80.00", stage: "Söküntü", perSqm: ["0.04", "0.05", "0.06"] },
];

export interface CustomEstimateSeed {
  name: string;
  category: CostCategory;
  unit: string;
  qty: string;
  cost: string;
  client: string;
  stage: StageName;
}

export interface ProjectSeed {
  code: string;
  name: string;
  address: string;
  clientName: string;
  clientPhone: string;
  areaSqm: string;
  packageType: Exclude<PackageType, "CUSTOM">;
  startDaysAgo: number;
  durationDays: number;
  /** progressPct per stage, same order as STAGE_NAMES */
  stageProgress: [number, number, number, number, number, number, number];
  /** Fixed-scope items not driven by m² (furniture, doors, sanitary sets). */
  customItems: CustomEstimateSeed[];
  /** Share of each estimate line's planned cost already spent & approved (0..1), keyed by stage. */
  spentShareByStage: Record<StageName, number>;
  /** Explicit approved quantity for specific catalog lines (overrides spentShareByStage). */
  spentQtyOverride?: Partial<Record<string, string>>;
  payments: { amount: string; daysAgo: number; method: "CASH" | "BANK_TRANSFER" | "CARD"; note: string }[];
  notes: string;
}

export const PROJECTS: ProjectSeed[] = [
  {
    code: "OBY-2026-01",
    name: "Ağ Şəhər — 128 m² Mənzil",
    address: "Bakı ş., Xətai r., Ağ Şəhər, Ağ Şəhər bulvarı 7, mənzil 54",
    clientName: "Fərid Quliyev",
    clientPhone: "+994 50 412 33 87",
    areaSqm: "128.00",
    packageType: "STANDARD",
    startDaysAgo: 74,
    durationDays: 120,
    stageProgress: [100, 100, 100, 90, 45, 0, 0],
    customItems: [
      { name: "Mətbəx mebeli (fərdi sifariş, quraşdırma ilə)", category: "SUBCONTRACTOR", unit: "komplekt", qty: "1", cost: "7400.00", client: "9800.00", stage: "Təhvil" },
      { name: "İnteryer qapıları (quraşdırma ilə)", category: "SUBCONTRACTOR", unit: "ədəd", qty: "7", cost: "360.00", client: "520.00", stage: "Təhvil" },
      { name: "Santexnika avadanlığı dəsti (vanna otağı)", category: "MATERIAL", unit: "komplekt", qty: "2", cost: "2350.00", client: "3150.00", stage: "Santexnika" },
      { name: "Kondisioner sistemi (4 blok, montaj ilə)", category: "SUBCONTRACTOR", unit: "komplekt", qty: "1", cost: "4300.00", client: "5600.00", stage: "Elektrik" },
      { name: "Qarderob və daxili mebel", category: "SUBCONTRACTOR", unit: "komplekt", qty: "1", cost: "4200.00", client: "5500.00", stage: "Təhvil" },
      { name: "İşıqlandırma armaturu və çilçıraqlar", category: "MATERIAL", unit: "komplekt", qty: "1", cost: "2900.00", client: "3900.00", stage: "Elektrik" },
      { name: "Pəncərə və balkon şüşələnməsi (alüminium)", category: "SUBCONTRACTOR", unit: "m²", qty: "24", cost: "105.00", client: "140.00", stage: "Hörgü/Suvaq" },
    ],
    // Demo anomalies are built on cement, drywall and ceiling — keep their approved history explicit.
    spentQtyOverride: { cement: "38", drywall: "38", ceiling: "49" },
    spentShareByStage: { "Söküntü": 1, "Hörgü/Suvaq": 0.97, "Elektrik": 0.92, "Santexnika": 0.85, "Alçıpan/Malyar": 0.45, "Döşəmə/Kafel": 0.06, "Təhvil": 0 },
    payments: [
      { amount: "22000.00", daysAgo: 72, method: "BANK_TRANSFER", note: "Avans ödənişi (30%)" },
      { amount: "15000.00", daysAgo: 41, method: "BANK_TRANSFER", note: "2-ci mərhələ — kobud işlər" },
      { amount: "8000.00", daysAgo: 12, method: "CASH", note: "Elektrik və santexnika mərhələsi" },
    ],
    notes: "Müştəri mətbəx mebelini öz dizaynı ilə istəyir. Döşəmədə keramoqranit + laminat kombinasiyası.",
  },
  {
    code: "OBY-2026-02",
    name: "Port Baku Residence — 95 m² Premium",
    address: "Bakı ş., Nərimanov r., Neftçilər prospekti 153, Port Baku Residence, A blok, mənzil 1203",
    clientName: "Leyla Rzayeva",
    clientPhone: "+994 55 718 20 46",
    areaSqm: "95.00",
    packageType: "PREMIUM",
    startDaysAgo: 38,
    durationDays: 140,
    stageProgress: [100, 80, 45, 20, 0, 0, 0],
    customItems: [
      { name: "İtaliya istehsalı mətbəx mebeli (premium)", category: "SUBCONTRACTOR", unit: "komplekt", qty: "1", cost: "11800.00", client: "16500.00", stage: "Təhvil" },
      { name: "Gizli çərçivəli interyer qapıları", category: "SUBCONTRACTOR", unit: "ədəd", qty: "6", cost: "640.00", client: "920.00", stage: "Təhvil" },
      { name: "Premium santexnika dəsti (Grohe / Villeroy & Boch)", category: "MATERIAL", unit: "komplekt", qty: "2", cost: "4400.00", client: "6100.00", stage: "Santexnika" },
      { name: "Ağıllı ev sistemi və işıqlandırma idarəsi", category: "SUBCONTRACTOR", unit: "komplekt", qty: "1", cost: "6800.00", client: "9400.00", stage: "Elektrik" },
      { name: "VRF kondisioner sistemi", category: "SUBCONTRACTOR", unit: "komplekt", qty: "1", cost: "6800.00", client: "9200.00", stage: "Elektrik" },
    ],
    spentShareByStage: { "Söküntü": 1, "Hörgü/Suvaq": 0.78, "Elektrik": 0.35, "Santexnika": 0.18, "Alçıpan/Malyar": 0, "Döşəmə/Kafel": 0, "Təhvil": 0 },
    payments: [
      { amount: "25000.00", daysAgo: 37, method: "BANK_TRANSFER", note: "Avans ödənişi (30%)" },
      { amount: "8000.00", daysAgo: 9, method: "BANK_TRANSFER", note: "Kobud işlərin başa çatması" },
    ],
    notes: "Premium paket. Bütün materiallar müştəri ilə razılaşdırılmış nümunələr əsasında alınır.",
  },
  {
    code: "OBY-2026-03",
    name: "Mərdəkan Bağ Evi — 210 m²",
    address: "Bakı ş., Xəzər r., Mərdəkan qəs., S. Yesenin küçəsi 41",
    clientName: "Elnur Babayev",
    clientPhone: "+994 70 305 66 12",
    areaSqm: "210.00",
    packageType: "STANDARD",
    startDaysAgo: 150,
    durationDays: 170,
    stageProgress: [100, 100, 100, 100, 100, 95, 0],
    customItems: [
      { name: "Mətbəx mebeli (fərdi sifariş)", category: "SUBCONTRACTOR", unit: "komplekt", qty: "1", cost: "8600.00", client: "11400.00", stage: "Təhvil" },
      { name: "İnteryer qapıları (quraşdırma ilə)", category: "SUBCONTRACTOR", unit: "ədəd", qty: "11", cost: "380.00", client: "540.00", stage: "Təhvil" },
      { name: "Santexnika avadanlığı dəsti (3 vanna otağı)", category: "MATERIAL", unit: "komplekt", qty: "3", cost: "2200.00", client: "2950.00", stage: "Santexnika" },
      { name: "Fasad üzlüyü və istilik izolyasiyası", category: "SUBCONTRACTOR", unit: "m²", qty: "260", cost: "38.00", client: "52.00", stage: "Hörgü/Suvaq" },
      { name: "Terras döşəməsi (kompozit dekinq)", category: "SUBCONTRACTOR", unit: "m²", qty: "60", cost: "75.00", client: "105.00", stage: "Döşəmə/Kafel" },
      { name: "Taxta pilləkən (palıd, quraşdırma ilə)", category: "SUBCONTRACTOR", unit: "komplekt", qty: "1", cost: "4300.00", client: "5900.00", stage: "Döşəmə/Kafel" },
      { name: "Həyət işıqlandırması və elektrik xətti", category: "SUBCONTRACTOR", unit: "komplekt", qty: "1", cost: "3100.00", client: "4300.00", stage: "Elektrik" },
    ],
    spentShareByStage: { "Söküntü": 1, "Hörgü/Suvaq": 1, "Elektrik": 0.98, "Santexnika": 1, "Alçıpan/Malyar": 0.96, "Döşəmə/Kafel": 0.9, "Təhvil": 0.55 },
    payments: [
      { amount: "35000.00", daysAgo: 148, method: "BANK_TRANSFER", note: "Avans ödənişi (30%)" },
      { amount: "30000.00", daysAgo: 102, method: "BANK_TRANSFER", note: "Kobud işlər mərhələsi" },
      { amount: "25000.00", daysAgo: 55, method: "BANK_TRANSFER", note: "İncə işlər mərhələsi" },
      { amount: "6000.00", daysAgo: 20, method: "CASH", note: "Mebel üçün əlavə ödəniş" },
    ],
    notes: "Yekun ödəniş təhvil aktı imzalandıqdan sonra. Müştəri həyət işıqlandırmasını əlavə olaraq sifariş edib.",
  },
];

export interface WorkerSeed {
  key: string;
  fullName: string;
  specialty: string;
  phone: string;
  dailyRate: string;
}

export const WORKERS: WorkerSeed[] = [
  { key: "painter", fullName: "Ramin Quliyev", specialty: "Malyar", phone: "+994 50 331 45 12", dailyRate: "70.00" },
  { key: "electrician", fullName: "Tural Abbasov", specialty: "Elektrik", phone: "+994 55 290 18 74", dailyRate: "80.00" },
  { key: "plumber", fullName: "Vüqar Nəsibov", specialty: "Santexnik", phone: "+994 70 614 22 09", dailyRate: "80.00" },
  { key: "tiler", fullName: "Samir Kərimov", specialty: "Kafelçi", phone: "+994 51 778 03 41", dailyRate: "85.00" },
  { key: "crew", fullName: "Qasım Əhmədov (briqada)", specialty: "Fəhlə briqadası", phone: "+994 77 402 91 66", dailyRate: "150.00" },
];

export const SITE_PHOTOS = [
  "https://images.unsplash.com/photo-1504307651254-35680f356dfd?w=1600&q=80",
  "https://images.unsplash.com/photo-1581858726788-75bc0f6a952d?w=1600&q=80",
  "https://images.unsplash.com/photo-1541888946425-d81bb19240f5?w=1600&q=80",
  "https://images.unsplash.com/photo-1503387762-592deb58ef4e?w=1600&q=80",
  "https://images.unsplash.com/photo-1586023492125-27b2c045efd7?w=1600&q=80",
  "https://images.unsplash.com/photo-1600585154340-be6161a56a0c?w=1600&q=80",
  "https://images.unsplash.com/photo-1600566753190-17f0baa2a6c3?w=1600&q=80",
  "https://images.unsplash.com/photo-1484154218962-a197022b5858?w=1600&q=80",
  "https://images.unsplash.com/photo-1556909114-f6e7ad7d3136?w=1600&q=80",
  "https://images.unsplash.com/photo-1615874959474-d609969a20ed?w=1600&q=80",
];
