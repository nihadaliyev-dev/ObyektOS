import type { Metadata } from "next";
import { LoginForm } from "@/components/auth/login-form";
import { demoLoginEmail } from "@/lib/demo";

export const metadata: Metadata = { title: "Daxil ol" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const { next } = await searchParams;
  const nextPath = typeof next === "string" && next.startsWith("/") && !next.startsWith("//") ? next : undefined;

  return (
    <div>
      <h2 className="text-[2rem] leading-tight font-semibold tracking-[-0.035em]">Xoş gəlmisiniz</h2>
      <p className="mt-2 mb-8 text-[0.95rem] text-muted-foreground">Hesabınıza daxil olun və obyektlərinizə nəzarət edin.</p>
      <LoginForm next={nextPath} demoAvailable={demoLoginEmail() !== null} />
    </div>
  );
}
