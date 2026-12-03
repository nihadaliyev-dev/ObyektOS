import { SignJWT } from "jose";
import { describe, expect, it } from "vitest";
import { can, PERMISSIONS } from "./permissions";
import { signSessionToken, verifySessionToken } from "./session-token";

const SECRET = "test-secret-that-is-definitely-longer-than-32-chars";

describe("session tokens", () => {
  it("round-trips a valid token", async () => {
    const token = await signSessionToken({ sub: "user_1", org: "org_1" }, SECRET);
    await expect(verifySessionToken(token, SECRET)).resolves.toEqual({ sub: "user_1", org: "org_1" });
  });

  it("rejects tokens signed with another secret", async () => {
    const token = await signSessionToken({ sub: "user_1", org: "org_1" }, SECRET);
    await expect(verifySessionToken(token, `${SECRET}-other`)).resolves.toBeNull();
  });

  it("rejects tampered tokens", async () => {
    const token = await signSessionToken({ sub: "user_1", org: "org_1" }, SECRET);
    const [h, p, s] = token.split(".");
    const forged = JSON.parse(Buffer.from(p ?? "", "base64url").toString()) as Record<string, unknown>;
    forged.org = "org_evil";
    const tampered = `${h}.${Buffer.from(JSON.stringify(forged)).toString("base64url")}.${s}`;
    await expect(verifySessionToken(tampered, SECRET)).resolves.toBeNull();
  });

  it("rejects expired tokens and wrong audience", async () => {
    const key = new TextEncoder().encode(SECRET);
    const expired = await new SignJWT({ org: "org_1" })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject("user_1")
      .setIssuer("obyektos")
      .setAudience("obyektos-web")
      .setIssuedAt(Math.floor(Date.now() / 1000) - 3600)
      .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
      .sign(key);
    await expect(verifySessionToken(expired, SECRET)).resolves.toBeNull();

    const wrongAudience = await new SignJWT({ org: "org_1" })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject("user_1")
      .setIssuer("obyektos")
      .setAudience("someone-else")
      .setExpirationTime("1h")
      .sign(key);
    await expect(verifySessionToken(wrongAudience, SECRET)).resolves.toBeNull();
  });

  it("handles missing / garbage input", async () => {
    await expect(verifySessionToken(undefined, SECRET)).resolves.toBeNull();
    await expect(verifySessionToken("not-a-jwt", SECRET)).resolves.toBeNull();
  });

  it("refuses to sign with a short secret", async () => {
    await expect(signSessionToken({ sub: "u", org: "o" }, "short")).rejects.toThrow();
  });
});

describe("RBAC permissions", () => {
  it("gives the owner every permission", () => {
    for (const p of PERMISSIONS) expect(can("OWNER", p)).toBe(true);
  });

  it("lets accountants approve and see finances but not manage projects or settings", () => {
    expect(can("ACCOUNTANT", "expense:approve")).toBe(true);
    expect(can("ACCOUNTANT", "finance:view")).toBe(true);
    expect(can("ACCOUNTANT", "project:manage")).toBe(false);
    expect(can("ACCOUNTANT", "settings:manage")).toBe(false);
    expect(can("ACCOUNTANT", "estimate:manage")).toBe(false);
  });

  it("keeps foremen away from money decisions and client prices", () => {
    expect(can("FOREMAN", "expense:create")).toBe(true);
    expect(can("FOREMAN", "sitelog:create")).toBe(true);
    expect(can("FOREMAN", "stage:update")).toBe(true);
    expect(can("FOREMAN", "expense:approve")).toBe(false);
    expect(can("FOREMAN", "finance:view")).toBe(false);
    expect(can("FOREMAN", "sitelog:publish")).toBe(false);
    expect(can("FOREMAN", "payment:manage")).toBe(false);
  });
});
