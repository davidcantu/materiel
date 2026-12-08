# Materiel

Local-first Electron desktop app for tracking firearms: parts inventory, complete builds ("systems"), shooting logs, ammo and reloading loads, maintenance and wear, AARs, and an optional bring-your-own-key AI coach. All user data lives in an encrypted SQLite file on the user's machine. Stack: Electron + React 19 + TypeScript via electron-vite.

## Commands

Requires Node 20.19+ or 22.12+ and npm 10+.

```bash
npm install          # postinstall rebuilds native deps for Electron
npm run dev          # app with HMR; uses .env.development (mock backup, demo seed)
npm run typecheck    # node + web tsconfigs
npm run lint
npm test             # node:test via tsx; main-process + shared tests only
npm run build:mac    # production build → dist/*.dmg (build:win / build:linux on matching OS)
```

Run `npm run typecheck && npm run lint && npm test` before calling a change done. CI (`.github/workflows/ci.yml`) runs the same three on every PR and push to `main`. `.github/workflows/release.yml` builds installers when a `v*` tag is pushed.

To run a single test file: `npx tsx --test src/main/db/__tests__/parts.test.ts`.

## Layout

- `src/main/` is the Electron main process and the only place with Node, filesystem and DB access.
  - `index.ts` handles boot: unlock check → `initDatabase` → backup subsystem → IPC registration → update checker.
  - `db/` holds all SQL and business logic (`parts.ts`, `systems.ts`, `shooting-logs.ts`, `ammo.ts`, `loads.ts`, `aar.ts`, `dashboard.ts`, Excel import/export), plus `key.ts`, `unlock.ts`, `connection.ts` and `migrate.ts`.
  - The `<domain>/ipc.ts` folders (`parts`, `systems`, `logs`, `ammo`, `dashboard`, `import`, `aar`, `unlock`) are thin `ipcMain.handle` wrappers around `db/` functions.
  - `backup/` covers Google Drive, OneDrive and mock providers, the OAuth PKCE loopback, the hourly and on-quit scheduler, and restore.
  - `ai/` covers the providers (Anthropic, plus OpenAI, xAI and Groq through the OpenAI-compatible provider), the key store, privacy redaction, and Ask/Analyze.
  - `security/open-external.ts` is the URL allowlist for `shell.openExternal`.
  - `updates/` checks GitHub Releases for new versions. It does not auto-install.
- `src/preload/index.ts` exposes the typed `window.api` through `contextBridge`. Keep `index.d.ts` in sync.
- `src/renderer/src/` is the React UI. Each screen is in `pages/` and modals are in `components/`. `SettingsPage.tsx` and `DashboardPage.tsx` are large, so read the relevant section rather than the whole file.
- `src/shared/` holds types and pure logic used by both main and renderer (catalogs, wear, milestones, AI privacy). It must not import Electron or Node APIs.
- `docs/` holds user and developer docs. Update `docs/user-manual.md` when user-visible behavior changes.

## Adding a feature (the usual path)

1. Add the DB logic in `src/main/db/<domain>.ts`, with a test in `src/main/db/__tests__/`. Tests use `openTestDatabase(tmpPath)` against a real encrypted temp DB, not mocks.
2. Register the handler in `src/main/<domain>/ipc.ts`. Channels are named `domain:action`, for example `parts:list` or `parts:create`.
3. Expose it in `src/preload/index.ts` and its type in `src/preload/index.d.ts`.
4. Call it from the renderer through `window.api`.

## Database migrations

- Migrations are forward-only. Each one is a new file `src/main/db/migrations/NNN_snake_name.ts` that exports `id`, `name` and `sql`, and is added to the `MIGRATIONS` array in `src/main/db/migrate.ts`.
- Never edit a migration that has shipped. Users' databases have already applied it.
- Give columns safe defaults and backfill existing rows (see `014_app_mode_wear_target.ts`).
- Add or extend a case in `__tests__/migrate.test.ts`.
- The app copies the DB beside `userData` before upgrading. Don't rely on that copy as a substitute for a correct migration.

## Security rules (do not weaken without asking)

- Keep `BrowserWindow` settings at `sandbox: true`, `contextIsolation: true` and `nodeIntegration: false`. The renderer gets no Node access. Everything goes through preload IPC.
- Open external links only through `safeOpenExternal`. Add hosts to the allowlist deliberately.
- Secrets (the DB key, OAuth tokens, AI API keys) are stored through Electron `safeStorage`. Production must refuse plaintext fallbacks. Never log raw keys; use `keyFingerprint` and `redactSecrets`.
- Never send the DB key or other key material over IPC.
- AI prompts must respect `AiPrivacyPrefs`: locations and notes are off by default, and the user confirms before each send. Don't add new user fields to prompts without a matching privacy toggle.
- Never commit OAuth client secrets. Only public PKCE client IDs are injected through env or CI. `.env.*` files are committed and must stay secret-free.

## Conventions

- Prettier: single quotes, no semicolons, 100-character lines, no trailing commas. Indent with 2 spaces and use LF line endings.
- TypeScript is strict. Avoid `any`; existing exceptions carry an eslint-disable comment.
- Env vars for the main process are `MAIN_VITE_*` and for the renderer `VITE_*`. Modes: `development` (mock backup), `test`, `production` (Google Drive by default).
- Unpackaged runs (`npm run dev`, `npm start`) store data in a separate `materiel-dev` userData folder (set at the top of `src/main/index.ts`). Keep that line before anything reads `userData`.
- Versioning: bump with `node scripts/bump-version.mjs X.Y.Z`. Don't hand-edit `package-lock.json`, because earlier bumps corrupted transitive versions. Releases are published by pushing tag `vX.Y.Z`.
- Commit subjects are short imperative sentences ending with a period, for example "Add column visibility pickers on Inventory and Logs." Work goes through PRs into `main`.

## Known gaps and risks (check before touching these areas)

- **Backup cannot be restored on a new machine.** Cloud backup uploads only the encrypted `.db`. The key stays in the OS keychain or in `materiel.unlock.json` and is never backed up.
- **AAR attachments are unencrypted.** They are plain files under `userData/aar-attachments` and are uploaded as a plain `.tar`.
- **Backup has no Settings UI.** There's no provider or interval picker, and production OAuth client IDs aren't configured, so Drive and OneDrive backups fail in release builds.
- **AI vision is a stub.**
- **Mac builds are ad-hoc signed and not notarized.** `build/entitlements.mac.plist` disables library validation and allows DYLD environment variables. Windows builds are unsigned.
- `better-sqlite3-multiple-ciphers` blocks a universal Mac binary, so builds are per-architecture (arm64 and x64).
