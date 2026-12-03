# ObyektOS

Multi-tenant SaaS for Azerbaijani renovation and construction firms: branded PDF estimates, a Telegram
"Prorab Bot" that turns receipt photos / voice notes into expenses with AI, a deterministic plan-vs-fact
profit and anomaly engine, worker advance accounting, and a zero-login client portal.

Stack: Next.js 15 (App Router) · React 19 · PostgreSQL + Prisma · zod · decimal.js · Tailwind v4.
UI, PDFs and bot messages are in Azerbaijani; code is in English.

---

## 1. Quick start (local)

Requirements: Node.js 20.12+ (24 recommended) and PostgreSQL 16+.

```bash
npm install
cp .env.example .env            # then fill in the values (section 2)
npm run env:check               # validates .env, prints which integrations are active
npx prisma migrate deploy       # create the schema
npm run db:seed                 # optional: demo company "Bakı Təmir & Dizayn MMC"
npm run dev                     # http://localhost:3000
```

Demo accounts (password `Demo1234!`): `owner@obyektos.az` (Direktor), `muhasib@obyektos.az` (Mühasib),
`prorab@obyektos.az` (Prorab).

PostgreSQL options:

- **Docker:** `npm run db:up` (compose file in the repo; use `postgresql://obyektos:obyektos@localhost:5432/obyektos`).
- **Native Windows install, project-local cluster:** `node scripts/local-db.mjs init` once, then `npm run db:start` /
  `db:stop` / `db:status` (port 5434, user/password `obyektos`). Set `PG_BIN` if PostgreSQL is not in the default folder.

## 2. Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | yes | PostgreSQL connection string. |
| `JWT_SECRET` | yes | ≥ 32 random characters. Signs sessions **and** encrypts stored bot tokens — changing it logs everyone out and disconnects company bots. Generate: `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` |
| `NEXT_PUBLIC_APP_URL` | yes | Public base URL, e.g. `https://app.example.az`. Must be **https** in production (Telegram webhooks, portal links, "Paneldə aç" button). |
| `AI_PROVIDER` | – | `openai` (default) or `gemini`. |
| `OPENAI_API_KEY` | for AI | Enables receipt photo / voice / text analysis with OpenAI. Without a key the AI uploader is hidden and expenses are entered by hand. |
| `OPENAI_MODEL`, `OPENAI_TRANSCRIBE_MODEL` | – | Defaults `gpt-4o`, `whisper-1`. |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | for Gemini | Used when `AI_PROVIDER=gemini` (default model `gemini-2.5-flash`). |
| `STORAGE_PROVIDER` | – | `local` (default) or `s3`. |
| `LOCAL_STORAGE_DIR` | – | Folder for local files (default `storage/`, outside `public/`). Back it up. |
| `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | for S3 | Any S3-compatible store (AWS, Cloudflare R2, MinIO…). The bucket stays **private**; files are streamed through the app after access checks. |
| `S3_REGION`, `S3_ENDPOINT` | – | Region (default `auto`) and custom endpoint for non-AWS providers. |
| `TELEGRAM_BOT_TOKEN` | optional | Shared bot for all companies (from @BotFather). Companies can instead connect their own bot in **Tənzimləmələr**. |
| `TELEGRAM_WEBHOOK_SECRET` | with token | 16–256 chars `A-Z a-z 0-9 _ -`; Telegram sends it with every update. |

After editing `.env`, run `npm run env:check` and restart the server. The **Tənzimləmələr → Sistem vəziyyəti**
panel shows the same status inside the app (without operator details).

## 3. Telegram Prorab Bot

1. Create a bot with @BotFather, put the token and a random secret in `.env`.
2. Production (https): `npm run telegram:set-webhook` registers `${NEXT_PUBLIC_APP_URL}/api/webhooks/telegram`.
   `npm run telegram:info` shows the bot and webhook status.
3. Local development (no https): run the app, then `npm run telegram:poll` — it long-polls Telegram and forwards
   updates to the local webhook. (It removes the webhook; run `set-webhook` again before going live.)
4. In **Tənzimləmələr → Komanda** create a link code for each user; they send `/start KOD` to the bot.

Bot commands: `/obyekt` (choose active site), `/hesabat` (site photo for the client portal), `/help`. Any photo,
voice note or text becomes pending expenses; linked owners get an alert with ✅ / ❌ buttons.

## 4. Production deployment

```bash
npm ci
npm run env:check
npx prisma migrate deploy
npm run build
npm run start            # behind a TLS-terminating reverse proxy (nginx, Caddy, a PaaS router)
```

Checklist:

- [ ] `NEXT_PUBLIC_APP_URL` is https and `JWT_SECRET` is a fresh random value (never the example).
- [ ] The reverse proxy sets `X-Forwarded-For` (used for sign-up rate limiting) and forwards the host.
- [ ] Storage: S3 for multiple instances/containers; with `local`, mount `LOCAL_STORAGE_DIR` on a persistent, backed-up volume.
- [ ] Database backups are scheduled (all tenant data lives in PostgreSQL).
- [ ] Telegram webhook registered (`npm run telegram:set-webhook`) if the shared bot is used.
- [ ] Do **not** run `npm run db:seed` in production unless you want the demo company (it only touches that company).

Rate limits and Telegram update de-duplication are stored in PostgreSQL, so several app instances can run side by side.

### Vercel

1. Create a hosted PostgreSQL database (Neon, Supabase…) and an S3-compatible **private** bucket (Cloudflare R2, AWS S3).
   Vercel functions have a read-only filesystem, so `STORAGE_PROVIDER=s3` is required there.
2. Import the GitHub repo in Vercel (framework: Next.js, no overrides). Add the environment variables from section 2.
   `DATABASE_URL` must be a **direct (non-pooled)** connection string, because migrations run during the build.
3. Deploy. The `vercel-build` script runs `prisma migrate deploy` and then builds the app.
4. Set `NEXT_PUBLIC_APP_URL` to the final https URL (e.g. `https://obyektos.vercel.app`) and **redeploy**, because
   `NEXT_PUBLIC_*` values are baked in at build time.
5. Telegram: either connect a company bot in **Tənzimləmələr** (the app registers the webhook itself), or register the
   shared bot from your computer with the production values:
   `TELEGRAM_BOT_TOKEN=… TELEGRAM_WEBHOOK_SECRET=… NEXT_PUBLIC_APP_URL=https://… npm run telegram:set-webhook`.

## 5. Scripts

| Script | What it does |
|---|---|
| `dev` / `build` / `start` | Next.js development server, production build, production server. |
| `typecheck` / `lint` | `tsc --noEmit`, ESLint. |
| `test` | Unit tests (engines, AI normalization, exports, Telegram formatting, storage…). |
| `test:integration` | DB-backed tests against `DATABASE_URL` (needs the demo seed). Creates and removes throwaway tenants. |
| `db:migrate` / `db:seed` / `db:reset` / `db:studio` | Prisma helpers (`db:reset` drops all data — development only). |
| `env:check` | Validate `.env` and list active integrations. |
| `telegram:set-webhook` / `telegram:info` / `telegram:poll` | Shared-bot helpers (section 3). |

## 6. Security model (summary)

- **Tenant isolation:** every query goes through the data-access layer in `src/lib/dal/`, which takes the organization
  and user from the verified session (or the Telegram-linked user) — never from the request. Foremen see only
  their assigned projects and never cost prices or margins.
- **Files** are private: `/api/files/…` re-checks session, organization and project access; the client portal
  serves only photos of published site logs via its token.
- **Client portal** (`/portal/<token>`): read-only, 404 when disabled or regenerated, no internal fields in the page
  payload, `no-referrer` / `noindex`.
- **Secrets:** company bot tokens are encrypted at rest (AES-256-GCM); passwords are bcrypt-hashed; login, sign-up
  and AI calls are rate-limited; security headers are set for every page.
