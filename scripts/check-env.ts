/**
 * `npm run env:check` — validates .env with the same rules the app uses and prints which
 * integrations are active. Never prints secret values. Exit code 1 if anything is invalid.
 *
 * Runs with `--conditions=react-server` so `server-only` imports resolve to an empty module.
 */
import { systemStatus, type CheckState } from "../src/lib/services/system-status";

try {
  process.loadEnvFile(".env");
} catch {
  // no .env — check the real environment (e.g. on the server)
}

const ICON: Record<CheckState, string> = { ok: "✔", warning: "!", off: "–", error: "✖" };
const checks = systemStatus({ detailed: true });
for (const c of checks) console.log(`${ICON[c.state]} ${c.label.padEnd(22)} ${c.detail.replace(/\n/g, "\n  ")}`);

const errors = checks.filter((c) => c.state === "error").length;
console.log(errors ? `\n${errors} xəta — düzəldin və yenidən yoxlayın.` : "\nKonfiqurasiya etibarlıdır.");
process.exit(errors ? 1 : 0);
