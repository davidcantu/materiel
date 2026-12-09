# Materiel cloud backup

Optional encrypted SQLite backup to **Google Drive** or **OneDrive**. The database file is already AES-256 encrypted at rest; backups upload that encrypted blob (preferred over a plaintext export).

## Behavior

| Trigger   | When                                                                                                      |
| --------- | --------------------------------------------------------------------------------------------------------- |
| Scheduler | While the app is open, when `autoBackupEnabled` and `now >= nextBackupTime` (default interval **1 hour**) |
| Quit      | Final attempt on `before-quit` (up to ~30s)                                                               |
| Manual    | IPC `backup:run-now`                                                                                      |

`BackupSettings` and `BackupLog` rows live in the local encrypted DB (software-spec §3.7, single-user). Allowed intervals: `1`, `12`, `24`, `168` hours.

## Providers

| Provider       | Env                                      | Dev default                                |
| -------------- | ---------------------------------------- | ------------------------------------------ |
| `mock`         | `MAIN_VITE_BACKUP_PROVIDER=mock`         | Yes — copies into `{userData}/mock-cloud/` |
| `google-drive` | `MAIN_VITE_BACKUP_PROVIDER=google-drive` | Needs client ID                            |
| `onedrive`     | `MAIN_VITE_BACKUP_PROVIDER=onedrive`     | Needs client ID                            |

`npm run dev` uses the **mock** provider (see `.env.development`). No OAuth, no network.

When a real provider’s client ID is missing, `isConfigured()` is false and authenticate/upload throw a clear error pointing here. Mock continues to work.

## OAuth setup (test / prod)

Desktop flow: **authorization code + PKCE** with a loopback redirect (`http://127.0.0.1:<ephemeral>/oauth2/callback`), including an OAuth `state` parameter. Public clients only — **do not** put OAuth client secrets in `MAIN_VITE_*` or the packaged app. Refresh tokens are stored under `{userData}/backup-oauth/` via Electron `safeStorage`. Production builds **fail closed** if `safeStorage` is unavailable (no plaintext token files).

### Google Drive

1. Create a project in [Google Cloud Console](https://console.cloud.google.com/).
2. Enable **Google Drive API**.
3. Configure OAuth consent screen (External or Internal).
4. Create OAuth client ID type **Desktop app**.
5. Copy the client ID (and secret if the console still issues one for desktop).
6. Set locally (client ID only — public desktop / PKCE):

```bash
MAIN_VITE_BACKUP_PROVIDER=google-drive
MAIN_VITE_GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
```

7. Scope used: `https://www.googleapis.com/auth/drive.file`  
   Files land in a Drive folder named **Materiel Backups**.

### OneDrive (Microsoft Graph)

1. Register an app in [Microsoft Entra ID](https://entra.microsoft.com/) → App registrations → **New registration**.
2. Account type: personal + work/school as needed.
3. Authentication → **Mobile and desktop applications** → add redirect  
   `http://127.0.0.1` (loopback; the app binds an ephemeral port and uses `/oauth2/callback`).  
   For Entra, also allow `http://localhost` if required by your tenant policy.
4. API permissions: `Files.ReadWrite`, `User.Read`, and offline access (delegated).
5. Copy the **Application (client) ID**.

```bash
MAIN_VITE_BACKUP_PROVIDER=onedrive
MAIN_VITE_ONEDRIVE_CLIENT_ID=xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx
```

Use a **public** desktop/mobile client registration. Materiel does not send client secrets.

Files land under OneDrive folder **Materiel Backups**.

### Build gates

| Gate                 | Suggested provider                                                         |
| -------------------- | -------------------------------------------------------------------------- |
| `npm run dev`        | `mock`                                                                     |
| `npm run build:test` | test OAuth apps / client IDs in CI secrets or local `.env.test`            |
| `npm run build:prod` | production OAuth clients; `.env.production` sets `google-drive` by default |

Put client IDs in the env file for that mode or inject via CI. **Do not commit or package client secrets** (not used by the app).

## IPC (preload `window.api`)

| Channel / method                                                           | Purpose                                          |
| -------------------------------------------------------------------------- | ------------------------------------------------ |
| `getBackupSettings` / `setBackupSettings`                                  | Read/update policy                               |
| `runBackupNow`                                                             | Manual backup                                    |
| `listBackupLogs`                                                           | Recent `BackupLog` rows                          |
| `getBackupStatus`                                                          | Provider + auth + settings                       |
| `authenticateBackup` / `disconnectBackup`                                  | OAuth connect / clear tokens                     |
| `restoreBackupFromFile` / `restoreBackupFromCloud`                         | Restore; may return `needsRecoveryPassphrase`    |
| `restoreBackupWithRecovery` / `cancelRecoveryRestore`                      | Finish or discard a staged cross-install restore |
| `getRecoveryStatus` / `setRecoveryPassphrase` / `removeRecoveryPassphrase` | Backup recovery passphrase                       |

No full Settings UI in this PR — shell still shows the active provider name.

## Restore

**Settings → Backup & restore** offers:

- **Restore from file…** — pick an encrypted `.db` snapshot (or a previously downloaded backup) and replace the live database.
- **Restore latest cloud…** — uses `downloadLatestBackup` on the active provider, then swaps the live DB.

Before anything changes, both flows copy the chosen file aside and check it (`backup/validate-restore.ts`): it must open with this install's database key, contain Materiel's schema, and not come from a newer Materiel version. If any check fails the restore stops with an explanation and the live database is untouched. Otherwise they write a safety copy under `{userData}/restore-safety/`, replace the live file in one rename, and relaunch the app. AI API keys are not part of the DB backup package.

### Restoring on another computer (recovery passphrase)

The database key stays in this computer's secure storage, so on its own a backup only restores on the install that made it. **Settings → Backup & restore → Backup recovery passphrase** fixes that:

- Setting it (min 12 characters) wraps the current database key with **scrypt (N=2^17, r=8, p=1) → AES-256-GCM** into `{userData}/backup-recovery.json` (`src/main/backup/recovery.ts`). The file holds no plaintext key; a 16-hex-char SHA-256 prefix of the key detects stale files.
- Each backup then also uploads `<backup>.recovery.json` beside `<backup>.db`. The cloud provider never sees the key itself; anyone with the backup **and** the passphrase can open it.
- When a restore candidate does not open with this install's key (`RestoreKeyMismatchError`), Materiel looks for its recovery file: beside a local file (or asks you to pick it), or the matching `.recovery.json` for the latest cloud `.db`. The restore is staged and the UI asks for the passphrase. A wrong passphrase keeps it staged; Cancel discards it.
- With the right passphrase, the backup is validated with the recovered key, the old database **and its key** are copied to `restore-safety/`, the recovered key replaces this install's stored key (`persistDatabaseKey`), and the database is swapped in. The recovery file is kept so future backups stay restorable with the same passphrase.
- Refused while the **app unlock passphrase** is on (its wrapped key would no longer match); turn it off, restore, then turn it back on.
- Removing the passphrase stops new uploads; recovery files already uploaded stay with their backups.

Under `npm run dev`, a restore reopens the database in place and reloads the window instead of `app.relaunch()` (which would start Electron without the dev server).
