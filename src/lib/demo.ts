import "server-only";

const SEEDED_DEMO_OWNER = "owner@obyektos.az";

/**
 * E-mail of the account behind the "Demo hesabla bax" button, or null when demo login is off.
 * Production must opt in with DEMO_LOGIN_EMAIL; development falls back to the seeded demo owner
 * (`npm run db:seed`).
 */
export function demoLoginEmail(): string | null {
  const configured = process.env.DEMO_LOGIN_EMAIL?.trim().toLowerCase();
  if (configured) return configured;
  return process.env.NODE_ENV === "development" ? SEEDED_DEMO_OWNER : null;
}
