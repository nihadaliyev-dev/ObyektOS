import type { Metadata } from "next";
import { LoginForm } from "@/components/auth/login-form";

export const metadata: Metadata = { title: "Daxil ol" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const { next } = await searchParams;
  const nextPath = typeof next === "string" && next.startsWith("/") && !next.startsWith("//") ? next : undefined;

  return (
    <div>
      <h2 className="text-2xl font-semibold tracking-tight">Xoş gəlmisiniz</h2>
      <p className="mt-1 mb-8 text-sm text-muted-foreground">Hesabınıza daxil olun və obyektlərinizə nəzarət edin.</p>
      <LoginForm next={nextPath} />
    </div>
  );
}
