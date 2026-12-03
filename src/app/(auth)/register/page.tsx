import type { Metadata } from "next";
import { RegisterForm } from "@/components/auth/register-form";

export const metadata: Metadata = { title: "Qeydiyyat" };

export default function RegisterPage() {
  return (
    <div>
      <h2 className="text-2xl font-semibold tracking-tight">Şirkətinizi qoşun</h2>
      <p className="mt-1 mb-8 text-sm text-muted-foreground">Hesab yaradın — siz şirkətin direktoru kimi qeydiyyatdan keçəcəksiniz.</p>
      <RegisterForm />
    </div>
  );
}
