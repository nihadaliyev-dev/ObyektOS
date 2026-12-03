import { HardHat, ReceiptText, ShieldCheck, TrendingUp } from "lucide-react";

const POINTS = [
  { icon: ReceiptText, title: "Telegram ilə qaimə", text: "Prorab qaiməni şəkil və ya səsli mesajla göndərir, AI rəqəmləri özü çıxarır." },
  { icon: ShieldCheck, title: "Avtomatik anomaliya nəzarəti", text: "Bahalaşma, artıq miqdar və təkrar qaimələr dərhal qırmızı ilə işarələnir." },
  { icon: TrendingUp, title: "Plan və fakt — canlı", text: "Hər obyektin mənfəəti, kassası və müştəri borcu bir baxışda." },
];

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-sidebar p-10 text-sidebar-foreground lg:flex">
        <div className="flex items-center gap-2.5 text-white">
          <span className="grid size-9 place-items-center rounded-lg bg-primary">
            <HardHat className="size-5" />
          </span>
          <span className="text-lg font-semibold tracking-tight">ObyektOS</span>
        </div>

        <div className="max-w-md">
          <h1 className="text-3xl font-semibold leading-tight tracking-tight text-white">
            Obyektdə itən hər manatı görün.
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-slate-400">
            WhatsApp qrupları və dağınıq Excel cədvəlləri əvəzinə — smeta, xərc, usta avansı və müştəri ödənişləri bir sistemdə.
          </p>
          <ul className="mt-10 space-y-6">
            {POINTS.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex gap-3.5">
                <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-md border border-sidebar-border bg-sidebar-accent text-white">
                  <Icon className="size-4" />
                </span>
                <div>
                  <p className="text-sm font-medium text-white">{title}</p>
                  <p className="mt-0.5 text-sm text-slate-400">{text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <p className="text-xs text-slate-500">© {new Date().getFullYear()} ObyektOS · Bakı</p>
      </aside>

      <main className="flex items-center justify-center bg-background px-4 py-12 sm:px-8">
        <div className="w-full max-w-sm">{children}</div>
      </main>
    </div>
  );
}
