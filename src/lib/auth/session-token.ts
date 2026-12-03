/**
 * Signed session tokens (HS256 JWT via `jose`).
 *
 * Edge-safe: no Node-only or database imports, so `middleware.ts` can verify tokens.
 * The token only proves *who signed in*; authorization data (role, active flag, organization)
 * is always re-read from the database by `getAuthContext()` in `src/lib/auth.ts`.
 */
import { SignJWT, jwtVerify } from "jose";
import { z } from "zod";

export const SESSION_COOKIE = "obyektos_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

const ISSUER = "obyektos";
const AUDIENCE = "obyektos-web";

const SessionPayloadSchema = z.object({
  sub: z.string().min(1),
  org: z.string().min(1),
});
export type SessionPayload = z.infer<typeof SessionPayloadSchema>;

function secretKey(secret: string | undefined = process.env.JWT_SECRET): Uint8Array {
  if (!secret || secret.length < 32) {
    throw new Error("JWT_SECRET is missing or shorter than 32 characters.");
  }
  return new TextEncoder().encode(secret);
}

export async function signSessionToken(payload: SessionPayload, secret?: string): Promise<string> {
  return new SignJWT({ org: payload.org })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(payload.sub)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(secretKey(secret));
}

/** Returns the payload, or null for a missing, expired, tampered or malformed token. */
export async function verifySessionToken(token: string | undefined | null, secret?: string): Promise<SessionPayload | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secretKey(secret), {
      issuer: ISSUER,
      audience: AUDIENCE,
      algorithms: ["HS256"],
    });
    const parsed = SessionPayloadSchema.safeParse(payload);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
