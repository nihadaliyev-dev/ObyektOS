import { redirect } from "next/navigation";

// Middleware routes "/" to /dashboard or /login; this is the fallback if middleware is bypassed.
export default function Home() {
  redirect("/dashboard");
}
