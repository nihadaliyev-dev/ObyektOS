import { z } from "zod";
import { zOptionalPhone, zOptionalText, zRequiredText } from "./common";

export const zEmail = z
  .string({ error: "E-poçt tələb olunur." })
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: "E-poçt ünvanı düzgün deyil." }).max(254));

export const zNewPassword = z
  .string({ error: "Şifrə tələb olunur." })
  .min(8, { error: "Şifrə ən azı 8 simvol olmalıdır." })
  .max(128, { error: "Şifrə çox uzundur." })
  .refine((v) => /\p{L}/u.test(v) && /\d/.test(v), { error: "Şifrədə ən azı bir hərf və bir rəqəm olmalıdır." });

export const LoginSchema = z.object({
  email: zEmail,
  password: z.string().min(1, { error: "Şifrəni daxil edin." }).max(128),
});

export const RegisterSchema = z
  .object({
    companyName: zRequiredText("Şirkətin adı", 120),
    fullName: zRequiredText("Ad və soyad", 120),
    email: zEmail,
    password: zNewPassword,
    passwordConfirm: z.string(),
  })
  .refine((v) => v.password === v.passwordConfirm, { error: "Şifrələr üst-üstə düşmür.", path: ["passwordConfirm"] });

export const zVoen = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((v) => (v ? v : null))
  .refine((v) => v === null || /^\d{10}$/.test(v), { error: "VÖEN 10 rəqəmdən ibarət olmalıdır." });

export const OnboardingSchema = z.object({
  voen: zVoen,
  phone: zOptionalPhone,
  address: zOptionalText(300),
  bankDetails: zOptionalText(500),
});
