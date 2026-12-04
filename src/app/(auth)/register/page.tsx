import type { Metadata } from "next";
import { RegisterForm } from "@/components/auth/register-form";

export const metadata: Metadata = { title: "Qeydiyyat" };

export default function RegisterPage() {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">Addım 1 / 2</p>
      <h2 className="mt-2 text-[2rem] leading-tight font-semibold tracking-[-0.035em]">Şirkətinizi qoşun</h2>
      <p className="mt-2 mb-8 text-[0.95rem] text-muted-foreground">Hesab yaradın — siz şirkətin direktoru kimi qeydiyyatdan keçəcəksiniz.</p>
      <RegisterForm />
    </div>
  );
}
