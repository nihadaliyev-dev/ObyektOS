import "server-only";
import { Prisma } from "@prisma/client";
import { randomInt } from "node:crypto";
import { hashPassword } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import type {
  AnomalyThresholdsInput,
  OrganizationProfileInput,
  TeamMemberInput,
} from "@/lib/validation/domain";
import { writeAudit } from "./audit";
import { getScope, getScopeWith } from "./context";
import { ConflictError, InvalidStateError, NotFoundError } from "./errors";

/** Organization profile without secrets (bot token / webhook key are never sent to the UI). */
export async function getOrganization() {
  const ctx = await getScope();
  const org = await prisma.organization.findUnique({
    where: { id: ctx.organizationId },
    select: {
      id: true,
      name: true,
      voen: true,
      phone: true,
      address: true,
      logoUrl: true,
      bankDetails: true,
      proposalTerms: true,
      priceAnomalyPct: true,
      qtyAnomalyPct: true,
      unbudgetedLimitAzn: true,
      plan: true,
      telegramBotToken: true,
      createdAt: true,
    },
  });
  if (!org) throw new NotFoundError("Organization");
  const { telegramBotToken, ...rest } = org;
  return { ...rest, telegramBotConfigured: Boolean(telegramBotToken) };
}

export async function updateOrganizationProfile(input: OrganizationProfileInput) {
  const ctx = await getScopeWith("settings:manage");
  return prisma.$transaction(async (tx) => {
    const org = await tx.organization.update({ where: { id: ctx.organizationId }, data: input, select: { id: true } });
    await writeAudit(tx, ctx, "SETTINGS_UPDATED", "Organization", org.id, { section: "profile" });
    return org;
  });
}

/** First-run company details (name is already set at registration). */
export async function completeOnboarding(input: Omit<OrganizationProfileInput, "name" | "logoUrl" | "proposalTerms">) {
  const ctx = await getScopeWith("settings:manage");
  return prisma.$transaction(async (tx) => {
    const org = await tx.organization.update({ where: { id: ctx.organizationId }, data: input, select: { id: true } });
    await writeAudit(tx, ctx, "SETTINGS_UPDATED", "Organization", org.id, { section: "onboarding" });
    return org;
  });
}

export async function updateAnomalyThresholds(input: AnomalyThresholdsInput) {
  const ctx = await getScopeWith("settings:manage");
  return prisma.$transaction(async (tx) => {
    const org = await tx.organization.update({ where: { id: ctx.organizationId }, data: input, select: { id: true } });
    await writeAudit(tx, ctx, "SETTINGS_UPDATED", "Organization", org.id, { section: "thresholds", ...input });
    return org;
  });
}

/* ---------- Team ---------- */

export async function listTeam() {
  const ctx = await getScope();
  return prisma.user.findMany({
    where: { organizationId: ctx.organizationId },
    orderBy: [{ role: "asc" }, { fullName: "asc" }],
    select: {
      id: true,
      fullName: true,
      email: true,
      phone: true,
      role: true,
      isActive: true,
      telegramUserId: true,
      telegramUsername: true,
      telegramLinkCode: true,
      createdAt: true,
    },
  });
}

/** Users that can be assigned as a project's foreman (active FOREMAN or OWNER). */
export async function listAssignableForemen() {
  const ctx = await getScope();
  return prisma.user.findMany({
    where: { organizationId: ctx.organizationId, isActive: true, role: { in: ["FOREMAN", "OWNER"] } },
    orderBy: { fullName: "asc" },
    select: { id: true, fullName: true, role: true },
  });
}

export async function createTeamMember(input: TeamMemberInput) {
  const ctx = await getScopeWith("team:manage");
  const passwordHash = await hashPassword(input.password);
  try {
    return await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          organizationId: ctx.organizationId,
          fullName: input.fullName,
          email: input.email,
          phone: input.phone,
          role: input.role,
          passwordHash,
        },
        select: { id: true },
      });
      await writeAudit(tx, ctx, "TEAM_UPDATED", "User", user.id, { change: "created", role: input.role });
      return user;
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new ConflictError("Email already registered", "Bu e-poçt artıq qeydiyyatdan keçib.");
    }
    throw error;
  }
}

async function findTeamUserOrThrow(userId: string, organizationId: string) {
  const user = await prisma.user.findFirst({ where: { id: userId, organizationId }, select: { id: true, role: true, isActive: true } });
  if (!user) throw new NotFoundError("User");
  return user;
}

async function assertNotLastActiveOwner(organizationId: string, userId: string) {
  const owners = await prisma.user.count({ where: { organizationId, role: "OWNER", isActive: true, id: { not: userId } } });
  if (owners === 0) {
    throw new InvalidStateError("Last active owner", "Şirkətdə ən azı bir aktiv direktor qalmalıdır.");
  }
}

export async function updateTeamMemberRole(userId: string, role: TeamMemberInput["role"]) {
  const ctx = await getScopeWith("team:manage");
  const user = await findTeamUserOrThrow(userId, ctx.organizationId);
  if (user.role === "OWNER" && role !== "OWNER") await assertNotLastActiveOwner(ctx.organizationId, userId);
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: user.id }, data: { role } });
    await writeAudit(tx, ctx, "TEAM_UPDATED", "User", user.id, { change: "role", from: user.role, to: role });
  });
}

export async function setTeamMemberActive(userId: string, isActive: boolean) {
  const ctx = await getScopeWith("team:manage");
  const user = await findTeamUserOrThrow(userId, ctx.organizationId);
  if (!isActive && user.role === "OWNER") await assertNotLastActiveOwner(ctx.organizationId, userId);
  await prisma.$transaction(async (tx) => {
    // Deactivation also unlinks Telegram so the bot stops accepting this person's messages.
    await tx.user.update({
      where: { id: user.id },
      data: isActive ? { isActive } : { isActive, telegramUserId: null, telegramLinkCode: null, activeProjectId: null },
    });
    await writeAudit(tx, ctx, "TEAM_UPDATED", "User", user.id, { change: isActive ? "activated" : "deactivated" });
  });
}

/* ---------- Telegram linking ---------- */

const LINK_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I

function randomLinkCode(): string {
  let suffix = "";
  for (let i = 0; i < 3; i++) suffix += LINK_CODE_ALPHABET[randomInt(LINK_CODE_ALPHABET.length)];
  return `OBY${suffix}`;
}

/** Generates a fresh 6-character code (e.g. "OBY7K2") the user sends to the bot as `/start CODE`. */
export async function generateTelegramLinkCode(userId: string): Promise<string> {
  const ctx = await getScopeWith("team:manage");
  const user = await findTeamUserOrThrow(userId, ctx.organizationId);
  if (!user.isActive) throw new InvalidStateError("Inactive user", "Deaktiv istifadəçi üçün kod yaratmaq olmaz.");
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = randomLinkCode();
    try {
      await prisma.user.update({ where: { id: user.id }, data: { telegramLinkCode: code } });
      return code;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") continue;
      throw error;
    }
  }
  throw new ConflictError("Could not allocate link code", "Kod yaradıla bilmədi, yenidən cəhd edin.");
}

export async function unlinkTelegram(userId: string) {
  const ctx = await getScopeWith("team:manage");
  const user = await findTeamUserOrThrow(userId, ctx.organizationId);
  await prisma.user.update({
    where: { id: user.id },
    data: { telegramUserId: null, telegramUsername: null, telegramLinkCode: null, activeProjectId: null },
  });
}
